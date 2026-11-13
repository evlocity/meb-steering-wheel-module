#pragma once

#include <stdbool.h>

// The RP2040-Zero's RGB LED. Flashes run in the background: call led_poll() from loops.
void led_init(void);
void led_boot(void);          // one blue flash
void led_connected(void);     // one green flash: a program opened the USB serial port
void led_disconnected(void);  // one yellow flash: it closed the port again
void led_saved(bool ok);      // two green flashes, or five red ones if the save failed
void led_poll(void);
