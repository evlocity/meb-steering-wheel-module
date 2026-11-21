#pragma once

#include <stdbool.h>

#include "system.h"

// Operation mode and processor speed plus every module's on/off state and settings, in the
// last 4 KB of flash. A UF2 update doesn't touch that sector. Missing, damaged or outdated
// records fall back to the defaults, and a blank module starts in operation mode normal at
// 48 MHz. Car sim is never stored: saving in car sim keeps the stored mode, and a stored
// car sim loads as normal. Only the settings_save* calls write flash; a restart carries the live
// settings over in RAM (settings_carry), so they last until power-off unless saved.

void settings_load(void);      // sets g_mode, g_cpu, g_lin_swap and every module's settings
void settings_carry(void);     // call right before a restart: the next run starts with these
bool settings_save(void);      // writes and verifies; no restart needed
bool settings_save_cpu(cpu_speed_t cpu);  // only the speed to flash; call before a restart
bool settings_save_lin(bool swap);        // only the LIN swap to flash; call before a restart
bool settings_save_defaults(void);  // every module to its defaults, in flash too
void settings_defaults(void);  // every module back to its defaults (not saved)
void settings_revert(void);    // modules back to what is in flash; mode and speed stay
void settings_changed(void);
bool settings_unsaved(void);   // module changes, or a mode or speed that differs from flash
