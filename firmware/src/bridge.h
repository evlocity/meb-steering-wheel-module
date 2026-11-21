#pragma once

#include <stdbool.h>
#include <stdint.h>

// Core0's instructions to core1's repeater. One byte each, so writing one never touches
// another; core1's loop reads all four at once as `any`.
typedef union {
    struct {
        // Car->wheel mirroring suppressed, wheel side held recessive. Set and cleared by core0.
        volatile bool block_c2w;
        // Wheel TXD follows g_board.inject (the injector UART's TX). Set by core0 once that UART is
        // loaded, cleared by core1 when it goes idle.
        volatile bool inject;
        // Relayed frame: nothing is mirrored, so the wheel's response stays off the car side.
        // Set by core0 at the PID; cleared by core0 once that response is in, or by core1
        // RELAY_MAX_US after g_relay_since.
        volatile bool relay;
        // Car TXD follows g_board.inject: the adapter answers the car. Set and cleared like inject.
        volatile bool answer;
    };
    volatile uint32_t any;
} bridge_ctl_t;

extern bridge_ctl_t g_bridge;
extern volatile uint32_t g_relay_since;  // time_us_32() at the PID; written before g_bridge.relay

// Operation mode carsim only: wheel side held dominant while set (the LIN break).
extern volatile bool g_carsim_break;

// Incremented by core1 so core0 can tell it is alive before feeding the watchdog.
extern volatile uint32_t g_bridge_heartbeat;

void bridge_core1_entry(void);  // operation mode normal
void carsim_core1_entry(void);  // operation mode carsim
