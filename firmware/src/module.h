#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "lin.h"
#include "system.h"

// A feature of the adapter. Each module can be switched on and off, owns a settings
// struct that is kept in flash, and only touches the frame IDs it lists. To add one,
// write src/modules/<name>.c and list it in modules.c.
typedef struct module {
    const char *name;     // console name, one word
    const char *summary;  // one line for help
    // One line per setting, NULL-terminated: "<key> <spec>  <description>", spec like
    // follow|fixed or 0-100. The description is optional; "carsim:" in front marks a
    // carsim-only setting (kept out of `settings`: like the carsim mode it is never saved,
    // and changing it is no unsaved change), "<x>:" one that only matters while the
    // module's mode is <x>, or after "carsim:" while its carmode is <x>.
    // Continuation lines are indented. The console app builds its controls from these.
    const char *const *help;

    uint8_t key;      // flash record key: unique, never reused
    uint8_t version;  // bump when the settings struct changes; older records are ignored
    bool default_on;
    void *settings;
    const void *defaults;
    uint8_t settings_size;

    // Operation mode normal: frames whose response this module replaces on the wheel side.
    // Called from the UART IRQ right after the PID, so it must be RAM-resident and quick.
    // Fills `data` (no checksum) and returns its length, which must match the car's frame.
    const uint8_t *rewrite_ids;
    uint8_t rewrite_count;
    int (*rewrite)(uint8_t id, uint8_t *data);

    // Operation mode normal: frames the wheel answers itself that this module changes on their
    // way to the car. While a module takes such a frame, the adapter answers the car in the
    // wheel's place: each response from the wheel goes to the car at the next header for that
    // ID (one poll late), after `relay` has changed it in place (`len` data bytes, no checksum).
    // Called from the UART IRQ like rewrite. `relays` tells whether the module takes the frame
    // right now (NULL = always); call modules_sync() when its answer changes. In operation mode
    // carsim the board is the car: `relay` then changes the frame as the board logs it.
    const uint8_t *relay_ids;
    uint8_t relay_count;
    void (*relay)(uint8_t id, uint8_t *data, uint8_t len);
    bool (*relays)(uint8_t id);

    // Operation mode carsim: frames this module publishes as the car. Same contract as rewrite,
    // called from the main loop.
    const uint8_t *carsim_ids;
    uint8_t carsim_count;
    int (*carsim)(uint8_t id, uint8_t *data);

    // Every complete frame on the car side, in every operation mode. UART IRQ: keep it short.
    void (*observe)(const lin_frame_t *f);

    // Console: print the settings as " key=value" pairs; apply one (NULL = ok, else the error).
    void (*print)(void);
    const char *(*set)(const char *key, const char *value);

    // Called each time the module is switched on (and at start-up when it is on), so it starts
    // from a clean state instead of whatever it saw before it was switched off. Optional.
    void (*load)(void);
} module_t;

// A module that is off is unloaded: none of its hooks run, it owns no frames (they pass
// unchanged), carsim doesn't send its frames, and its settings can't be changed.
extern const module_t *const modules[];
extern const unsigned module_count;
extern volatile bool module_on[];  // indexed like modules[]; call modules_sync() after changing it

const module_t *module_find(const char *name);
int module_index(const module_t *m);
void modules_sync(void);
