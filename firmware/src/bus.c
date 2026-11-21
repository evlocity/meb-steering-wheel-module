#include "bus.h"

#include <stdio.h>
#include <string.h>

#include "board.h"
#include "bridge.h"
#include "config.h"
#include "hardware/clocks.h"
#include "hardware/gpio.h"
#include "hardware/pio.h"
#include "hardware/sync.h"
#include "hardware/structs/sio.h"
#include "hardware/uart.h"
#include "hardware/watchdog.h"
#include "module.h"
#include "pico/stdlib.h"

#define MAX_FRAME (LIN_MAX_DATA + 2)  // PID + data + checksum
#define BIT_US (1000000 / LIN_BAUD)

typedef struct {
    uint8_t car[MAX_FRAME];  // as received on the car side
    uint8_t car_len;
    // Rewritten frame: the response sent to the wheel instead. Relayed frame: the wheel's
    // response the car's was made from, if the module changed it.
    uint8_t wheel[LIN_MAX_DATA + 1];
    uint8_t wheel_len;
    bool relayed;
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

// ---- Relayed frames --------------------------------------------------------------------------
// The wheel answers these itself, so its response can't be replaced the way a rewrite replaces
// the car's (and in 0x0F the first byte is a CRC over the bytes after it). Instead the wheel's
// response is kept off the car side and held, and the adapter answers the car's next header
// for that ID with it, after the module has changed it: one poll late, each response once.

typedef struct {
    uint8_t bytes[LIN_MAX_DATA + 1];  // the wheel's latest valid response, checksum last
    uint8_t len;                      // data bytes; 0 = nothing to send (none yet, or sent)
    uint32_t at_us;
} response_t;

static const module_t *volatile relayer[64];  // relay owner per frame ID
static response_t held[64];
static uint8_t relay_pid;  // the frame being relayed right now, 0 = none

// The wheel side has its own receiver for them: a PIO UART on the wheel-side RXD (UART1's pins
// don't reach it on a type B board). It decodes frames like the car side does and only runs
// while a module relays a frame.
#define WHL_PIO pio1
#define WHL_IRQ PIO1_IRQ_0
static uint whl_sm, whl_offset;
static uint32_t whl_break;  // PIO flag the program raises instead of pushing a byte: a break
static int wrx_state = ST_IDLE;
static uint8_t wrx_pid, wrx_len, wrx[LIN_MAX_DATA + 1];

// ---- Trace (debug): pin levels and UART0 reads around one 0x0D rewrite ----------------------
#define TRACE_PINS 1536
#define TRACE_UART 256
#define TRACE_PRE_US 1500
#define TRACE_POST_US 30000
typedef struct {
    uint32_t t;
    uint32_t v;  // pins: sio gpio_in masked; uart: the DR value with its error bits
} trace_entry_t;
static trace_entry_t trace_pins[TRACE_PINS], trace_uart[TRACE_UART];
static volatile uint32_t trace_uart_n;
static volatile bool trace_on;
static volatile uint32_t trace_trigger;  // time_us_32() | 1 of the 0x0D rewrite, 0 = not yet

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
    g_bridge.block_c2w = true;  // before the car's first data bit can reach the wheel

    int n = m->rewrite(pid & 0x3F, cur.wheel);
    if (n <= 0 || n > LIN_MAX_DATA) {
        g_bridge.block_c2w = false;
        return;
    }
    cur.wheel[n] = lin_checksum(pid, cur.wheel, n);
    cur.wheel_len = n + 1;
    rewrite_len = n;

    while (time_us_32() - t0 < INJECT_DELAY_US) tight_loop_contents();
    for (int i = 0; i < n + 1; i++) uart_get_hw(INJ_UART)->dr = cur.wheel[i];
    g_bridge.inject = true;  // only after UART1 is busy, or core1 would clear it straight away
    if (trace_on && !trace_trigger) trace_trigger = t0 | 1;
}

// The car gets no answer when the wheel gave none to the previous header for this ID.
static void __not_in_flash_func(begin_relay)(const module_t *m, uint8_t pid) {
    uint32_t t0 = time_us_32();
    g_relay_since = t0;
    g_bridge.relay = true;  // before the wheel's first bit can reach the car
    relay_pid = pid;

    response_t *r = &held[pid & 0x3F];
    int n = r->len;
    r->len = 0;  // each response goes to the car once
    if (!n || t0 - r->at_us > RELAY_FRESH_US) return;

    uint8_t out[LIN_MAX_DATA + 1];
    for (int i = 0; i < n; i++) out[i] = r->bytes[i];
    m->relay(pid & 0x3F, out, n);
    out[n] = lin_checksum(pid, out, n);
    for (int i = 0; i < n; i++) {
        if (out[i] == r->bytes[i]) continue;
        for (int k = 0; k <= n; k++) cur.wheel[k] = r->bytes[k];  // changed: log the wheel's own too
        cur.wheel_len = n + 1;
        cur.relayed = true;
        break;
    }

    while (time_us_32() - t0 < ANSWER_DELAY_US) tight_loop_contents();
    for (int i = 0; i <= n; i++) uart_get_hw(INJ_UART)->dr = out[i];
    g_bridge.answer = true;  // only after UART1 is busy, or core1 would clear it straight away
}

// Car sim: the board is the car, so it takes a relayed frame the way the car would get it. There
// is no car side to answer, so this only shows in the log (and to the modules), without the lag.
static void carsim_relay(void) {
    uint8_t pid = cur.car[0], *data = &cur.car[1];
    int n = cur.car_len - 2;
    const module_t *m = relayer[pid & 0x3F];
    if (!m || n < 1 || pid != lin_pid(pid) || lin_checksum(pid, data, n) != data[n]) return;
    memcpy(cur.wheel, data, n + 1);
    m->relay(pid & 0x3F, data, n);
    if (memcmp(cur.wheel, data, n) == 0) return;
    data[n] = lin_checksum(pid, data, n);
    cur.wheel_len = n + 1;
    cur.relayed = true;
}

static void wheel_response(void);

static void finish_frame(void) {
    if (g_mode == MODE_CARSIM) carsim_relay();
    if (cur.car_len > 0) {
        const lin_frame_t f = {cur.car[0], cur.car_len - 1, &cur.car[1]};
        for (unsigned i = 0; i < module_count; i++) {
            if (module_on[i] && modules[i]->observe) modules[i]->observe(&f);
        }
        log_push(&cur);
    }
    if (rewrite_len) g_bridge.block_c2w = false;  // car header without complete data
    if (relay_pid) {
        if (wrx_state == ST_DATA) wheel_response();  // a response of under 8 bytes ends here
        relay_pid = 0;
    }
    g_bridge.relay = false;  // the next header has to reach the wheel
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
        if (!rewrite_on || b != lin_pid(b)) break;
        const module_t *m = owner[b & 0x3F];
        if (m) begin_rewrite(m, b);
        else if ((m = relayer[b & 0x3F])) begin_relay(m, b);
        break;
    }
    case ST_DATA:
        if (cur.car_len < MAX_FRAME) cur.car[cur.car_len++] = b;
        if (rewrite_len && cur.car_len == 1 + rewrite_len + 1) {
            g_bridge.block_c2w = false;  // car's checksum is in, the wheel side may follow the car again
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
        if (trace_on) {
            trace_entry_t *te = &trace_uart[trace_uart_n % TRACE_UART];
            te->t = last_activity_us;
            te->v = dr;
            trace_uart_n++;
        }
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

// The wheel's response to the header that is on the bus now: held if it is valid, and only for
// the frame the car side is relaying, so the car can't get a response twice (live, then held).
static void __not_in_flash_func(wheel_response)(void) {
    int n = wrx_len - 1;
    if (n >= 1 && wrx_pid == relay_pid && lin_checksum(wrx_pid, wrx, n) == wrx[n]) {
        response_t *r = &held[wrx_pid & 0x3F];
        for (int i = 0; i <= n; i++) r->bytes[i] = wrx[i];
        r->at_us = time_us_32();
        r->len = n;
    }
    wrx_len = 0;
}

// Same priority as the car side's interrupt, so neither interrupts the other.
static void __not_in_flash_func(wheel_rx_irq)(void) {
    if (pio_sm_is_rx_fifo_full(WHL_PIO, whl_sm)) {
        // Bytes were lost while interrupts were off (a flash write): start over at the next break.
        pio_sm_clear_fifos(WHL_PIO, whl_sm);
        WHL_PIO->irq = whl_break;
        wrx_state = ST_IDLE;
        return;
    }
    while (!pio_sm_is_rx_fifo_empty(WHL_PIO, whl_sm)) {
        if (WHL_PIO->irq & whl_break) {  // a break came before this byte: a new frame
            WHL_PIO->irq = whl_break;
            wrx_state = ST_SYNC;
        }
        uint8_t b = WHL_PIO->rxf[whl_sm] >> 24;
        switch (wrx_state) {
        case ST_SYNC:
            wrx_state = (b == 0x55) ? ST_PID : ST_IDLE;
            break;
        case ST_PID:
            wrx_pid = b;
            wrx_len = 0;
            wrx_state = (relayer[b & 0x3F] && b == lin_pid(b)) ? ST_DATA : ST_IDLE;
            break;
        case ST_DATA:
            wrx[wrx_len++] = b;
            if (wrx_len == LIN_MAX_DATA + 1) {  // a response can't get longer
                wheel_response();
                wrx_state = ST_IDLE;
                if (wrx_pid == relay_pid) g_bridge.relay = false;  // nothing left to keep from the car
            }
            break;
        default:
            break;
        }
    }
}

static void wheel_rx_init(void) {
    // The Pico SDK's uart_rx PIO example at 8 cycles per bit, encoded here because the build
    // machine has no pioasm. A byte without a stop bit (a break) raises PIO flag 4 + sm.
    static uint16_t code[9];
    code[0] = pio_encode_wait_pin(false, 0);                    // start:     wait 0 pin 0
    code[1] = pio_encode_set(pio_x, 7) | pio_encode_delay(10);  //            set x, 7 [10]
    code[2] = pio_encode_in(pio_pins, 1);                       // bitloop:   in pins, 1
    code[3] = pio_encode_jmp_x_dec(2) | pio_encode_delay(6);    //            jmp x-- bitloop [6]
    code[4] = pio_encode_jmp_pin(8);                            //            jmp pin good_stop
    code[5] = pio_encode_irq_set(true, 4);                      //            irq 4 rel
    code[6] = pio_encode_wait_pin(true, 0);                     //            wait 1 pin 0
    code[7] = pio_encode_jmp(0);                                //            jmp start
    code[8] = pio_encode_push(false, false);                    // good_stop: push noblock
    static const pio_program_t program = {.instructions = code, .length = count_of(code), .origin = -1};

    whl_offset = pio_add_program(WHL_PIO, &program);
    whl_sm = pio_claim_unused_sm(WHL_PIO, true);
    whl_break = 1u << (4 + whl_sm);
    pio_sm_config c = pio_get_default_sm_config();
    sm_config_set_wrap(&c, whl_offset, whl_offset + count_of(code) - 1);
    sm_config_set_in_pins(&c, g_board.whl_rx);  // read only: the pin stays a plain input for core1
    sm_config_set_jmp_pin(&c, g_board.whl_rx);
    sm_config_set_in_shift(&c, true, false, 32);  // LSB first: the byte ends up in bits 31-24
    sm_config_set_fifo_join(&c, PIO_FIFO_JOIN_RX);
    sm_config_set_clkdiv(&c, (float)clock_get_hz(clk_sys) / (8 * LIN_BAUD));
    pio_sm_init(WHL_PIO, whl_sm, whl_offset, &c);

    pio_set_irq0_source_enabled(WHL_PIO, pio_get_rx_fifo_not_empty_interrupt_source(whl_sm), true);
    irq_set_exclusive_handler(WHL_IRQ, wheel_rx_irq);
    irq_set_priority(WHL_IRQ, 0);
}

// On while the bridge runs and a module relays a frame; it starts in step with the next break.
static void wheel_rx_update(void) {
    static bool running;
    bool on = false;
    for (unsigned id = 0; rewrite_on && id < 64; id++) on |= relayer[id] != NULL;
    if (on == running) return;
    running = on;
    irq_set_enabled(WHL_IRQ, false);
    pio_sm_set_enabled(WHL_PIO, whl_sm, false);
    if (!on) return;
    wrx_state = ST_IDLE;
    pio_sm_clear_fifos(WHL_PIO, whl_sm);
    pio_sm_restart(WHL_PIO, whl_sm);
    pio_sm_exec(WHL_PIO, whl_sm, pio_encode_jmp(whl_offset));
    WHL_PIO->irq = whl_break;
    pio_sm_set_enabled(WHL_PIO, whl_sm, true);
    irq_set_enabled(WHL_IRQ, true);
}

void bus_init(void) {
    uart_init(CAR_UART, LIN_BAUD);
    uart_set_format(CAR_UART, 8, 1, UART_PARITY_NONE);
    uart_set_fifo_enabled(CAR_UART, false);  // one IRQ per byte: the PID must be caught within half a bit
    gpio_set_function(g_board.car_rx, GPIO_FUNC_UART);
    gpio_pull_up(g_board.car_rx);
    irq_set_exclusive_handler(g_board.car_irq, car_uart_irq);
    irq_set_priority(g_board.car_irq, 0);
    irq_set_enabled(g_board.car_irq, true);
    uart_set_irq_enables(CAR_UART, true, false);

    uart_init(INJ_UART, LIN_BAUD);
    uart_set_format(INJ_UART, 8, 1, UART_PARITY_NONE);
    gpio_set_function(g_board.inject, GPIO_FUNC_UART);

    wheel_rx_init();
    last_activity_us = time_us_32();
}

void bus_update_owners(void) {
    const module_t *next_owner[64] = {0}, *next_relayer[64] = {0};
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (!module_on[i] || !m->rewrite) continue;
        for (unsigned k = 0; k < m->rewrite_count; k++) {
            uint8_t id = m->rewrite_ids[k] & 0x3F;
            if (!next_owner[id]) next_owner[id] = m;
        }
    }
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (!module_on[i] || !m->relay) continue;
        for (unsigned k = 0; k < m->relay_count; k++) {
            uint8_t id = m->relay_ids[k] & 0x3F;
            if (next_owner[id] || next_relayer[id]) continue;
            if (!m->relays || m->relays(id)) next_relayer[id] = m;
        }
    }
    uint32_t irq_state = save_and_disable_interrupts();
    for (unsigned id = 0; id < 64; id++) {
        owner[id] = next_owner[id];
        if (relayer[id] != next_relayer[id]) held[id].len = 0;  // a frame just taken has nothing to send yet
        relayer[id] = next_relayer[id];
    }
    restore_interrupts(irq_state);
    wheel_rx_update();
}

void bus_set_rewrite(bool on) {
    rewrite_on = on;
    wheel_rx_update();
}

bool bus_poll(void) {
    // The IRQ writes both timestamps. With it masked neither can be newer than `now`;
    // a newer one would make the unsigned difference wrap and fake a timeout.
    uint32_t irq_state = save_and_disable_interrupts();
    uint32_t now = time_us_32();
    if (g_bridge.block_c2w && now - block_since_us > 20000) g_bridge.block_c2w = false;
    bool idle = now - last_activity_us > BUS_IDLE_SLEEP_MS * 1000u;
    restore_interrupts(irq_state);
    return sleep_req || idle;
}

const char *bus_sleep_reason(void) { return sleep_req ? "go-to-sleep command" : "bus idle"; }

void bus_stop(void) {
    irq_set_enabled(g_board.car_irq, false);
    rewrite_on = false;
    wheel_rx_update();
    finish_frame();  // log the last frame too, e.g. the go-to-sleep command
}

void bus_wait_quiet(void) {
    uint32_t t0 = time_us_32(), quiet_since = t0;
    while (time_us_32() - t0 < 50000) {
        if (g_bridge.any || !gpio_get(g_board.car_rx) || !gpio_get(g_board.whl_rx)) quiet_since = time_us_32();
        else if (time_us_32() - quiet_since > 2 * BIT_US) break;
    }
    // A response held for a relayed frame is out of date after the pause that follows.
    uint32_t irq_state = save_and_disable_interrupts();
    for (unsigned id = 0; id < 64; id++) held[id].len = 0;
    restore_interrupts(irq_state);
}

void bus_print_log(void) {
    for (int n = 0; n < 4 && log_tail != log_head; n++) {  // bounded so a slow host can't starve the watchdog
        const log_entry_t *e = &log_buf[log_tail];
        printf("C");
        for (int i = 0; i < e->car_len; i++) printf(" %02X", e->car[i]);
        if (e->wheel_len) {
            printf(e->relayed ? "   <- W" : "   -> W");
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

// Samples car_rx, car_tx, whl_rx, whl_tx, inject and bypass in a tight loop (interrupts stay on,
// so the bridge and the rewrite run as usual) until 30 ms after the next 0x0D rewrite, then
// prints every level change and every UART0 read from 1.5 ms before it on, in us from the PID.
void __not_in_flash_func(bus_trace)(void) {
    const uint8_t pin[6] = {g_board.car_rx, g_board.car_tx, g_board.whl_rx, g_board.whl_tx, g_board.inject, g_board.bypass};
    uint32_t mask = 0;
    for (int i = 0; i < 6; i++) mask |= 1u << pin[i];
    uint32_t n = 0, last = 0xFFFFFFFF, start = time_us_32(), polled = start;
    trace_uart_n = 0;
    trace_trigger = 0;
    trace_on = true;
    for (;;) {
        uint32_t now = time_us_32(), v = sio_hw->gpio_in & mask;
        if (v != last) {
            trace_pins[n % TRACE_PINS] = (trace_entry_t){now, v};
            n++;
            last = v;
        }
        uint32_t trig = trace_trigger;
        if (trig && now - trig > TRACE_POST_US) break;
        if (!trig && now - start > 2000000) break;
        if (now - polled > 500) {  // what the main loop would do meanwhile
            polled = now;
            bus_poll();
            watchdog_update();
        }
    }
    trace_on = false;
    uint32_t trig = trace_trigger;
    if (!trig) {
        printf("trace: no 0x0D rewrite in 2 s (mode normal, backlight on?)\n");
        return;
    }
    uint32_t from = trig - TRACE_PRE_US;
    printf("trace: t in us from the 0x0D rewrite; P car_rx car_tx whl_rx whl_tx inject bypass\n");
    uint32_t first = n > TRACE_PINS ? n - TRACE_PINS : 0;
    for (uint32_t i = first; i < n; i++) {
        const trace_entry_t *e = &trace_pins[i % TRACE_PINS];
        if (e->t - from > TRACE_PRE_US + TRACE_POST_US) continue;
        printf("P %+6ld", (long)(int32_t)(e->t - trig));
        for (int k = 0; k < 6; k++) printf(" %d", (e->v >> pin[k]) & 1 ? 1 : 0);
        printf("\n");
        watchdog_update();
    }
    uint32_t un = trace_uart_n, ufirst = un > TRACE_UART ? un - TRACE_UART : 0;
    for (uint32_t i = ufirst; i < un; i++) {
        const trace_entry_t *e = &trace_uart[i % TRACE_UART];
        if (e->t - from > TRACE_PRE_US + TRACE_POST_US) continue;
        printf("U %+6ld %02lX%s%s%s%s\n", (long)(int32_t)(e->t - trig), (unsigned long)(e->v & 0xFF),
               e->v & UART_UARTDR_FE_BITS ? " FE" : "", e->v & UART_UARTDR_BE_BITS ? " BE" : "",
               e->v & UART_UARTDR_OE_BITS ? " OE" : "", e->v & UART_UARTDR_PE_BITS ? " PE" : "");
        watchdog_update();
    }
    printf("trace: done, %lu pin changes, %lu UART0 reads\n", (unsigned long)n, (unsigned long)un);
}
