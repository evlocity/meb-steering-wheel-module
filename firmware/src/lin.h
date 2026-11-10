#pragma once

#include <stdbool.h>
#include <stdint.h>

#define LIN_MAX_DATA 8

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

// A frame as received on the car side: PID, then whatever followed it (data + checksum).
typedef struct {
    uint8_t pid;
    uint8_t len;
    const uint8_t *bytes;
} lin_frame_t;

// True if the frame is `id` with exactly n data bytes and a valid checksum.
static inline bool lin_frame_is(const lin_frame_t *f, uint8_t id, int n) {
    return f->pid == lin_pid(id) && f->len == n + 1 && lin_checksum(f->pid, f->bytes, n) == f->bytes[n];
}
