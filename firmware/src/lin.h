#pragma once

#include <stdbool.h>
#include <stdint.h>

static inline uint8_t lin_pid(uint8_t id) {
    id &= 0x3F;
    uint8_t p0 = ((id >> 0) ^ (id >> 1) ^ (id >> 2) ^ (id >> 4)) & 1;
    uint8_t p1 = ~((id >> 1) ^ (id >> 3) ^ (id >> 4) ^ (id >> 5)) & 1;
    return id | (p0 << 6) | (p1 << 7);
}

// Classic checksum for diagnostic frames 0x3C/0x3D, enhanced (PID included) otherwise.
static inline uint8_t lin_checksum(uint8_t pid, const uint8_t *data, int len) {
    uint8_t id = pid & 0x3F;
    uint16_t sum = (id == 0x3C || id == 0x3D) ? 0 : pid;
    for (int i = 0; i < len; i++) {
        sum += data[i];
        if (sum > 0xFF) sum -= 0xFF;
    }
    return (uint8_t)~sum;
}
