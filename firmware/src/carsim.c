#include "carsim.h"

#include <stdio.h>

#include "board.h"
#include "bridge.h"
#include "bus.h"
#include "config.h"
#include "hardware/uart.h"
#include "module.h"
#include "pico/multicore.h"
#include "pico/stdlib.h"

#define BIT_US (1000000 / LIN_BAUD)

enum { LISTEN, SEND, STOPPED };
static const char *const state_names[] = {"listening", "sending", "stopped, another master is on the bus"};
static int state;
static uint32_t start_us;

typedef struct {
    uint8_t id;
    const module_t *m;  // publisher, NULL = header only (a slave answers)
} slot_t;

static slot_t sched[24];
static unsigned sched_len, slot;

void carsim_start(void) {
    start_us = time_us_32();
    multicore_launch_core1(carsim_core1_entry);
}

const char *carsim_state(void) { return state_names[state]; }

static void send(uint8_t id, const uint8_t *data, int len) {
    uint8_t pid = lin_pid(id);
    bus_own_break();
    g_carsim_break = true;
    busy_wait_us_32(13 * BIT_US);
    g_carsim_break = false;
    busy_wait_us_32(BIT_US);  // break delimiter
    uart_putc_raw(INJ_UART, 0x55);
    uart_putc_raw(INJ_UART, pid);
    for (int i = 0; i < len; i++) uart_putc_raw(INJ_UART, data[i]);
    if (len) uart_putc_raw(INJ_UART, lin_checksum(pid, data, len));
}

// Rebuilt every cycle, so switching a module on or off takes effect right away.
static void build_schedule(void) {
    static const uint8_t polls[] = CARSIM_POLL_IDS;
    sched_len = 0;
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (!module_on[i] || !m->carsim) continue;
        for (unsigned k = 0; k < m->carsim_count && sched_len < count_of(sched); k++) {
            sched[sched_len++] = (slot_t){m->carsim_ids[k], m};
        }
    }
    for (unsigned k = 0; k < count_of(polls) && sched_len < count_of(sched); k++) {
        sched[sched_len++] = (slot_t){polls[k], NULL};
    }
}

void carsim_tick(void) {
    static uint32_t next_slot;

    if (state == STOPPED) return;
    if (bus_foreign_master()) {
        state = STOPPED;
        printf("carsim: %s\n", state_names[state]);
        return;
    }
    uint32_t now = time_us_32();
    if (state == LISTEN) {
        if (now - start_us < CARSIM_LISTEN_MS * 1000u) return;
        state = SEND;
        next_slot = now;
        printf("carsim: bus quiet, sending\n");
    }
    if ((int32_t)(now - next_slot) < 0) return;
    next_slot = now + CARSIM_SLOT_MS * 1000u;

    // A module switched off mid-cycle drops out at once, not at the end of the cycle.
    if (slot >= sched_len || (sched[slot].m && !module_on[module_index(sched[slot].m)])) {
        build_schedule();
        slot = 0;
    }
    const slot_t s = sched[slot++];
    uint8_t data[LIN_MAX_DATA];
    int len = s.m ? s.m->carsim(s.id, data) : 0;
    if (len < 0 || len > LIN_MAX_DATA) len = 0;
    send(s.id, data, len);
}
