#pragma once

// Console `probe`: probe mode, where a wheel key sends a chosen code and two others step it.
// NULL = ok, else the error. `what` NULL only asks; then print the status.
const char *buttons_probe(const char *what, const char *value);
void buttons_probe_print(void);
// Prints the status after a wheel key stepped the code. Main loop only.
void buttons_probe_poll(void);
