// Brightness fix: the ID sends frame 0x0D as "b 7F b 3F", the MQB buttons want
// "b F9 FF 3F" (vwidtalk thread p8-p11). Byte 0 is the brightness, 0-100 (0x00-0x64).

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "module.h"
#include "pico/stdlib.h"

#define LIGHT_ID  0x0D
#define LIGHT_LEN 4
#define LIGHT_MAX 100  // the car's higher values (bench: 0x7E) are clamped
#define BREATH_MS 4000  // carsim breathing: 0 to 100 and back in this time
#define FLAG_BYTES 3    // bytes 1-3 of the MQB frame, meaning unknown
#define WALK_BITS  (FLAG_BYTES * 8)
#define WALK_STEP_MS 3000  // carwalk: each bit flipped for WALK_FLIP_MS, then back for the rest
#define WALK_FLIP_MS 2000
#define SWEEP_MS 120       // carwalk byte1-3: each value for two carsim 0x0D frames, 31 s per round

enum { FOLLOW, FIXED };
enum { CAR_FIXED, CAR_BREATHING };
enum { FRAME_ID, FRAME_MQB };

typedef struct {
    uint8_t mode;   // FOLLOW: copy the car's brightness; FIXED: always `level`
    uint8_t min;    // floor in FOLLOW mode
    uint8_t level;  // brightness in FIXED mode
} backlight_settings_t;

static backlight_settings_t s;
static const backlight_settings_t defaults = {FOLLOW, 0, LIGHT_MAX};

// Carsim settings live in RAM only, like the carsim mode: never saved, back to these at start-up.
static uint8_t carmode = CAR_BREATHING;  // the car's brightness: carfixed, or up and down
static uint8_t carfixed = LIGHT_MAX;     // brightness the car sends in carmode fixed
static uint8_t carframe = FRAME_MQB;     // send 0x0D as the ID does, or already in the MQB format
static const uint8_t mqb_flags[FLAG_BYTES] = {0xF9, 0xFF, 0x3F};
static uint8_t carflags[FLAG_BYTES] = {0xF9, 0xFF, 0x3F};  // carsim: MQB bytes 1-3, to find what each bit does
enum { WALK_OFF, WALK_BITS_MODE, WALK_BYTE1, WALK_BYTE2, WALK_BYTE3 };
static const char *const walk_names[] = {"off", "bits", "byte1", "byte2", "byte3"};
static uint8_t walk = WALK_OFF;
static uint32_t walk_start_ms;
static int walk_shown = -1;  // last walk step logged
static const uint8_t ids[] = {LIGHT_ID};

// Last valid byte 0 from the car. Dark until then: the first 0x0D after a wake-up goes out
// before the car's has been read, and full would flash the buttons on every unlock.
static volatile uint8_t car_level = 0;
static int carsim_last = -1;                     // last brightness carsim reported

static uint8_t __not_in_flash_func(wheel_level)(uint8_t car) {
    if (s.mode == FIXED) return s.level;
    if (car > LIGHT_MAX) car = LIGHT_MAX;
    return car < s.min ? s.min : car;
}

static int __not_in_flash_func(mqb_frame)(uint8_t level, const uint8_t *flags, uint8_t *d) {
    d[0] = level;
    memcpy(&d[1], flags, FLAG_BYTES);
    return LIGHT_LEN;
}

// Runs before the car's own data arrives, so the car's brightness applies from the next
// 0x0D on (one schedule period of lag).
static int __not_in_flash_func(rewrite)(uint8_t id, uint8_t *data) {
    (void)id;
    return mqb_frame(wheel_level(car_level), mqb_flags, data);
}

static void observe(const lin_frame_t *f) {
    if (g_mode != MODE_CARSIM && lin_frame_is(f, LIGHT_ID, LIGHT_LEN)) car_level = f->bytes[0];
}

static void print(void);

// carwalk byte1-3: one byte of carflags runs through 00-FF over and over, the others stay.
static void sweep_flags(uint32_t t, uint8_t *flags) {
    int byte = walk - WALK_BYTE1;
    int value = (int)(t / SWEEP_MS % 256);
    memcpy(flags, carflags, FLAG_BYTES);
    flags[byte] = (uint8_t)value;
    if (value != walk_shown) {
        walk_shown = value;
        printf("backlight: sweep byte %d = %02X: %02X %02X %02X\n", byte + 1, value, flags[0], flags[1], flags[2]);
    }
}

// carwalk bits: flips one bit of carflags at a time, byte 1 bit 7 first, so a LED that reacts
// names its bit. Returns false once the walk is over.
static bool walk_flags(uint8_t *flags) {
    uint32_t t = to_ms_since_boot(get_absolute_time()) - walk_start_ms;
    if (walk >= WALK_BYTE1) {
        sweep_flags(t, flags);
        return true;
    }
    int step = (int)(t / WALK_STEP_MS);
    if (step >= WALK_BITS) {
        walk = WALK_OFF;
        printf("backlight: walk done, back to %02X %02X %02X\n", carflags[0], carflags[1], carflags[2]);
        printf("backlight: on");
        print();
        printf("\n");
        return false;
    }
    int byte = step / 8, bit = 7 - step % 8;
    memcpy(flags, carflags, FLAG_BYTES);
    flags[byte] ^= (uint8_t)(1u << bit);
    if (step != walk_shown) {
        walk_shown = step;
        printf("backlight: walk %d/%d: byte %d bit %d flipped: %02X %02X %02X\n", step + 1, WALK_BITS, byte + 1, bit,
               flags[0], flags[1], flags[2]);
    }
    if (t % WALK_STEP_MS >= WALK_FLIP_MS) flags[byte] = carflags[byte];
    return true;
}

static int carsim(uint8_t id, uint8_t *data) {
    (void)id;
    uint8_t flags[FLAG_BYTES];
    if (walk != WALK_OFF && walk_flags(flags)) return mqb_frame(wheel_level(carfixed), flags, data);
    uint8_t b = carfixed;
    if (carmode == CAR_BREATHING) {
        uint32_t t = time_us_32() / 1000 % BREATH_MS, half = BREATH_MS / 2;
        b = (uint8_t)((t < half ? t : BREATH_MS - t) * LIGHT_MAX / half);
    }
    if (b != carsim_last) {
        printf("backlight: car brightness %u\n", b);
        carsim_last = b;
    }
    if (carframe == FRAME_MQB) return mqb_frame(wheel_level(b), carflags, data);
    data[0] = b;
    data[1] = 0x7F;
    data[2] = b;
    data[3] = 0x3F;
    return LIGHT_LEN;
}

static void load(void) {
    car_level = 0;
    carsim_last = -1;
    walk = WALK_OFF;
}

static void print(void) {
    printf(" mode=%s min=%u level=%u", s.mode == FIXED ? "fixed" : "follow", s.min, s.level);
    printf(" carmode=%s carfixed=%u", carmode == CAR_FIXED ? "fixed" : "breathing", carfixed);
    printf(" carframe=%s", carframe == FRAME_ID ? "id" : "mqb");
    printf(" carflags=%02X%02X%02X carwalk=%s", carflags[0], carflags[1], carflags[2], walk_names[walk]);
}

static bool parse_level(const char *v, uint8_t *out) {
    char *end;
    long n = strtol(v, &end, 10);
    if (end == v || *end || n < 0 || n > LIGHT_MAX) return false;
    *out = (uint8_t)n;
    return true;
}

static bool parse_flags(const char *v, uint8_t *out) {
    if (strlen(v) != FLAG_BYTES * 2) return false;
    for (int i = 0; i < FLAG_BYTES; i++) {
        char pair[3] = {v[2 * i], v[2 * i + 1], 0}, *end;
        long n = strtol(pair, &end, 16);
        if (*end || pair[0] == '-' || pair[0] == '+' || pair[0] == ' ') return false;
        out[i] = (uint8_t)n;
    }
    return true;
}

static const char *set(const char *key, const char *v) {
    if (strcmp(key, "mode") == 0) {
        if (strcmp(v, "follow") == 0) s.mode = FOLLOW;
        else if (strcmp(v, "fixed") == 0) s.mode = FIXED;
        else return "mode is follow or fixed";
    } else if (strcmp(key, "min") == 0) {
        if (!parse_level(v, &s.min)) return "min is 0-100";
    } else if (strcmp(key, "level") == 0) {
        if (!parse_level(v, &s.level)) return "level is 0-100";
    } else if (strcmp(key, "carmode") == 0) {
        if (strcmp(v, "fixed") == 0) carmode = CAR_FIXED;
        else if (strcmp(v, "breathing") == 0) carmode = CAR_BREATHING;
        else return "carmode is fixed or breathing";
    } else if (strcmp(key, "carfixed") == 0) {
        if (!parse_level(v, &carfixed)) return "carfixed is 0-100";
    } else if (strcmp(key, "carframe") == 0) {
        if (strcmp(v, "id") == 0) carframe = FRAME_ID;
        else if (strcmp(v, "mqb") == 0) carframe = FRAME_MQB;
        else return "carframe is id or mqb";
    } else if (strcmp(key, "carflags") == 0) {
        if (!parse_flags(v, carflags)) return "carflags is 6 hex digits, bytes 1-3 (MQB default F9FF3F)";
    } else if (strcmp(key, "carwalk") == 0) {
        int w = 0;
        while (w < (int)count_of(walk_names) && strcmp(v, walk_names[w]) != 0) w++;
        if (strcmp(v, "on") == 0) w = WALK_BITS_MODE;  // build 12 name
        if (w >= (int)count_of(walk_names)) return "carwalk is off, bits, byte1, byte2 or byte3";
        if (w != WALK_OFF && carframe != FRAME_MQB) return "carwalk needs carframe mqb";
        walk_start_ms = to_ms_since_boot(get_absolute_time());
        walk_shown = -1;
        walk = (uint8_t)w;
    } else {
        return "settings are mode, min, level, carmode, carfixed, carframe, carflags, carwalk";
    }
    return NULL;
}

static const char *const help[] = {
    "mode follow|fixed",
    "min 0-100             follow: min brightness",
    "level 0-100           fixed: fixed brightness",
    "carmode fixed|breathing  carsim: car brightness: fixed, or breathing from 0 to 100 and back",
    "carfixed 0-100           carsim: fixed: fixed car brightness",
    "carframe id|mqb          carsim: backlight frame sent by the module",
    "carflags <hex>           carsim: bytes 1-3 of the MQB frame, default F9FF3F",
    "carwalk off|bits|byte1|byte2|byte3  carsim: at brightness carfixed: bits flips each bit of",
    "                         carflags in turn (2 s flipped, 1 s back, 72 s, then off); byte1-3 runs",
    "                         that byte through 00-FF (0.12 s each, 31 s a round) until off",
    NULL,
};

const module_t backlight_module = {
    .name = "backlight",
    .summary = "MQB format",
    .help = help,
    .key = 1,
    .version = 2,
    .default_on = true,
    .settings = &s,
    .defaults = &defaults,
    .settings_size = sizeof s,
    .rewrite_ids = ids,
    .rewrite_count = count_of(ids),
    .rewrite = rewrite,
    .carsim_ids = ids,
    .carsim_count = count_of(ids),
    .carsim = carsim,
    .observe = observe,
    .print = print,
    .set = set,
    .load = load,
};
