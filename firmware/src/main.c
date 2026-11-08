#include <stdio.h>
#include <string.h>

#include "bridge.h"
#include "config.h"
#include "hardware/gpio.h"
#include "hardware/uart.h"
#include "hardware/watchdog.h"
#include "lin.h"
#include "pico/multicore.h"
#include "pico/stdio_usb.h"
#include "pico/stdlib.h"
#include "hardware/sync.h"

#define CAR_UART uart0
#define INJ_UART uart1
#define MAX_FRAME 10  // PID + 8 data + checksum

typedef struct {
    uint8_t car[MAX_FRAME];
    uint8_t car_len;
    uint8_t inj[LIGHT_LEN + 1];
    bool injected;
} log_entry_t;

#define LOG_SIZE 64
static log_entry_t log_buf[LOG_SIZE];
static volatile uint32_t log_head, log_tail, log_dropped;

enum { ST_IDLE, ST_SYNC, ST_PID, ST_DATA };
static int rx_state = ST_IDLE;
static log_entry_t cur;
static bool cur_is_light;

static volatile uint8_t g_brightness = LIGHT_DEFAULT;
static volatile uint32_t g_last_activity_us;
static volatile uint32_t g_block_since_us;
static volatile bool g_sleep_req;
static bool g_bridge_running;

static void log_push(const log_entry_t *e) {
    uint32_t next = (log_head + 1) % LOG_SIZE;
    if (next == log_tail) {
        log_dropped++;
        return;
    }
    log_buf[log_head] = *e;
    log_head = next;
}

static void begin_light_injection(uint8_t pid) {
    uint8_t *d = cur.inj;
    d[0] = g_brightness;
    d[1] = LIGHT_BYTE1;
    d[2] = LIGHT_BYTE2;
    d[3] = LIGHT_BYTE3;
    d[4] = lin_checksum(pid, d, LIGHT_LEN);
    cur.injected = true;

    g_block_since_us = time_us_32();
    g_block_c2w = true;
    busy_wait_us_32(INJECT_DELAY_US);
    for (int i = 0; i < LIGHT_LEN + 1; i++) uart_get_hw(INJ_UART)->dr = d[i];
    g_inject = true;  // only after UART1 is busy, or core1 would clear it straight away
}

static void on_car_light_frame_complete(void) {
    uint8_t pid = cur.car[0];
    const uint8_t *data = &cur.car[1];
    if (lin_checksum(pid, data, LIGHT_LEN) == cur.car[1 + LIGHT_LEN]) {
        uint8_t b = data[0];
        if (b > LIGHT_MAX) b = LIGHT_MAX;
        if (b < LIGHT_MIN) b = LIGHT_MIN;
        g_brightness = b;
    }
    g_block_c2w = false;
}

static void finish_frame(void) {
    if (cur.car_len > 0) log_push(&cur);
    if (cur_is_light) g_block_c2w = false;  // car header without complete data
    cur_is_light = false;
    memset(&cur, 0, sizeof cur);
}

static void on_car_byte(uint8_t b) {
    switch (rx_state) {
    case ST_SYNC:
        rx_state = (b == 0x55) ? ST_PID : ST_IDLE;
        break;
    case ST_PID:
        cur.car[0] = b;
        cur.car_len = 1;
        rx_state = ST_DATA;
        if (g_bridge_running && b == lin_pid(LIGHT_ID)) {
            cur_is_light = true;
            begin_light_injection(b);
        }
        break;
    case ST_DATA:
        if (cur.car_len < MAX_FRAME) cur.car[cur.car_len++] = b;
        if (cur_is_light && cur.car_len == 1 + LIGHT_LEN + 1) {
            on_car_light_frame_complete();
            cur_is_light = false;
        }
        if (cur.car[0] == lin_pid(DIAG_MASTER_REQ_ID) && cur.car_len == MAX_FRAME &&
            cur.car[1] == 0x00 && lin_checksum(cur.car[0], &cur.car[1], 8) == cur.car[9]) {
            g_sleep_req = true;
        }
        break;
    default:
        break;
    }
}

static void __not_in_flash_func(car_uart_irq)(void) {
    while (uart_is_readable(CAR_UART)) {
        uint32_t dr = uart_get_hw(CAR_UART)->dr;
        g_last_activity_us = time_us_32();
        if (dr & UART_UARTDR_BE_BITS) {
            finish_frame();
            rx_state = ST_SYNC;
            continue;
        }
        on_car_byte(dr & 0xFF);
    }
}

// Bounded per call so a slow USB host can't starve the watchdog.
static void print_log(void) {
    for (int n = 0; n < 4 && log_tail != log_head; n++) {
        const log_entry_t *e = &log_buf[log_tail];
        printf("C");
        for (int i = 0; i < e->car_len; i++) printf(" %02X", e->car[i]);
        if (e->injected) {
            printf("   -> W");
            for (int i = 0; i < LIGHT_LEN + 1; i++) printf(" %02X", e->inj[i]);
        }
        printf("\n");
        log_tail = (log_tail + 1) % LOG_SIZE;
    }
    if (log_dropped) {
        printf("! dropped %lu frames\n", (unsigned long)log_dropped);
        log_dropped = 0;
    }
}

static void init_pins(void) {
    const uint outs[] = {PIN_CAR_TX, PIN_WHL_TX, PIN_CAR_SLP, PIN_WHL_SLP, PIN_BYPASS};
    for (unsigned i = 0; i < count_of(outs); i++) {
        gpio_init(outs[i]);
        gpio_put(outs[i], outs[i] != PIN_BYPASS);  // TXD recessive, transceivers awake, bypass closed
        gpio_set_dir(outs[i], GPIO_OUT);
    }
    gpio_set_drive_strength(PIN_BYPASS, GPIO_DRIVE_STRENGTH_12MA);  // ~6 mA into K1's LED via R5
    gpio_init(PIN_WHL_RX);
    gpio_set_dir(PIN_WHL_RX, GPIO_IN);
    gpio_pull_up(PIN_WHL_RX);

    uart_init(CAR_UART, LIN_BAUD);
    uart_set_format(CAR_UART, 8, 1, UART_PARITY_NONE);
    uart_set_fifo_enabled(CAR_UART, false);  // one IRQ per byte: 0x0D must be caught within half a bit
    gpio_set_function(PIN_CAR_RX, GPIO_FUNC_UART);
    gpio_pull_up(PIN_CAR_RX);
    irq_set_exclusive_handler(UART0_IRQ, car_uart_irq);
    irq_set_priority(UART0_IRQ, 0);
    irq_set_enabled(UART0_IRQ, true);
    uart_set_irq_enables(CAR_UART, true, false);

    uart_init(INJ_UART, LIN_BAUD);
    uart_set_format(INJ_UART, 8, 1, UART_PARITY_NONE);
    gpio_set_function(PIN_INJECT, GPIO_FUNC_UART);
}

static bool bus_idle_for(uint32_t us) {
    uint32_t t0 = time_us_32();
    while (time_us_32() - t0 < us) {
        if (!gpio_get(PIN_CAR_RX) || !gpio_get(PIN_WHL_RX)) return false;
    }
    return true;
}

static void start_bridge(void) {
    while (!bus_idle_for(BYPASS_IDLE_US)) watchdog_update();
    gpio_put(PIN_BYPASS, 1);
    for (int i = 0; i < 10; i++) {  // PhotoMOS needs a few ms to open
        sleep_ms(1);
        watchdog_update();
    }
    multicore_launch_core1(bridge_core1_entry);
    g_bridge_running = true;
}

static void go_to_sleep(void) {
    g_bridge_running = false;
    multicore_reset_core1();
    gpio_put(PIN_CAR_TX, 1);
    gpio_put(PIN_WHL_TX, 1);
    gpio_put(PIN_BYPASS, 0);
    sleep_ms(10);
    print_log();
    gpio_put(PIN_CAR_SLP, 0);
    gpio_put(PIN_WHL_SLP, 0);

    // INH now floats and the LDO drops our supply. Only reached when powered over USB.
    sleep_ms(50);
    while (gpio_get(PIN_CAR_RX) && gpio_get(PIN_WHL_RX)) watchdog_update();
    watchdog_reboot(0, 0, 0);
    for (;;) tight_loop_contents();
}

int main(void) {
    init_pins();
    stdio_init_all();
    watchdog_enable(WATCHDOG_MS, true);
    g_last_activity_us = time_us_32();

#if !SNIFF_ONLY
    start_bridge();
#endif

    uint32_t last_heartbeat = g_bridge_heartbeat;
    for (;;) {
        uint32_t now = time_us_32();

        uint32_t irq_state = save_and_disable_interrupts();
        if (g_block_c2w && now - g_block_since_us > 20000) g_block_c2w = false;
        restore_interrupts(irq_state);

        if (g_sleep_req || now - g_last_activity_us > BUS_IDLE_SLEEP_MS * 1000u) go_to_sleep();

        if (stdio_usb_connected()) print_log();
        else log_tail = log_head;

        if (!g_bridge_running || g_bridge_heartbeat != last_heartbeat) {
            last_heartbeat = g_bridge_heartbeat;
            watchdog_update();
        }
    }
}
