#include "bus.h"

#include <stdio.h>
#include <string.h>

#include "board.h"
#include "bridge.h"
#include "config.h"
#include "hardware/gpio.h"
#include "hardware/sync.h"
#include "hardware/uart.h"
#include "module.h"
#include "pico/stdlib.h"

#define MAX_FRAME (LIN_MAX_DATA + 2)  // PID + data + checksum
#define BIT_US (1000000 / LIN_BAUD)

typedef struct {
    uint8_t car[MAX_FRAME];  // as received on the car side
    uint8_t car_len;
    uint8_t wheel[LIN_MAX_DATA + 1];  // response sent to the wheel instead, if rewritten
    uint8_t wheel_len;
} log_entry_t;

#define LOG_SIZE 64
static log_entry_t log_buf[LOG_SIZE];
static volatile uint32_t log_head, log_tail, log_dropped;

enum { ST_IDLE, ST_SYNC, ST_PID, ST_DATA };
static int rx_state = ST_IDLE;
static log_entry_t cur;
static int rewrite_len;  // data bytes of the frame being rewritten, 0 = none

static const module_t *volatile owner[64];  // rewrite owner per frame ID
static volatile bool rewrite_on;
static volatile uint32_t last_activity_us, block_since_us, own_break_us;
static volatile bool sleep_req, foreign_master;

static void log_push(const log_entry_t *e) {
    uint32_t next = (log_head + 1) % LOG_SIZE;
    if (next == log_tail) {
        log_dropped++;
        return;
    }
    log_buf[log_head] = *e;
    log_head = next;
}

static void __not_in_flash_func(begin_rewrite)(const module_t *m, uint8_t pid) {
    uint32_t t0 = time_us_32();
    block_since_us = t0;
    g_block_c2w = true;  // before the car's first data bit can reach the wheel

    int n = m->rewrite(pid & 0x3F, cur.wheel);
    if (n <= 0 || n > LIN_MAX_DATA) {
        g_block_c2w = false;
        return;
    }
    cur.wheel[n] = lin_checksum(pid, cur.wheel, n);
    cur.wheel_len = n + 1;
    rewrite_len = n;

    while (time_us_32() - t0 < INJECT_DELAY_US) tight_loop_contents();
    for (int i = 0; i < n + 1; i++) uart_get_hw(INJ_UART)->dr = cur.wheel[i];
    g_inject = true;  // only after UART1 is busy, or core1 would clear it straight away
}

static void finish_frame(void) {
    if (cur.car_len > 0) {
        const lin_frame_t f = {cur.car[0], cur.car_len - 1, &cur.car[1]};
        for (unsigned i = 0; i < module_count; i++) {
            if (module_on[i] && modules[i]->observe) modules[i]->observe(&f);
        }
        log_push(&cur);
    }
    if (rewrite_len) g_block_c2w = false;  // car header without complete data
    rewrite_len = 0;
    memset(&cur, 0, sizeof cur);
}

static void on_car_byte(uint8_t b) {
    switch (rx_state) {
    case ST_SYNC:
        rx_state = (b == 0x55) ? ST_PID : ST_IDLE;
        break;
    case ST_PID: {
        cur.car[0] = b;
        cur.car_len = 1;
        rx_state = ST_DATA;
        const module_t *m = rewrite_on ? owner[b & 0x3F] : NULL;
        if (m && b == lin_pid(b)) begin_rewrite(m, b);
        break;
    }
    case ST_DATA:
        if (cur.car_len < MAX_FRAME) cur.car[cur.car_len++] = b;
        if (rewrite_len && cur.car_len == 1 + rewrite_len + 1) {
            g_block_c2w = false;  // car's checksum is in, the wheel side may follow the car again
            rewrite_len = 0;
        }
        if (cur.car[0] == lin_pid(DIAG_MASTER_REQ_ID) && cur.car_len == MAX_FRAME &&
            cur.car[1] == 0x00 && lin_checksum(cur.car[0], &cur.car[1], 8) == cur.car[9]) {
            sleep_req = true;
        }
        break;
    default:
        break;
    }
}

static void __not_in_flash_func(car_uart_irq)(void) {
    while (uart_is_readable(CAR_UART)) {
        uint32_t dr = uart_get_hw(CAR_UART)->dr;
        last_activity_us = time_us_32();
        if (dr & UART_UARTDR_BE_BITS) {
            // Our own carsim break lands here ~10 bits after it starts; any other is a real master.
            if (time_us_32() - own_break_us > 16 * BIT_US) foreign_master = true;
            finish_frame();
            rx_state = ST_SYNC;
            continue;
        }
        on_car_byte(dr & 0xFF);
    }
}

void bus_init(void) {
    uart_init(CAR_UART, LIN_BAUD);
    uart_set_format(CAR_UART, 8, 1, UART_PARITY_NONE);
    uart_set_fifo_enabled(CAR_UART, false);  // one IRQ per byte: the PID must be caught within half a bit
    gpio_set_function(g_board.car_rx, GPIO_FUNC_UART);
    gpio_pull_up(g_board.car_rx);
    irq_set_exclusive_handler(UART0_IRQ, car_uart_irq);
    irq_set_priority(UART0_IRQ, 0);
    irq_set_enabled(UART0_IRQ, true);
    uart_set_irq_enables(CAR_UART, true, false);

    uart_init(INJ_UART, LIN_BAUD);
    uart_set_format(INJ_UART, 8, 1, UART_PARITY_NONE);
    gpio_set_function(PIN_INJECT, GPIO_FUNC_UART);

    last_activity_us = time_us_32();
}

void bus_update_owners(void) {
    const module_t *next[64] = {0};
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (!module_on[i] || !m->rewrite) continue;
        for (unsigned k = 0; k < m->rewrite_count; k++) {
            uint8_t id = m->rewrite_ids[k] & 0x3F;
            if (!next[id]) next[id] = m;
        }
    }
    for (unsigned id = 0; id < 64; id++) owner[id] = next[id];
}

void bus_set_rewrite(bool on) { rewrite_on = on; }

bool bus_poll(void) {
    // The IRQ writes both timestamps. With it masked neither can be newer than `now`;
    // a newer one would make the unsigned difference wrap and fake a timeout.
    uint32_t irq_state = save_and_disable_interrupts();
    uint32_t now = time_us_32();
    if (g_block_c2w && now - block_since_us > 20000) g_block_c2w = false;
    bool idle = now - last_activity_us > BUS_IDLE_SLEEP_MS * 1000u;
    restore_interrupts(irq_state);
    return sleep_req || idle;
}

const char *bus_sleep_reason(void) { return sleep_req ? "go-to-sleep command" : "bus idle"; }

void bus_stop(void) {
    irq_set_enabled(UART0_IRQ, false);
    rewrite_on = false;
    finish_frame();  // log the last frame too, e.g. the go-to-sleep command
}

void bus_wait_quiet(void) {
    uint32_t t0 = time_us_32(), quiet_since = t0;
    while (time_us_32() - t0 < 50000) {
        if (g_block_c2w || !gpio_get(g_board.car_rx) || !gpio_get(g_board.whl_rx)) quiet_since = time_us_32();
        else if (time_us_32() - quiet_since > 2 * BIT_US) return;
    }
}

void bus_print_log(void) {
    for (int n = 0; n < 4 && log_tail != log_head; n++) {  // bounded so a slow host can't starve the watchdog
        const log_entry_t *e = &log_buf[log_tail];
        printf("C");
        for (int i = 0; i < e->car_len; i++) printf(" %02X", e->car[i]);
        if (e->wheel_len) {
            printf("   -> W");
            for (int i = 0; i < e->wheel_len; i++) printf(" %02X", e->wheel[i]);
        }
        printf("\n");
        log_tail = (log_tail + 1) % LOG_SIZE;
    }
    if (log_dropped) {
        printf("! dropped %lu frames\n", (unsigned long)log_dropped);
        log_dropped = 0;
    }
}

void bus_drop_log(void) { log_tail = log_head; }

bool bus_log_pending(void) { return log_tail != log_head; }

void bus_own_break(void) { own_break_us = time_us_32(); }

bool bus_foreign_master(void) { return foreign_master; }
