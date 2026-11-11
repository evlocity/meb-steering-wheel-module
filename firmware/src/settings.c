#include "settings.h"

#include <string.h>

#include "bus.h"
#include "config.h"
#include "hardware/flash.h"
#include "hardware/sync.h"
#include "hardware/watchdog.h"
#include "module.h"
#include "pico/stdlib.h"

#define SETTINGS_OFFSET (PICO_FLASH_SIZE_BYTES - FLASH_SECTOR_SIZE)
#define SETTINGS_MAGIC  0x414E494Cu  // "LINA"
#define SETTINGS_FORMAT 1
#define SETTINGS_MAX    1024
// Record with the board-wide settings: one byte, the processor speed in MHz. No module may
// use this key. Firmware from before this record skips it as an unknown module.
#define SYSTEM_KEY      0xF0
#define SYSTEM_VERSION  1

// Header, then the system record and one record per module: key, version, on, size,
// settings bytes.
typedef struct {
    uint32_t magic;
    uint8_t format;
    uint8_t mode;
    uint16_t len;  // bytes of records after the header
    uint32_t crc;  // CRC-32 of those records
} header_t;

static uint8_t buf[SETTINGS_MAX];
static bool unsaved;
static operation_mode_t saved_mode;  // the mode in flash, never car sim

static uint32_t crc32(const uint8_t *p, unsigned n) {
    uint32_t c = 0xFFFFFFFFu;
    while (n--) {
        c ^= *p++;
        for (int k = 0; k < 8; k++) c = (c >> 1) ^ (0xEDB88320u & (0u - (c & 1)));
    }
    return ~c;
}

void settings_defaults(void) {
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        memcpy(m->settings, m->defaults, m->settings_size);
        module_on[i] = m->default_on;
    }
}

void settings_load(void) {
    settings_defaults();
    g_mode = saved_mode = MODE_NORMAL;
    g_cpu = CPU_48MHZ;

    const uint8_t *flash = (const uint8_t *)(XIP_BASE + SETTINGS_OFFSET);
    header_t h;
    memcpy(&h, flash, sizeof h);
    if (h.magic != SETTINGS_MAGIC || h.format != SETTINGS_FORMAT || h.len > SETTINGS_MAX - sizeof h) return;
    const uint8_t *rec = flash + sizeof h, *end = rec + h.len;
    if (crc32(rec, h.len) != h.crc) return;

    if (h.mode < MODE_COUNT && h.mode != MODE_CARSIM) g_mode = saved_mode = (operation_mode_t)h.mode;
    while (end - rec >= 4 && end - rec >= 4 + rec[3]) {
        uint8_t key = rec[0], version = rec[1], on = rec[2], size = rec[3];
        if (key == SYSTEM_KEY && version == SYSTEM_VERSION && size == 1) {
            for (int c = 0; c < CPU_COUNT; c++) {
                if (rec[4] == cpu_mhz[c]) g_cpu = (cpu_speed_t)c;
            }
        }
        for (unsigned i = 0; i < module_count; i++) {
            const module_t *m = modules[i];
            if (m->key != key || m->version != version || m->settings_size != size) continue;
            memcpy(m->settings, rec + 4, size);
            module_on[i] = on;
        }
        rec += 4 + size;
    }
}

bool settings_save(operation_mode_t mode) {
    if (mode == MODE_CARSIM) mode = saved_mode;
    memset(buf, 0xFF, sizeof buf);
    unsigned len = sizeof(header_t);
    buf[len++] = SYSTEM_KEY;
    buf[len++] = SYSTEM_VERSION;
    buf[len++] = 0;  // on/off: unused
    buf[len++] = 1;
    buf[len++] = cpu_mhz[g_cpu];
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (len + 4 + m->settings_size > SETTINGS_MAX) return false;
        buf[len++] = m->key;
        buf[len++] = m->version;
        buf[len++] = module_on[i];
        buf[len++] = m->settings_size;
        memcpy(buf + len, m->settings, m->settings_size);
        len += m->settings_size;
    }
    const header_t h = {SETTINGS_MAGIC, SETTINGS_FORMAT, (uint8_t)mode, (uint16_t)(len - sizeof(header_t)),
                        crc32(buf + sizeof(header_t), len - sizeof(header_t))};
    memcpy(buf, &h, sizeof h);
    unsigned prog_len = (len + FLASH_PAGE_SIZE - 1) / FLASH_PAGE_SIZE * FLASH_PAGE_SIZE;

    // Core1 runs from RAM only (bridge or carsim driver), so it keeps going while the flash
    // is busy. Core0 interrupts stop for the erase (typically 45 ms), so a frame that
    // passes meanwhile goes to the wheel unchanged.
    watchdog_update();
    bus_wait_quiet();
    watchdog_disable();  // an erase can take longer than WATCHDOG_MS
    uint32_t irq_state = save_and_disable_interrupts();
    flash_range_erase(SETTINGS_OFFSET, FLASH_SECTOR_SIZE);
    flash_range_program(SETTINGS_OFFSET, buf, prog_len);
    restore_interrupts(irq_state);
    watchdog_enable(WATCHDOG_MS, true);

    bool ok = memcmp((const void *)(XIP_BASE + SETTINGS_OFFSET), buf, len) == 0;
    if (ok) saved_mode = mode;
    if (ok && (mode == g_mode || g_mode == MODE_CARSIM)) unsaved = false;
    return ok;
}

void settings_revert(void) {
    operation_mode_t mode = g_mode;  // mode and speed are fixed for this run
    cpu_speed_t cpu = g_cpu;
    settings_load();
    g_mode = mode;
    g_cpu = cpu;
    unsaved = false;
}

void settings_changed(void) { unsaved = true; }

bool settings_unsaved(void) { return unsaved; }
