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
// Record with the LIN swap: one byte, 1 = car on J2. Firmware from before it skips it the same way.
#define LIN_KEY         0xF1
#define LIN_VERSION     1
#define CARRY_MAGIC     0x59525243u  // "CRRY"

// Header, then the system record and one record per module: key, version, on, size,
// settings bytes.
typedef struct {
    uint32_t magic;
    uint8_t format;
    uint8_t mode;
    uint16_t len;  // bytes of records after the header
    uint32_t crc;  // CRC-32 of those records
} header_t;

// The live settings across a restart, in RAM that start-up doesn't clear and a power-off
// loses. Same layout as in flash, but the mode may be car sim.
typedef struct {
    uint32_t magic;
    bool unsaved;
    uint8_t data[SETTINGS_MAX];
} carry_t;
static carry_t __uninitialized_ram(carry);

static uint8_t buf[SETTINGS_MAX];
static bool unsaved;                 // module changes since the last save or load
static operation_mode_t saved_mode;  // the mode in flash, never car sim
static cpu_speed_t saved_cpu;        // the speed in flash
static bool saved_lin;               // the LIN swap in flash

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

// Applies a stored image to g_mode, g_cpu and the modules; false if it isn't valid.
static bool parse(const uint8_t *image, bool allow_carsim) {
    header_t h;
    memcpy(&h, image, sizeof h);
    if (h.magic != SETTINGS_MAGIC || h.format != SETTINGS_FORMAT || h.len > SETTINGS_MAX - sizeof h) return false;
    const uint8_t *rec = image + sizeof h, *end = rec + h.len;
    if (crc32(rec, h.len) != h.crc) return false;

    if (h.mode < MODE_COUNT && (allow_carsim || h.mode != MODE_CARSIM)) g_mode = (operation_mode_t)h.mode;
    while (end - rec >= 4 && end - rec >= 4 + rec[3]) {
        uint8_t key = rec[0], version = rec[1], on = rec[2], size = rec[3];
        if (key == SYSTEM_KEY && version == SYSTEM_VERSION && size == 1) {
            for (int c = 0; c < CPU_COUNT; c++) {
                if (rec[4] == cpu_mhz[c]) g_cpu = (cpu_speed_t)c;
            }
        }
        if (key == LIN_KEY && version == LIN_VERSION && size == 1) g_lin_swap = rec[4] == 1;
        for (unsigned i = 0; i < module_count; i++) {
            const module_t *m = modules[i];
            if (m->key != key || m->version != version || m->settings_size != size) continue;
            memcpy(m->settings, rec + 4, size);
            module_on[i] = on;
        }
        rec += 4 + size;
    }
    return true;
}

// Builds the image of the module settings with this mode, speed and LIN swap in buf; returns its
// length, 0 if too big.
static unsigned build(operation_mode_t mode, cpu_speed_t cpu, bool lin) {
    memset(buf, 0xFF, sizeof buf);
    unsigned len = sizeof(header_t);
    buf[len++] = SYSTEM_KEY;
    buf[len++] = SYSTEM_VERSION;
    buf[len++] = 0;  // on/off: unused
    buf[len++] = 1;
    buf[len++] = cpu_mhz[cpu];
    buf[len++] = LIN_KEY;
    buf[len++] = LIN_VERSION;
    buf[len++] = 0;  // on/off: unused
    buf[len++] = 1;
    buf[len++] = lin ? 1 : 0;
    for (unsigned i = 0; i < module_count; i++) {
        const module_t *m = modules[i];
        if (len + 4 + m->settings_size > SETTINGS_MAX) return 0;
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
    return len;
}

static void load_flash(void) {
    settings_defaults();
    g_mode = MODE_NORMAL;
    g_cpu = CPU_48MHZ;
    g_lin_swap = false;
    parse((const uint8_t *)(XIP_BASE + SETTINGS_OFFSET), false);
    saved_mode = g_mode;
    saved_cpu = g_cpu;
    saved_lin = g_lin_swap;
    unsaved = false;
}

void settings_load(void) {
    load_flash();
    // Taken once: a crash afterwards restarts from flash.
    if (carry.magic == CARRY_MAGIC && parse(carry.data, true)) unsaved = carry.unsaved;
    carry.magic = 0;
}

void settings_carry(void) {
    unsigned len = build(g_mode, g_cpu, g_lin_swap);
    if (!len) return;
    memcpy(carry.data, buf, len);
    carry.unsaved = unsaved;
    carry.magic = CARRY_MAGIC;
}

// Writes the live module settings with this mode, speed and LIN swap.
static bool write_flash(operation_mode_t mode, cpu_speed_t cpu, bool lin) {
    unsigned len = build(mode, cpu, lin);
    if (!len) return false;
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
    if (ok) {
        saved_mode = mode;
        saved_cpu = cpu;
        saved_lin = lin;
    }
    return ok;
}

bool settings_save(void) {
    bool ok = write_flash(g_mode == MODE_CARSIM ? saved_mode : g_mode, g_cpu, g_lin_swap);
    if (ok) unsaved = false;
    return ok;
}

bool settings_save_cpu(cpu_speed_t cpu) {
    // Flash keeps what it holds apart from the speed; the live settings are set aside and back.
    cpu_speed_t live_cpu = g_cpu;
    settings_carry();
    load_flash();
    bool ok = write_flash(saved_mode, cpu, saved_lin);
    parse(carry.data, true);
    unsaved = carry.unsaved;
    carry.magic = 0;
    g_cpu = ok ? cpu : live_cpu;
    return ok;
}

bool settings_save_lin(bool swap) {
    // As settings_save_cpu: flash keeps all it holds apart from the swap.
    bool live = g_lin_swap;
    settings_carry();
    load_flash();
    bool ok = write_flash(saved_mode, saved_cpu, swap);
    parse(carry.data, true);
    unsaved = carry.unsaved;
    carry.magic = 0;
    g_lin_swap = ok ? swap : live;
    return ok;
}

bool settings_save_defaults(void) {
    settings_defaults();
    bool ok = write_flash(saved_mode, saved_cpu, saved_lin);  // the stored mode, speed and swap stay
    unsaved = !ok;
    return ok;
}

void settings_revert(void) {
    operation_mode_t mode = g_mode;  // mode, speed and swap are fixed for this run
    cpu_speed_t cpu = g_cpu;
    bool lin = g_lin_swap;
    load_flash();
    g_mode = mode;
    g_cpu = cpu;
    g_lin_swap = lin;
}

void settings_changed(void) { unsaved = true; }

bool settings_unsaved(void) {
    bool mode_differs = g_mode != MODE_CARSIM && g_mode != saved_mode;
    return unsaved || mode_differs || g_cpu != saved_cpu;
}
