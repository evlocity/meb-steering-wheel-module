#pragma once

#include <stdbool.h>
#include <stdint.h>

// Operation mode: what the board as a whole does on the bus. Fixed for a run; changing it
// restarts the board, and only `save` stores it. Car sim is never stored: it lasts until power-off.
typedef enum {
    MODE_NORMAL,   // in the LIN wire: bridge running, modules rewrite frames
    MODE_PASSIVE,  // bypass closed, never transmits; modules only observe
    MODE_CARSIM,   // plays the car on J2 (bench only); never saved, gone after power-off
    MODE_COUNT
} operation_mode_t;

extern operation_mode_t g_mode;
extern const char *const mode_names[MODE_COUNT];

// Restarts into the new mode; unsaved settings carry over, flash is not written.
void system_switch_mode(operation_mode_t mode);

// Processor speed. Fixed for a run like the operation mode; changing it saves the speed (only
// that) and restarts. A blank board starts at 48 MHz: less load on the 5 V regulator (U4).
typedef enum { CPU_48MHZ, CPU_125MHZ, CPU_COUNT } cpu_speed_t;

extern cpu_speed_t g_cpu;
extern const uint8_t cpu_mhz[CPU_COUNT];

void system_switch_cpu(cpu_speed_t cpu);

// LIN wires swapped in the harness: car on J2, buttons on J1. Fixed for a run; changing it saves
// it (only that) and restarts. Type A boards only (board_swap_lin); off on a blank board.
extern bool g_lin_swap;

void system_switch_lin(bool swap);

// Every module back to its defaults, saved (the stored mode and speed stay), then a restart.
void system_save_defaults(void);

// Restarts like a power-up: unsaved changes and car sim are dropped, flash is not written.
void system_restart(void);
