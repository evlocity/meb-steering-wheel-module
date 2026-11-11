#pragma once

#include <stdbool.h>

#include "system.h"

// Operation mode and processor speed plus every module's on/off state and settings, in the
// last 4 KB of flash. A UF2 update doesn't touch that sector. Missing, damaged or outdated
// records fall back to the defaults, and a blank module starts in operation mode normal at
// 48 MHz. Car sim is never stored: saving in car sim keeps the stored mode, and a stored
// car sim loads as normal.

void settings_load(void);                // sets g_mode, g_cpu and every module's settings
bool settings_save(operation_mode_t mode);    // writes and verifies; no restart needed
void settings_defaults(void);            // every module back to its defaults (not saved)
void settings_revert(void);              // back to what is in flash; the operation mode stays
void settings_changed(void);
bool settings_unsaved(void);
