#include "board.h"

#include "config.h"
#include "hardware/gpio.h"
#include "pico/stdlib.h"

// The two pin sets share only car_rx, an input on both. Firmware that takes one board for the
// other therefore drives nothing but unconnected pins: the transceivers stay asleep and the
// bypass closed.
static const board_t boards[] = {
    // Type A: in TJA1021 pin order, so the lines route around the module on one layer.
    {.type = 'A', .car_rx = 1, .car_slp = 2, .car_tx = 3, .bypass = 4, .whl_rx = 5, .whl_slp = 6, .whl_tx = 7},
    // Type B: in the order the lines come out from under the module (GP1, GP0, then the other
    // pin row), so they run straight into the transceivers.
    {.type = 'B', .car_rx = 1, .car_slp = 0, .car_tx = 29, .bypass = 28, .whl_rx = 27, .whl_slp = 26, .whl_tx = 15},
};

board_t g_board;

void board_detect(void) {
    gpio_init(PIN_HW_ID);
    gpio_pull_up(PIN_HW_ID);
    busy_wait_us_32(100);  // an open pin needs a moment to rise
    bool type_b = !gpio_get(PIN_HW_ID);
    if (type_b) gpio_pull_down(PIN_HW_ID);  // tied to GND: no current through the pull-up
    g_board = boards[type_b];
}
