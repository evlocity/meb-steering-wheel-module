#pragma once

// The mode is set over USB serial and kept in flash (main.c):
//   bridge  normal operation (default on a blank module)
//   sniff   passive listener: bypass stays closed, bridge never starts, only logs
//   bench1  bench test without a car: the board is the LIN master on J2 and sends the
//           MQB light frame (buttons on J2); bypass closed, every frame is logged
//   bench2  as bench1, but sends the ID's light frame: plays the car for a second board
#define BENCH_SLOT_MS   20    // one frame per slot: 0x0D, then polls for 0x0E and 0x0F
#define BENCH_STEP_MS   3000  // byte 0 steps through 0x64, 0x32, 0x0B, 0x00
#define BENCH_LISTEN_MS 1000  // the bus must stay quiet this long before the bench master sends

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

// Frame 0x0D: ID sends "b 7F b 3F", MQB buttons want "b F9 FF 3F" (vwidtalk thread p8-p11).
#define LIGHT_ID      0x0D
#define LIGHT_LEN     4
#define LIGHT_BYTE1   0xF9
#define LIGHT_BYTE2   0xFF
#define LIGHT_BYTE3   0x3F
#define LIGHT_MAX     0x64
#define LIGHT_MIN     0x00   // raise to keep the buttons faintly lit when the car reports 0
#define LIGHT_DEFAULT 0x64   // used until the first valid 0x0D from the car is seen

#define DIAG_MASTER_REQ_ID 0x3C

#define RELEASE_US        20     // both sides recessive this long -> direction unlocked
// UART0 flags the PID mid stop bit; wait one bit so the wheel sees a full stop bit first.
#define INJECT_DELAY_US   (1000000 / LIN_BAUD)
#define BYPASS_IDLE_US    300    // bus must be recessive this long before opening the bypass
#define BUS_IDLE_SLEEP_MS 4000   // LIN 2.x bus-idle timeout
#define WATCHDOG_MS       100
