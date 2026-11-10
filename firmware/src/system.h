#pragma once

// Operation mode: what the board as a whole does on the bus. Fixed for a run; changing it
// saves the settings and restarts.
typedef enum {
    MODE_NORMAL,   // in the LIN wire: bridge running, modules rewrite frames
    MODE_PASSIVE,  // bypass closed, never transmits; modules only observe
    MODE_CARSIM,   // plays the car on J2 (bench only): sends the car's schedule
    MODE_COUNT
} operation_mode_t;

extern operation_mode_t g_mode;
extern const char *const mode_names[MODE_COUNT];

// Saves the settings with the new operation mode and restarts into it.
void system_switch_mode(operation_mode_t mode);
