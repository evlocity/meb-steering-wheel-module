#include "led.h"

#include "config.h"
#include "hardware/clocks.h"
#include "hardware/pio.h"
#include "pico/stdlib.h"

// WS2812 driver on PIO, so no CPU timing is involved: a bit-banged one would have to mask
// interrupts for 30 us, longer than the car-side UART may wait. The program is the Pico SDK
// ws2812 example (side-set 1, T1 = 2, T2 = 5, T3 = 3: 10 PIO cycles per bit at 800 kHz),
// encoded here because there is no pioasm on the build machine.
#define SIDE(v) pio_encode_sideset(1, v)
static uint16_t ws2812_code[4];  // filled in led_init()
static const pio_program_t ws2812_program = {.instructions = ws2812_code, .length = 4, .origin = -1};

#define LED_PIO pio0
static uint sm;

static uint32_t color;  // 0xRRGGBB
static unsigned edges;  // on/off changes left
static unsigned on_ms, off_ms;
static uint32_t next_us;
static bool lit;
static uint32_t sent_us;

static void show(uint32_t rgb) {
    uint32_t r = (rgb >> 16) & 0xFF, g = (rgb >> 8) & 0xFF, b = rgb & 0xFF;
#if LED_SWAP_RG
    uint32_t t = r;
    r = g;
    g = t;
#endif
    // The LED latches a colour only once the line has been low for 280 us; a frame sent sooner
    // runs on into the previous one and is passed to a (missing) next LED. 30 us frame + gap.
    while (time_us_32() - sent_us < 30 + LED_LATCH_US) tight_loop_contents();
    pio_sm_put(LED_PIO, sm, (g << 24) | (r << 16) | (b << 8));  // GRB, top 24 bits shift out first
    sent_us = time_us_32();
}

void led_init(void) {
    ws2812_code[0] = pio_encode_out(pio_x, 1) | SIDE(0) | pio_encode_delay(2);  // bitloop
    ws2812_code[1] = pio_encode_jmp_not_x(3) | SIDE(1) | pio_encode_delay(1);
    ws2812_code[2] = pio_encode_jmp(0) | SIDE(1) | pio_encode_delay(4);         // one: long high
    ws2812_code[3] = pio_encode_nop() | SIDE(0) | pio_encode_delay(4);          // zero: low
    uint offset = pio_add_program(LED_PIO, &ws2812_program);
    sm = pio_claim_unused_sm(LED_PIO, true);
    pio_sm_config c = pio_get_default_sm_config();
    sm_config_set_wrap(&c, offset, offset + count_of(ws2812_code) - 1);
    sm_config_set_sideset(&c, 1, false, false);
    sm_config_set_sideset_pins(&c, PIN_LED);
    sm_config_set_out_shift(&c, false, true, 24);
    sm_config_set_fifo_join(&c, PIO_FIFO_JOIN_TX);
    sm_config_set_clkdiv(&c, clock_get_hz(clk_sys) / (800000.0f * 10));
    pio_gpio_init(LED_PIO, PIN_LED);
    pio_sm_set_consecutive_pindirs(LED_PIO, sm, PIN_LED, 1, true);
    pio_sm_init(LED_PIO, sm, offset, &c);
    pio_sm_set_enabled(LED_PIO, sm, true);
    sent_us = time_us_32();
    show(0);  // a WS2812 keeps its last colour through a reset
}

static void flash(uint32_t rgb, unsigned count, unsigned on, unsigned off) {
    color = rgb;
    edges = 2 * count;
    on_ms = on;
    off_ms = off;
    lit = false;
    next_us = time_us_32();
    led_poll();
}

void led_boot(void) { flash(LED_LEVEL, 1, 300, 0); }

void led_connected(void) { flash((uint32_t)LED_LEVEL << 8, 1, 300, 0); }

void led_disconnected(void) { flash(((uint32_t)LED_LEVEL << 16) | ((uint32_t)LED_LEVEL << 8), 1, 300, 0); }

void led_saved(bool ok) {
    if (ok) flash((uint32_t)LED_LEVEL << 8, 2, 120, 120);
    else flash((uint32_t)LED_LEVEL << 16, 5, 80, 80);
}

void led_poll(void) {
    if (!edges || (int32_t)(time_us_32() - next_us) < 0) return;
    lit = !lit;
    show(lit ? color : 0);
    next_us = time_us_32() + (lit ? on_ms : off_ms) * 1000u;
    edges--;
}
