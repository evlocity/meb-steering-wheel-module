#pragma once

#include <stdbool.h>
#include <stdint.h>

// Written by core0, read by core1.
extern volatile bool g_block_c2w;  // car->wheel mirroring suppressed, wheel side held recessive
// Set by core0 once UART1 is loaded, cleared by core1 when UART1 goes idle.
extern volatile bool g_inject;     // wheel TXD follows PIN_INJECT (UART1 TX)

// Operation mode carsim only: wheel side held dominant while set (the LIN break).
extern volatile bool g_carsim_break;

// Incremented by core1 so core0 can tell it is alive before feeding the watchdog.
extern volatile uint32_t g_bridge_heartbeat;

void bridge_core1_entry(void);  // operation mode normal
void carsim_core1_entry(void);  // operation mode carsim
