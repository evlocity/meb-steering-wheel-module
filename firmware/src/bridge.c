#include "bridge.h"

#include "config.h"
#include "hardware/structs/sio.h"
#include "hardware/structs/timer.h"
#include "hardware/structs/uart.h"
#include "pico/platform.h"

volatile bool g_block_c2w;
volatile bool g_inject;
volatile bool g_bench_break;
volatile uint32_t g_bridge_heartbeat;

enum dir { DIR_IDLE, DIR_C2W, DIR_W2C };

#define M_CAR_RX (1u << PIN_CAR_RX)
#define M_CAR_TX (1u << PIN_CAR_TX)
#define M_WHL_RX (1u << PIN_WHL_RX)
#define M_WHL_TX (1u << PIN_WHL_TX)
#define M_INJECT (1u << PIN_INJECT)

static inline void drive(uint32_t mask, bool level) {
    if (level) sio_hw->gpio_set = mask;
    else sio_hw->gpio_clr = mask;
}

// Runs from RAM so flash/XIP stalls can't add latency to the mirrored edges.
void __not_in_flash_func(bridge_core1_entry)(void) {
    enum dir dir = DIR_IDLE;
    bool releasing = false;
    uint32_t release_t0 = 0;

    for (;;) {
        g_bridge_heartbeat++;
        uint32_t in = sio_hw->gpio_in;
        bool car = in & M_CAR_RX;
        bool whl = in & M_WHL_RX;

        if (g_inject || g_block_c2w) {
            if (g_inject && !(uart1_hw->fr & UART_UARTFR_BUSY_BITS)) g_inject = false;
            drive(M_CAR_TX, true);
            drive(M_WHL_TX, g_inject ? (in & M_INJECT) : true);
            dir = DIR_IDLE;
            releasing = false;
            continue;
        }

        if (dir == DIR_IDLE) {
            if (!car) dir = DIR_C2W;
            else if (!whl) dir = DIR_W2C;
        }

        switch (dir) {
        case DIR_C2W:
            drive(M_WHL_TX, car);
            drive(M_CAR_TX, true);
            break;
        case DIR_W2C:
            drive(M_CAR_TX, whl);
            drive(M_WHL_TX, true);
            break;
        default:
            drive(M_CAR_TX | M_WHL_TX, true);
            break;
        }

        // Unlock only when both sides are recessive, so the far side's echo of
        // our own drive is never mistaken for a new transmission.
        if (dir != DIR_IDLE) {
            if (car && whl) {
                uint32_t now = timer_hw->timerawl;
                if (!releasing) {
                    releasing = true;
                    release_t0 = now;
                } else if (now - release_t0 >= RELEASE_US) {
                    dir = DIR_IDLE;
                    releasing = false;
                }
            } else {
                releasing = false;
            }
        }
    }
}

// Bench master: the wheel side follows UART1, which core0 drives as the LIN master.
// The SDK's UART break disables the UART for 15 bit times, hence the separate break flag.
void __not_in_flash_func(bench_core1_entry)(void) {
    for (;;) {
        g_bridge_heartbeat++;
        drive(M_WHL_TX, !g_bench_break && (sio_hw->gpio_in & M_INJECT));
    }
}
