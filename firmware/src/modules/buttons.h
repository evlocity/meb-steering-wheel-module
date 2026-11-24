#pragma once

// Console `probe`: while View is held, the car gets this code. `what` is off, next, prev, a hex
// code (0x0E) or cruise with `value` a hex code (0x0F); NULL = ok, else the error.
const char *buttons_probe(const char *what, const char *value);
void buttons_probe_print(void);
