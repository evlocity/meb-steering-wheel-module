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
#define STEPS     0xFF  // carlevel value: step through car_steps
#define STEP_MS   3000

enum { FOLLOW, FIXED };
enum { FRAME_ID, FRAME_MQB };

typedef struct {
    uint8_t mode;   // FOLLOW: copy the car's brightness; FIXED: always `level`
    uint8_t min;    // floor in FOLLOW mode
    uint8_t level;  // brightness in FIXED mode
} backlight_settings_t;

static backlight_settings_t s;
static const backlight_settings_t defaults = {FOLLOW, 0, LIGHT_MAX};

// Carsim settings live in RAM only, like the carsim mode: never saved, back to these at start-up.
static uint8_t carlevel = STEPS;      // brightness the car sends, or STEPS
static uint8_t carframe = FRAME_MQB;  // send 0x0D as the ID does, or already in the MQB format
static const uint8_t ids[] = {LIGHT_ID};
static const uint8_t car_steps[] = {100, 50, 11, 0};

static volatile uint8_t car_level = LIGHT_MAX;  // last valid byte 0 from the car; full until then
static int carsim_last = -1;                     // last brightness carsim reported

static uint8_t __not_in_flash_func(wheel_level)(uint8_t car) {
    if (s.mode == FIXED) return s.level;
    if (car > LIGHT_MAX) car = LIGHT_MAX;
    return car < s.min ? s.min : car;
}

static int __not_in_flash_func(mqb_frame)(uint8_t level, uint8_t *d) {
    d[0] = level;
    d[1] = 0xF9;
    d[2] = 0xFF;
    d[3] = 0x3F;
    return LIGHT_LEN;
}

// Runs before the car's own data arrives, so the car's brightness applies from the next
// 0x0D on (one schedule period of lag).
static int __not_in_flash_func(rewrite)(uint8_t id, uint8_t *data) {
    (void)id;
    return mqb_frame(wheel_level(car_level), data);
}

static void observe(const lin_frame_t *f) {
    if (g_mode != MODE_CARSIM && lin_frame_is(f, LIGHT_ID, LIGHT_LEN)) car_level = f->bytes[0];
}

static int carsim(uint8_t id, uint8_t *data) {
    (void)id;
    uint8_t b = carlevel;
    if (b == STEPS) b = car_steps[time_us_32() / (STEP_MS * 1000u) % count_of(car_steps)];
    if (b != carsim_last) {
        printf("backlight: car brightness %u\n", b);
        carsim_last = b;
    }
    if (carframe == FRAME_MQB) return mqb_frame(wheel_level(b), data);
    data[0] = b;
    data[1] = 0x7F;
    data[2] = b;
    data[3] = 0x3F;
    return LIGHT_LEN;
}

static void load(void) {
    car_level = LIGHT_MAX;
    carsim_last = -1;
}

static void print(void) {
    printf(" mode=%s min=%u level=%u carlevel=", s.mode == FIXED ? "fixed" : "follow", s.min, s.level);
    if (carlevel == STEPS) printf("steps");
    else printf("%u", carlevel);
    printf(" carframe=%s", carframe == FRAME_ID ? "id" : "mqb");
}

static bool parse_level(const char *v, uint8_t *out) {
    char *end;
    long n = strtol(v, &end, 10);
    if (end == v || *end || n < 0 || n > LIGHT_MAX) return false;
    *out = (uint8_t)n;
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
    } else if (strcmp(key, "carlevel") == 0) {
        if (strcmp(v, "steps") == 0) carlevel = STEPS;
        else if (!parse_level(v, &carlevel)) return "carlevel is steps or 0-100";
    } else if (strcmp(key, "carframe") == 0) {
        if (strcmp(v, "id") == 0) carframe = FRAME_ID;
        else if (strcmp(v, "mqb") == 0) carframe = FRAME_MQB;
        else return "carframe is id or mqb";
    } else {
        return "settings are mode, min, level, carlevel, carframe";
    }
    return NULL;
}

static const char *const help[] = {
    "mode follow|fixed",
    "min 0-100             follow: min brightness",
    "level 0-100           fixed: fixed brightness",
    "carlevel steps|0-100  carsim: steps = 100, 50, 11, 0 every 3 s",
    "carframe id|mqb       carsim: backlight frame sent by the module",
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
