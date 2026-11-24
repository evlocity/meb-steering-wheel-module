// Button remap: the car gets another button than the one pressed on the wheel.
//
// The buttons report presses in two frames (README §1, "Frame reference"):
//   0x0E wheel keys:  byte 1 = key code (0 = none), byte 3 = 1 while a key is held
//   0x0F cruise keys: byte 2 = key code (0x80 = none), byte 3 bit 6 = Travel Assist,
//                     byte 0 = E2E CRC over the rest
// Travel Assist shows in both: 0x0E code 0x74 and the 0x0F bit.

#include <stdio.h>
#include <string.h>

#include "buttons.h"
#include "module.h"
#include "pico/stdlib.h"

#define KEYS_ID   0x0E
#define CRUISE_ID 0x0F
#define FRAME_LEN 8
#define NO_KEY    0x00
#define NO_CRUISE 0x80
#define TA_KEY    0x74
#define TA_BIT    0x40
#define PROBE_KEY 0x23  // View: while a probe runs, the car gets the probe code for it
// A press seen in one frame changes the other frame for this long after it was last seen.
#define OTHER_FRAME_US 150000

enum { KEYS, CRUISE, BOTH };  // the frame a button is reported in

typedef struct {
    uint8_t slot;      // what a saved remap refers to: 1 to SLOTS-1, never change or reuse one
    const char *name;  // console name
    uint8_t in;
    uint8_t code;
} button_t;

// To add a button: the next free slot, a name, its frame and its code there (the console app's
// log names unknown codes). Not const, so it is in RAM: the UART interrupt searches it.
static button_t buttons[] = {
    {1, "menu-right", KEYS, 0x02},
    {2, "menu-left", KEYS, 0x03},
    {3, "up", KEYS, 0x04},
    {4, "down", KEYS, 0x05},
    {5, "ok", KEYS, 0x07},
    {6, "vol-up", KEYS, 0x10},
    {7, "vol-down", KEYS, 0x11},
    {8, "next", KEYS, 0x15},
    {9, "previous", KEYS, 0x16},
    {10, "voice", KEYS, 0x19},
    {11, "view", KEYS, 0x23},
    {12, "heat", KEYS, 0x25},
    {19, "radar", KEYS, 0x0C},
    {13, "set", CRUISE, 0x81},
    {14, "cruise-up", CRUISE, 0x82},
    {15, "cruise-down", CRUISE, 0x84},
    {16, "res", CRUISE, 0x88},
    {17, "distance", CRUISE, 0xB0},
    {18, "travel-assist", BOTH, TA_KEY},
};

#define SLOTS 48  // room for more buttons without changing the saved settings

typedef struct {
    uint8_t sent[SLOTS];  // per slot: the slot of the button the car gets instead, 0 = no remap
} remap_t;

static remap_t s;
static const remap_t defaults = {{[9] = 3, [8] = 4}};  // previous -> up, next -> down
static const uint8_t ids[] = {KEYS_ID, CRUISE_ID};

// What the wheel last reported in each frame, and when. Each frame's handler forgets the other
// frame's key once it is too old, so a key that stopped being reported can't stay pressed.
static uint8_t wheel_key = NO_KEY, wheel_cruise = NO_CRUISE;
static uint32_t wheel_key_us, wheel_cruise_us;

// The probe (console `probe`): not a setting, so it is never saved and a restart ends it. Only
// the code is replaced; the wheel's other bytes pass, so a long press stays a long press.
static volatile bool probe_on;
static volatile uint8_t probe_in, probe_code;

static bool __not_in_flash_func(probing)(uint8_t wheel) { return probe_on && wheel == PROBE_KEY; }

// The button with this code in the wheel-key frame (Travel Assist included) or the cruise frame.
static const button_t *__not_in_flash_func(pressed)(uint8_t in, uint8_t code) {
    for (unsigned i = 0; i < count_of(buttons); i++) {
        const button_t *b = &buttons[i];
        if (b->code == code && (b->in == in || (b->in == BOTH && in == KEYS))) return b;
    }
    return NULL;
}

// The other button the car gets for this one, NULL if it isn't remapped.
static const button_t *__not_in_flash_func(sent_for)(const button_t *b) {
    uint8_t slot = b && b->slot < SLOTS ? s.sent[b->slot] : 0;
    for (unsigned i = 0; slot && i < count_of(buttons); i++) {
        if (buttons[i].slot == slot) return &buttons[i];
    }
    return NULL;
}

// 0x0F byte 0 is a CRC-8 (polynomial 0x2F) over bytes 1-7 and a secret byte. A CRC is linear,
// so what changed in bytes 1-7 gives what changes in byte 0, without the secret.
static uint8_t __not_in_flash_func(crc_change)(const uint8_t *was, const uint8_t *now) {
    uint8_t crc = 0;
    for (int i = 1; i <= FRAME_LEN; i++) {  // the last round is the secret byte: no change
        if (i < FRAME_LEN) crc ^= was[i] ^ now[i];
        for (int k = 0; k < 8; k++) crc = (crc & 0x80) ? (uint8_t)(crc << 1) ^ 0x2F : (uint8_t)(crc << 1);
    }
    return crc;
}

static void __not_in_flash_func(relay_keys)(uint8_t *d, uint32_t now) {
    const uint8_t key = d[1];
    if (now - wheel_cruise_us >= OTHER_FRAME_US) wheel_cruise = NO_CRUISE;
    const button_t *to = sent_for(pressed(KEYS, key));
    if (probing(key)) {
        d[1] = probe_in == KEYS ? probe_code : NO_KEY;  // a cruise code goes in the cruise frame
        if (probe_in != KEYS) d[3] = 0;
    } else if (to && to->in == CRUISE) {
        d[1] = NO_KEY;  // the cruise frame carries it
        d[3] = 0;
    } else if (to) {
        d[1] = to->code;
    } else if (key == NO_KEY) {
        // A cruise key that is sent as a wheel key or as Travel Assist shows up here.
        to = sent_for(pressed(CRUISE, wheel_cruise));
        if (to && to->in != CRUISE) {
            d[1] = to->code;
            d[3] = 1;
        }
    }
    wheel_key = key;
    wheel_key_us = now;
}

static void __not_in_flash_func(relay_cruise)(uint8_t *d, uint32_t now) {
    uint8_t was[FRAME_LEN];
    for (int i = 0; i < FRAME_LEN; i++) was[i] = d[i];
    if (now - wheel_key_us >= OTHER_FRAME_US) wheel_key = NO_KEY;
    const button_t *to;

    // The wheel's Travel Assist bit, when Travel Assist is sent as another button.
    if ((was[3] & TA_BIT) && (to = sent_for(pressed(KEYS, TA_KEY)))) {
        d[3] &= (uint8_t)~TA_BIT;
        if (to->in == CRUISE && d[2] == NO_CRUISE) d[2] = to->code;
    }
    // The cruise key in this frame.
    if ((to = sent_for(pressed(CRUISE, was[2])))) {
        d[2] = to->in == CRUISE ? to->code : NO_CRUISE;
        if (to->in == BOTH) d[3] |= TA_BIT;
    }
    // A wheel key that is sent as a cruise key or as Travel Assist (its own bit: see above).
    if (probing(wheel_key)) {
        if (probe_in == CRUISE && d[2] == NO_CRUISE) d[2] = probe_code;
    } else if (wheel_key != TA_KEY && (to = sent_for(pressed(KEYS, wheel_key)))) {
        if (to->in == CRUISE && d[2] == NO_CRUISE) d[2] = to->code;
        if (to->in == BOTH) d[3] |= TA_BIT;
    }
    d[0] ^= crc_change(was, d);
    wheel_cruise = was[2];
    wheel_cruise_us = now;
}

static void __not_in_flash_func(relay)(uint8_t id, uint8_t *data, uint8_t len) {
    if (len != FRAME_LEN) return;
    if (id == KEYS_ID) relay_keys(data, time_us_32());
    else relay_cruise(data, time_us_32());
}

// A frame is only taken while a remap involves it, so the other one keeps passing untouched.
static bool relays(uint8_t id) {
    if (probe_on && (id == KEYS_ID || probe_in == CRUISE)) return true;
    for (unsigned i = 0; i < count_of(buttons); i++) {
        const button_t *b = &buttons[i], *to = sent_for(b);
        if (!to) continue;
        bool keys = b->in != CRUISE || to->in != CRUISE;
        bool cruise = b->in != KEYS || to->in != KEYS;
        if (id == KEYS_ID ? keys : cruise) return true;
    }
    return false;
}

static void load(void) {
    wheel_key = NO_KEY;
    wheel_cruise = NO_CRUISE;
}

static void print(void) {
    for (unsigned i = 0; i < count_of(buttons); i++) {
        const button_t *to = sent_for(&buttons[i]);
        printf(" %s=%s", buttons[i].name, to ? to->name : "none");
    }
}

static const button_t *named(const char *name) {
    for (unsigned i = 0; i < count_of(buttons); i++) {
        if (strcmp(buttons[i].name, name) == 0) return &buttons[i];
    }
    return NULL;
}

static const char *set(const char *key, const char *value) {
    const button_t *b = named(key), *to = named(value);
    if (!b || b->slot >= SLOTS) return "no such button; `buttons` lists them";
    if (!to && strcmp(value, "none") != 0) return "the value is another button's name, or none";
    s.sent[b->slot] = to && to != b ? to->slot : 0;
    load();  // a press in progress doesn't carry over to the new remap
    return NULL;
}

void buttons_probe_print(void) {
    if (!probe_on) {
        printf("probe: none, view works as usual\n");
        return;
    }
    const button_t *b = pressed(probe_in, probe_code);
    printf("probe: view sends 0x%02X code %02X (%s)\n", probe_in == KEYS ? KEYS_ID : CRUISE_ID, probe_code,
           b ? b->name : "unknown");
}

static bool parse_code(const char *text, uint8_t *code) {
    unsigned v = 0;
    int n = 0;
    for (; text[n]; n++) {
        char c = text[n];
        int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
        if (d < 0 || n >= 2) return false;
        v = v * 16 + (unsigned)d;
    }
    *code = (uint8_t)v;
    return n > 0;
}

// The next code in this frame, either way, that no button has and that isn't "no key".
static uint8_t step(uint8_t in, uint8_t from, int dir) {
    uint8_t code = from;
    for (int i = 0; i < 256; i++) {
        code = (uint8_t)(code + dir);
        if (code != (in == KEYS ? NO_KEY : NO_CRUISE) && !pressed(in, code)) break;
    }
    return code;
}

const char *buttons_probe(const char *what, const char *value) {
    uint8_t in = probe_on ? probe_in : KEYS, code = probe_on ? probe_code : NO_KEY;
    if (!what) return NULL;
    if (strcmp(what, "off") == 0 && !value) {
        probe_on = false;
        return NULL;
    }
    if ((strcmp(what, "next") == 0 || strcmp(what, "prev") == 0) && !value) {
        code = step(in, code, what[0] == 'n' ? 1 : -1);
    } else {
        if (strcmp(what, "cruise") == 0 && value) in = CRUISE, what = value;
        else if (value) return "expected: off, next, prev, <hex> or cruise <hex>";
        else in = KEYS;
        if (!parse_code(what, &code)) return "the code is one or two hex digits, 00-FF";
        if (code == (in == KEYS ? NO_KEY : NO_CRUISE)) return in == KEYS ? "00 is no key" : "80 is no cruise key";
    }
    probe_on = false;  // the interrupt never sees a new code with the old frame
    probe_in = in;
    probe_code = code;
    probe_on = true;
    return NULL;
}

static const char *const help[] = {
    "* none|*  the button the car gets instead; none = no remap",
    NULL,
};

const module_t buttons_module = {
    .name = "buttons",
    .summary = "button remap",
    .help = help,
    .key = 2,
    .version = 1,
    .default_on = true,
    .settings = &s,
    .defaults = &defaults,
    .settings_size = sizeof s,
    .relay_ids = ids,
    .relay_count = count_of(ids),
    .relay = relay,
    .relays = relays,
    .print = print,
    .set = set,
    .load = load,
};
