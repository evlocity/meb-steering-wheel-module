#pragma once

#include <stdint.h>

// Hardware type: which GPIOs the transceivers and the bypass relay are on. Rev A boards
// (hardware/) are type A, rev B boards (hardware-v2/) type B. A type B board ties PIN_HW_ID to
// GND; on type A that pin is open. board_detect() reads it once at start-up.
typedef struct {
    char type;        // 'A' or 'B'
    uint8_t car_rx;   // <- U2 RXD, also UART0 RX
    uint8_t car_slp;  // -> U2 SLP_N
    uint8_t car_tx;   // -> U2 TXD (car side, slave transceiver)
    uint8_t bypass;   // -> K1 LED; high = bypass open = adapter inserted
    uint8_t whl_rx;   // <- U3 RXD
    uint8_t whl_slp;  // -> U3 SLP_N
    uint8_t whl_tx;   // -> U3 TXD (wheel side, master transceiver)
} board_t;

extern board_t g_board;  // a copy in RAM: core1's loops read it and must not wait for flash

void board_detect(void);  // before any other pin is set up
