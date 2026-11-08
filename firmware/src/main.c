#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "bridge.h"
#include "config.h"
#include "hardware/flash.h"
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
#define BIT_US (1000000 / LIN_BAUD)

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

enum { MODE_BRIDGE, MODE_SNIFF, MODE_BENCH1, MODE_BENCH2, MODE_COUNT };
static const char *const mode_names[MODE_COUNT] = {"bridge", "sniff", "bench1", "bench2"};
static uint8_t g_mode;

enum { BENCH_LISTEN, BENCH_SEND, BENCH_STOPPED };
static const char *const bench_state_names[] = {"listening", "sending",
                                                "stopped, another master is on the bus"};
static int bench_state;
static int bench_light = -1;  // fixed 0x0D byte 0, or -1 to step through the levels
static uint32_t bench_t0;
static volatile uint32_t g_bench_break_t0;
static volatile bool g_foreign_master;

static bool bench_mode(void) { return g_mode == MODE_BENCH1 || g_mode == MODE_BENCH2; }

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
            // The bench master's own break lands here ~10 bits after it starts; any other is a real master.
            if (time_us_32() - g_bench_break_t0 > 16 * BIT_US) g_foreign_master = true;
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

// Mode record in the last flash sector. A UF2 update doesn't touch it; blank means bridge.
#define MODE_OFFSET (PICO_FLASH_SIZE_BYTES - FLASH_SECTOR_SIZE)
#define MODE_MAGIC  0x45444F4Du  // "MODE"

typedef struct {
    uint32_t magic, mode, check;  // check = ~mode
} mode_rec_t;

static uint8_t load_mode(void) {
    const mode_rec_t *r = (const mode_rec_t *)(XIP_BASE + MODE_OFFSET);
    if (r->magic == MODE_MAGIC && r->mode < MODE_COUNT && r->check == ~r->mode) return (uint8_t)r->mode;
    return MODE_BRIDGE;
}

static void save_mode_and_reboot(uint8_t mode) {
    static uint8_t page[FLASH_PAGE_SIZE];
    const mode_rec_t rec = {MODE_MAGIC, mode, ~(uint32_t)mode};
    memset(page, 0xFF, sizeof page);
    memcpy(page, &rec, sizeof rec);

    printf("mode: %s saved, restarting\n", mode_names[mode]);
    irq_set_enabled(UART0_IRQ, false);
    multicore_reset_core1();
    gpio_put(PIN_CAR_TX, 1);
    gpio_put(PIN_WHL_TX, 1);
    gpio_put(PIN_BYPASS, 0);  // as after any reset: the buttons keep working
    sleep_ms(20);             // let USB send the line
    watchdog_disable();       // a sector erase can take longer than WATCHDOG_MS
    uint32_t irq_state = save_and_disable_interrupts();
    flash_range_erase(MODE_OFFSET, FLASH_SECTOR_SIZE);
    flash_range_program(MODE_OFFSET, page, FLASH_PAGE_SIZE);
    restore_interrupts(irq_state);
    watchdog_reboot(0, 0, 0);
    for (;;) tight_loop_contents();
}

static void print_status(void) {
    printf("mode: %s", mode_names[g_mode]);
    if (bench_mode()) {
        printf(" (%s, light ", bench_state_names[bench_state]);
        if (bench_light < 0) printf("auto)");
        else printf("%d)", bench_light);
    }
    printf("\ncommands: status, mode bridge|sniff|bench1|bench2, light 0-100|auto (bench only)\n");
}

static void run_command(const char *cmd) {
    if (strncmp(cmd, "light ", 6) == 0 && bench_mode()) {
        const char *arg = cmd + 6;
        char *end;
        long v = strtol(arg, &end, 10);
        if (strcmp(arg, "auto") == 0) {
            bench_light = -1;
            printf("bench: light auto\n");
            return;
        }
        if (end != arg && *end == '\0' && v >= 0 && v <= LIGHT_MAX) {
            bench_light = (int)v;
            printf("bench: light %d\n", bench_light);
            return;
        }
    }
    if (strncmp(cmd, "mode ", 5) == 0) {
        for (uint8_t m = 0; m < MODE_COUNT; m++) {
            if (strcmp(cmd + 5, mode_names[m]) != 0) continue;
            if (m == g_mode) printf("mode: already %s\n", mode_names[m]);
            else save_mode_and_reboot(m);
            return;
        }
    }
    print_status();
}

// Log output, a status line when a terminal opens, and line-based commands.
static void poll_usb(void) {
    static bool connected;
    static char line[24];
    static unsigned len;

    if (!stdio_usb_connected()) {
        connected = false;
        log_tail = log_head;
        return;
    }
    if (!connected) {
        connected = true;
        print_status();
    }
    print_log();
    for (int c; (c = getchar_timeout_us(0)) != PICO_ERROR_TIMEOUT;) {
        if (c == '\r' || c == '\n') {
            line[len] = '\0';
            if (len) run_command(line);
            len = 0;
        } else if (len < sizeof line - 1) {
            line[len++] = (char)c;
        }
    }
}

static void bench_send(uint8_t id, const uint8_t *data, int len) {
    uint8_t pid = lin_pid(id);
    g_bench_break_t0 = time_us_32();
    g_bench_break = true;
    busy_wait_us_32(13 * BIT_US);
    g_bench_break = false;
    busy_wait_us_32(BIT_US);  // break delimiter
    uart_putc_raw(INJ_UART, 0x55);
    uart_putc_raw(INJ_UART, pid);
    for (int i = 0; i < len; i++) uart_putc_raw(INJ_UART, data[i]);
    if (len) uart_putc_raw(INJ_UART, lin_checksum(pid, data, len));
}

static void bench_tick(void) {
    static const uint8_t ids[] = {LIGHT_ID, 0x0E, 0x0F};
    static const uint8_t levels[] = {0x64, 0x32, 0x0B, 0x00};
    static uint32_t next_slot, next_step;
    static unsigned slot, level = count_of(levels) - 1;

    if (bench_state == BENCH_STOPPED) return;
    if (g_foreign_master) {
        bench_state = BENCH_STOPPED;
        printf("bench: %s\n", bench_state_names[bench_state]);
        return;
    }
    uint32_t now = time_us_32();
    if (bench_state == BENCH_LISTEN) {
        if (now - bench_t0 < BENCH_LISTEN_MS * 1000u) return;
        bench_state = BENCH_SEND;
        next_slot = next_step = now;
        printf("bench: bus quiet, sending\n");
    }
    if (bench_light < 0 && (int32_t)(now - next_step) >= 0) {
        next_step = now + BENCH_STEP_MS * 1000u;
        level = (level + 1) % count_of(levels);
        printf("bench: 0x0D byte 0 = %02X\n", levels[level]);
    }
    if ((int32_t)(now - next_slot) < 0) return;
    next_slot = now + BENCH_SLOT_MS * 1000u;

    uint8_t id = ids[slot];
    slot = (slot + 1) % count_of(ids);
    if (id != LIGHT_ID) {
        bench_send(id, NULL, 0);  // header only, the buttons answer
        return;
    }
    uint8_t b = bench_light < 0 ? levels[level] : (uint8_t)bench_light;
    const uint8_t mqb[LIGHT_LEN] = {b, LIGHT_BYTE1, LIGHT_BYTE2, LIGHT_BYTE3};
    const uint8_t id3[LIGHT_LEN] = {b, 0x7F, b, 0x3F};  // as the ID sends it
    bench_send(id, g_mode == MODE_BENCH1 ? mqb : id3, LIGHT_LEN);
}

static void go_to_sleep(void) {
    irq_set_enabled(UART0_IRQ, false);
    finish_frame();  // log the last frame too, e.g. the go-to-sleep command
    g_bridge_running = false;
    multicore_reset_core1();
    gpio_put(PIN_CAR_TX, 1);
    gpio_put(PIN_WHL_TX, 1);
    gpio_put(PIN_BYPASS, 0);
    sleep_ms(10);
    while (log_tail != log_head && stdio_usb_connected()) {
        print_log();
        watchdog_update();
    }
    printf("sleep: %s\n", g_sleep_req ? "go-to-sleep command" : "bus idle");
    gpio_put(PIN_CAR_SLP, 0);
    gpio_put(PIN_WHL_SLP, 0);

    // INH now floats and the LDO drops our supply. Only reached when powered over USB,
    // so keep taking commands: that's how the mode is changed without 12 V.
    sleep_ms(50);
    while (gpio_get(PIN_CAR_RX) && gpio_get(PIN_WHL_RX)) {
        poll_usb();
        watchdog_update();
    }
    watchdog_reboot(0, 0, 0);
    for (;;) tight_loop_contents();
}

int main(void) {
    g_mode = load_mode();
    init_pins();
    stdio_init_all();
    watchdog_enable(WATCHDOG_MS, true);
    g_last_activity_us = time_us_32();

    if (g_mode == MODE_BRIDGE) {
        start_bridge();
    } else if (bench_mode()) {
        bench_t0 = time_us_32();
        multicore_launch_core1(bench_core1_entry);
    }

    uint32_t last_heartbeat = g_bridge_heartbeat;
    for (;;) {
        // The UART IRQ writes both timestamps. With it masked neither can be newer than `now`;
        // a newer one would make the unsigned difference wrap and fake a timeout.
        uint32_t irq_state = save_and_disable_interrupts();
        uint32_t now = time_us_32();
        if (g_block_c2w && now - g_block_since_us > 20000) g_block_c2w = false;
        bool bus_idle = now - g_last_activity_us > BUS_IDLE_SLEEP_MS * 1000u;
        restore_interrupts(irq_state);

        if (g_sleep_req || bus_idle) go_to_sleep();
        if (bench_mode()) bench_tick();
        poll_usb();

        if (!(g_bridge_running || bench_mode()) || g_bridge_heartbeat != last_heartbeat) {
            last_heartbeat = g_bridge_heartbeat;
            watchdog_update();
        }
    }
}
