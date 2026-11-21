#pragma once

#include <stdbool.h>
#include <stdint.h>

// Car-side receiver (UART0 IRQ): frame decoder, module hooks, frame log. Plus a wheel-side
// receiver (PIO) for the frames a module relays.

void bus_init(void);
void bus_update_owners(void);  // after a module was switched on or off, or takes other frames
void bus_set_rewrite(bool on);  // operation mode normal, once the bridge runs

// Main loop housekeeping; true once the bus sleeps (go-to-sleep command or idle).
bool bus_poll(void);
const char *bus_sleep_reason(void);
void bus_stop(void);        // receiver off, last frame logged
// Until no frame is in flight, at most ~50 ms. For before a pause with interrupts off (a flash
// write): it also drops the wheel responses held for relayed frames.
void bus_wait_quiet(void);

void bus_print_log(void);  // a few lines per call
void bus_trace(void);      // debug: line levels and UART0 reads around the next 0x0D rewrite
void bus_drop_log(void);
bool bus_log_pending(void);

// Operation mode carsim: the break starting now is ours, so the receiver doesn't take it for a
// real master.
void bus_own_break(void);
bool bus_foreign_master(void);
