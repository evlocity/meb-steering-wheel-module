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

// Probe mode (console `probe`): the send key sends the probe code, the next and prev keys step
// it and don't reach the car. Not a setting, so a restart ends it and resets the keys. Only the
// code is replaced; the wheel's other bytes pass, so a long press stays a long press.
enum { PROBE_SEND, PROBE_NEXT, PROBE_PREV, PROBE_KEYS };
static volatile bool probe_on, probe_changed;
static volatile uint8_t probe_in = KEYS, probe_code = 0x01;
static volatile uint8_t probe_key[PROBE_KEYS] = {0x23, 0x04, 0x05};  // view, up, down
static uint8_t probe_last = NO_KEY;  // the last wheel key, so a held key steps once

// What this wheel key does in probe mode, -1 = nothing (or probe mode is off).
static int __not_in_flash_func(probe_role)(uint8_t key) {
    for (int i = 0; probe_on && key != NO_KEY && i < PROBE_KEYS; i++) {
        if (probe_key[i] == key) return i;
    }
    return -1;
}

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

// The next code in this frame, either way, that no button has and that isn't "no key".
static uint8_t __not_in_flash_func(step)(uint8_t in, uint8_t from, int dir) {
    uint8_t code = from;
    for (int i = 0; i < 256; i++) {
        code = (uint8_t)(code + dir);
        if (code != (in == KEYS ? NO_KEY : NO_CRUISE) && !pressed(in, code)) break;
    }
    return code;
}

static void __not_in_flash_func(relay_keys)(uint8_t *d, uint32_t now) {
    const uint8_t key = d[1];
    if (now - wheel_cruise_us >= OTHER_FRAME_US) wheel_cruise = NO_CRUISE;
    const button_t *to = sent_for(pressed(KEYS, key));
    const int role = probe_role(key);
    if (role == PROBE_SEND) {
        d[1] = probe_in == KEYS ? probe_code : NO_KEY;  // a cruise code goes in the cruise frame
        if (probe_in != KEYS) d[3] = 0;
    } else if (role >= 0) {
        if (key != probe_last) {
            probe_code = step(probe_in, probe_code, role == PROBE_NEXT ? 1 : -1);
            probe_changed = true;
        }
        d[1] = NO_KEY;
        d[3] = 0;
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
    probe_last = key;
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
    const int role = probe_role(wheel_key);
    if (role == PROBE_SEND) {
        if (probe_in == CRUISE && d[2] == NO_CRUISE) d[2] = probe_code;
    } else if (role < 0 && wheel_key != TA_KEY && (to = sent_for(pressed(KEYS, wheel_key)))) {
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

static const char *key_name(uint8_t code) {
    const button_t *b = pressed(KEYS, code);
    return b ? b->name : "?";
}

void buttons_probe_print(void) {
    if (!probe_on) {
        printf("probe: off\n");
        return;
    }
    printf("probe: on (press %s to send frame 0x%02X with code %02X, press %s/%s to cycle codes)\n",
           key_name(probe_key[PROBE_SEND]), probe_in == KEYS ? KEYS_ID : CRUISE_ID, probe_code,
           key_name(probe_key[PROBE_NEXT]), key_name(probe_key[PROBE_PREV]));
}

void buttons_probe_poll(void) {
    if (!probe_changed) return;
    probe_changed = false;
    buttons_probe_print();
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

// Frame and code change together while the interrupt can't use them.
static void probe_set(uint8_t in, uint8_t code, bool on) {
    probe_on = false;
    probe_in = in;
    probe_code = code;
    probe_last = NO_KEY;
    probe_on = on;
}

static const char *probe_set_key(int role, const char *name) {
    const button_t *b = named(name);
    if (!b || b->in != KEYS) return "a probe key is a wheel-key button (0x0E), see `buttons`";
    for (int i = 0; i < PROBE_KEYS; i++) {
        if (i != role && probe_key[i] == b->code) return "that button already has another probe role";
    }
    probe_key[role] = b->code;
    return NULL;
}

const char *buttons_probe(const char *what, const char *value) {
    static const char *const set_key[PROBE_KEYS] = {"setsendbutton", "setnextbutton", "setprevbutton"};
    const uint8_t none = probe_in == KEYS ? NO_KEY : NO_CRUISE;
    uint8_t code;
    if (!what) return NULL;
    if (!value && (strcmp(what, "on") == 0 || strcmp(what, "off") == 0)) {
        probe_set(probe_in, probe_code, what[1] == 'n');
    } else if (!value && (strcmp(what, "next") == 0 || strcmp(what, "prev") == 0)) {
        probe_set(probe_in, step(probe_in, probe_code, what[0] == 'n' ? 1 : -1), true);
    } else if (value && strcmp(what, "send") == 0) {
        if (!parse_code(value, &code)) return "the code is one or two hex digits, 00-FF";
        if (code == none) return probe_in == KEYS ? "00 is no key" : "80 is no cruise key";
        probe_set(probe_in, code, true);
    } else if (value && strcmp(what, "setframe") == 0) {
        bool cruise = strcmp(value, "cruise") == 0;
        if (!cruise && strcmp(value, "normal") != 0) return "the frame is normal (0x0E) or cruise (0x0F)";
        uint8_t in = cruise ? CRUISE : KEYS;
        if (in != probe_in) probe_set(in, step(in, cruise ? NO_CRUISE : NO_KEY, 1), probe_on);
    } else {
        for (int i = 0; value && i < PROBE_KEYS; i++) {
            if (strcmp(what, set_key[i]) == 0) return probe_set_key(i, value);
        }
        return "expected: on, off, next, prev, send <hex>, setframe normal|cruise or "
               "setsendbutton|setnextbutton|setprevbutton <button>";
    }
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
