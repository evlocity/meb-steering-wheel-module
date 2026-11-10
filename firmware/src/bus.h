#pragma once

#include <stdbool.h>
#include <stdint.h>

// Car-side receiver (UART0 IRQ): frame decoder, module hooks, frame log.

void bus_init(void);
void bus_update_owners(void);  // after a module was switched on or off
void bus_set_rewrite(bool on);  // operation mode normal, once the bridge runs

// Main loop housekeeping; true once the bus sleeps (go-to-sleep command or idle).
bool bus_poll(void);
const char *bus_sleep_reason(void);
void bus_stop(void);        // receiver off, last frame logged
void bus_wait_quiet(void);  // until no frame is in flight, at most ~50 ms

void bus_print_log(void);  // a few lines per call
void bus_drop_log(void);
bool bus_log_pending(void);

// Operation mode carsim: the break starting now is ours, so the receiver doesn't take it for a
// real master.
void bus_own_break(void);
bool bus_foreign_master(void);
