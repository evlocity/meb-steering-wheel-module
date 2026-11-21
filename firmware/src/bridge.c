#include "bridge.h"

#include "board.h"
#include "config.h"
#include "hardware/structs/sio.h"
#include "hardware/structs/timer.h"
#include "hardware/structs/uart.h"
#include "pico/platform.h"

bridge_ctl_t g_bridge;
volatile uint32_t g_relay_since;
volatile bool g_carsim_break;
volatile uint32_t g_bridge_heartbeat;

enum dir { DIR_IDLE, DIR_C2W, DIR_W2C };

static inline void drive(uint32_t mask, bool level) {
    if (level) sio_hw->gpio_set = mask;
    else sio_hw->gpio_clr = mask;
}

// Runs from RAM so flash/XIP stalls can't add latency to the mirrored edges.
void __not_in_flash_func(bridge_core1_entry)(void) {
    // The board's pins, read once: the loop works on these masks.
    const uint32_t m_car_rx = 1u << g_board.car_rx, m_car_tx = 1u << g_board.car_tx;
    const uint32_t m_whl_rx = 1u << g_board.whl_rx, m_whl_tx = 1u << g_board.whl_tx;
    const uint32_t m_inject = 1u << g_board.inject;
    uart_hw_t *const inj = uart_get_hw(g_board.inj_uart);
    enum dir dir = DIR_IDLE;
    bool releasing = false;
    uint32_t release_t0 = 0;

    for (;;) {
        g_bridge_heartbeat++;
        uint32_t in = sio_hw->gpio_in;
        bool car = in & m_car_rx;
        bool whl = in & m_whl_rx;

        if (g_bridge.any) {
            // Each flag is read before the UART: core0 sets it only once UART1 is busy.
            if (g_bridge.inject && !(inj->fr & UART_UARTFR_BUSY_BITS)) g_bridge.inject = false;
            if (g_bridge.answer && !(inj->fr & UART_UARTFR_BUSY_BITS)) g_bridge.answer = false;
            if (g_bridge.relay && timer_hw->timerawl - g_relay_since >= RELAY_MAX_US) g_bridge.relay = false;
            bool tx = in & m_inject;  // the injector UART's TX pin, high while it is idle
            drive(m_whl_tx, g_bridge.inject ? tx : true);
            drive(m_car_tx, g_bridge.answer ? tx : true);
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
            drive(m_whl_tx, car);
            drive(m_car_tx, true);
            break;
        case DIR_W2C:
            drive(m_car_tx, whl);
            drive(m_whl_tx, true);
            break;
        default:
            drive(m_car_tx | m_whl_tx, true);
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

// Carsim: the wheel side follows UART1, which core0 drives as the LIN master.
// The SDK's UART break disables the UART for 15 bit times, hence the separate break flag.
void __not_in_flash_func(carsim_core1_entry)(void) {
    const uint32_t m_whl_tx = 1u << g_board.whl_tx, m_inject = 1u << g_board.inject;
    for (;;) {
        g_bridge_heartbeat++;
        drive(m_whl_tx, !g_carsim_break && (sio_hw->gpio_in & m_inject));
    }
}
