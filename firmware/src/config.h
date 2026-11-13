#pragma once

// Board and bus constants. Feature settings live in the modules (src/modules/) and are
// changed over USB, see console.c.

#define LIN_BAUD 19200

// Waveshare RP2040-Zero. Order follows the TJA1021 pins so the PCB routes on one layer.
#define PIN_CAR_RX  1   // <- U2 RXD, also UART0 RX
#define PIN_CAR_SLP 2   // -> U2 SLP_N
#define PIN_CAR_TX  3   // -> U2 TXD (car side, slave transceiver)
#define PIN_BYPASS  4   // -> K1 LED; high = bypass open = adapter inserted
#define PIN_WHL_RX  5   // <- U3 RXD
#define PIN_WHL_SLP 6   // -> U3 SLP_N
#define PIN_WHL_TX  7   // -> U3 TXD (wheel side, master transceiver)
#define PIN_INJECT  8   // UART1 TX, read back by core1; must not be wired off-board

// The module's RGB LED (WS2812): one blue flash at start-up, one green when a computer
// connects, one yellow when it disconnects, two green after a save.
#define PIN_LED      16
#define LED_LEVEL    40   // brightness per colour, 0-255: full is glaring
#define LED_LATCH_US 300  // line low this long between frames (WS2812B: 280 us)
#define LED_SWAP_RG 0   // set to 1 if green flashes show red: some modules' LEDs take RGB, not GRB

#define CAR_UART uart0  // car-side receiver
#define INJ_UART uart1  // wheel-side transmitter (via core1)

#define DIAG_MASTER_REQ_ID 0x3C

#define RELEASE_US        20     // both sides recessive this long -> direction unlocked
// UART0 flags the PID mid stop bit; wait one bit so the wheel sees a full stop bit first.
#define INJECT_DELAY_US   (1000000 / LIN_BAUD)
#define BYPASS_IDLE_US    300    // bus must be recessive this long before opening the bypass
#define BUS_IDLE_SLEEP_MS 4000   // LIN 2.x bus-idle timeout
#define WATCHDOG_MS       100

// Operation mode carsim: the board plays the car on J2.
#define CARSIM_SLOT_MS   20          // one frame per slot
#define CARSIM_LISTEN_MS 1000        // the bus must stay quiet this long before sending
#define CARSIM_POLL_IDS  {0x0E, 0x0F}  // slave frames the car polls: the buttons' presses
