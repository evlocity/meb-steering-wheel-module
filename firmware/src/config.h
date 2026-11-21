#pragma once

// Board and bus constants. Feature settings live in the modules (src/modules/) and are
// changed over USB, see console.c.

#define LIN_BAUD 19200

// Waveshare RP2040-Zero. The transceiver and relay pins depend on the hardware type: board.h.
#define PIN_INJECT  8   // UART1 TX, read back by core1; must not be wired off-board
#define PIN_INJECT_SWAPPED 12  // UART0 TX, the same with `lin swapped`: free on both board types
#define PIN_HW_ID   14  // tied to GND on a hardware type B board, open on type A

// The module's RGB LED (WS2812): one blue flash at start-up, one green when a computer
// connects, one yellow when it disconnects, two green after a save.
#define PIN_LED      16
#define LED_LEVEL    40   // brightness per colour, 0-255: full is glaring
#define LED_LATCH_US 300  // line low this long between frames (WS2812B: 280 us)
#define LED_SWAP_RG 0   // set to 1 if green flashes show red: some modules' LEDs take RGB, not GRB

#define CAR_UART (g_board.car_uart)  // car-side receiver: uart0, or uart1 with `lin swapped`
#define INJ_UART (g_board.inj_uart)  // wheel-side transmitter (via core1): the other one

#define DIAG_MASTER_REQ_ID 0x3C

#define RELEASE_US        20     // both sides recessive this long -> direction unlocked
// UART0 flags the PID mid stop bit; wait one bit so the wheel sees a full stop bit first.
#define INJECT_DELAY_US   (1000000 / LIN_BAUD)
// Relayed frames (module.h): the adapter answers the car like a slave, 1.5 bit times after the
// PID's stop bit. The wheel's own response is kept off the car side for at most as long as LIN
// allows 8 data bytes to take (1.4 x 90 bit times), and a response older than
// RELAY_FRESH_US is not sent any more.
#define ANSWER_DELAY_US   (2 * 1000000 / LIN_BAUD)
#define RELAY_MAX_US      6800
#define RELAY_FRESH_US    150000
#define BYPASS_IDLE_US    300    // bus must be recessive this long before opening the bypass
#define BUS_IDLE_SLEEP_MS 4000   // LIN 2.x bus-idle timeout
#define WATCHDOG_MS       100

// Operation mode carsim: the board plays the car on J2.
#define CARSIM_SLOT_MS   20          // one frame per slot
#define CARSIM_LISTEN_MS 1000        // the bus must stay quiet this long before sending
#define CARSIM_POLL_IDS  {0x0E, 0x0F}  // slave frames the car polls: the buttons' presses
