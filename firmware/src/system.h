#pragma once

#include <stdint.h>

// Operation mode: what the board as a whole does on the bus. Fixed for a run; changing it
// saves the settings and restarts. Car sim is never stored: it lasts until power-off.
typedef enum {
    MODE_NORMAL,   // in the LIN wire: bridge running, modules rewrite frames
    MODE_PASSIVE,  // bypass closed, never transmits; modules only observe
    MODE_CARSIM,   // plays the car on J2 (bench only); never saved, gone after power-off
    MODE_COUNT
} operation_mode_t;

extern operation_mode_t g_mode;
extern const char *const mode_names[MODE_COUNT];

// Saves the settings (with the new mode, unless it is car sim) and restarts into it.
void system_switch_mode(operation_mode_t mode);

// Processor speed. Fixed for a run like the operation mode; changing it saves the settings
// and restarts. A blank board starts at 48 MHz: less load on the 5 V regulator (U4).
typedef enum { CPU_48MHZ, CPU_125MHZ, CPU_COUNT } cpu_speed_t;

extern cpu_speed_t g_cpu;
extern const uint8_t cpu_mhz[CPU_COUNT];

void system_switch_cpu(cpu_speed_t cpu);
