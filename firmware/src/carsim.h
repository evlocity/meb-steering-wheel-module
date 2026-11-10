#pragma once

// Operation mode carsim: the board is the LIN master on J2 and sends the car's schedule, made
// of the frames the modules publish as the car plus polls for the buttons' frames.
// It only starts if the bus stays quiet, and stops for good on a break it didn't send.

void carsim_start(void);
void carsim_tick(void);
const char *carsim_state(void);
