#include "console.h"

#include <stdio.h>
#include <string.h>

#include "board.h"
#include "bus.h"
#include "carsim.h"
#include "led.h"
#include "hardware/clocks.h"
#include "module.h"
#include "modules/buttons.h"
#include "pico/stdio_usb.h"
#include "pico/stdlib.h"
#include "settings.h"

#define STR_(x) #x
#define STR(x) STR_(x)
// The web console looks for this string in a .uf2 to tell which build the file is.
static const char firmware_id[] = "lin_light_bridge build " STR(FW_BUILD);

static void print_mode(void) {
    printf("mode: %s", mode_names[g_mode]);
    if (g_mode == MODE_CARSIM) printf(" (%s)", carsim_state());
    printf("\n");
}

static void print_lin(void) {
    if (g_board.lin_swapped) printf("lin: swapped (car on J2, buttons on J1)\n");
    else if (g_lin_swap) printf("lin: swapped is set, but hardware %c can't: normal (car on J1)\n", g_board.type);
    else printf("lin: normal (car on J1, buttons on J2)\n");
}

static void print_cpu(void) { printf("cpu: %u MHz\n", (unsigned)(clock_get_hz(clk_sys) / 1000000)); }

static void print_module(const module_t *m) {
    printf("%s: %s", m->name, module_on[module_index(m)] ? "on" : "off");
    if (m->print) m->print();
    printf("\n");
}

static void print_status(void) {
    printf("firmware: %s\n", firmware_id);
    printf("hardware: %c\n", g_board.type);
    print_lin();
    print_mode();
    print_cpu();
    for (unsigned i = 0; i < module_count; i++) print_module(modules[i]);
    printf("settings: %s\n", settings_unsaved() ? "not saved" : "saved");
}

// Every frame ID the module touches: the ones it rewrites, the ones it relays right now and
// the ones it sends in carsim.
static void format_ids(const module_t *m, char *out, size_t size) {
    size_t len = 0;
    out[0] = '\0';
    for (int pass = 0; pass < 3; pass++) {
        const uint8_t *ids = pass == 0 ? m->rewrite_ids : pass == 1 ? m->relay_ids : m->carsim_ids;
        unsigned count = pass == 0 ? m->rewrite_count : pass == 1 ? m->relay_count : m->carsim_count;
        for (unsigned k = 0; k < count; k++) {
            bool skip = pass == 1 && m->relays && !m->relays(ids[k]);
            for (unsigned j = 0; pass == 2 && j < m->rewrite_count; j++) skip |= m->rewrite_ids[j] == ids[k];
            if (!skip && len + 6 < size) len += snprintf(out + len, size - len, "%s0x%02X", len ? "," : "", ids[k]);
        }
    }
    if (!len) snprintf(out, size, "-");
}

static void print_modules(void) {
    unsigned loaded = 0;
    for (unsigned i = 0; i < module_count; i++) loaded += module_on[i];
    printf("modules: %u of %u loaded\n", loaded, module_count);
    for (unsigned i = 0; i < module_count; i++) {
        char ids[32];
        format_ids(modules[i], ids, sizeof ids);
        printf("  %-10s %-4s %-12s %s\n", modules[i]->name, module_on[i] ? "on" : "off", ids, modules[i]->summary);
    }
}

static void print_help(void) {
    printf("commands:\n"
           "  status                       shows adapter info such as firmware build, mode, speed, modules\n"
           "  modules                      lists all modules\n"
           "  mode normal|passive|carsim   sets operation mode (restarts the board, without saving)\n"
           "  cpu 48|125                   sets processor speed (saves it and restarts the board)\n"
           "  lin normal|swapped           sets connector position (hardware A only)\n"
           "  trace                        debug: line levels and car-side bytes around the next 0x0D rewrite\n"
           "  probe on|off                 enable/disables probe mode\n"
           "  probe send <hex>|next|prev   sends a probe code (enables probe mode)\n"
           "  probe setframe normal|cruise set frame to be sent in probe mode (normal = 0x0E, cruise = 0x0F)\n"
           "  probe setsendbutton <button> set button to send probe code\n"
           "  probe setnextbutton <button> set buttons to cycle probe codes\n"
           "  probe setprevbutton <button> set buttons to cycle probe codes\n"
           "  save                         write settings to flash\n"
           "  revert                       undo unsaved changes (restores settings stored in flash)\n"
           "  defaults                     reset all modules to their defaults (saves and restarts the board)\n"
           "  restart                      restarts the board\n"
           "  <module>                     lists module info\n"
           "  <module> on|off              loads/unloads a module\n"
           "  <module> defaults            resets module settings to its defaults\n"
           "  <module> <setting> <value>   changes a setting (without saving it)\n"
           "modules:\n");
    for (unsigned i = 0; i < module_count; i++) printf("  %-8s %s\n", modules[i]->name, modules[i]->summary);
}

static void print_module_help(const module_t *m) {
    print_module(m);
    printf("  %s\n", m->summary);
    for (const char *const *line = m->help; line && *line; line++) printf("  %s %s\n", m->name, *line);
}

// "carsim:" settings are not stored, so changing them leaves nothing to save.
static bool carsim_setting(const module_t *m, const char *key) {
    size_t n = strlen(key);
    for (const char *const *line = m->help; line && *line; line++) {
        if (strncmp(*line, key, n) == 0 && (*line)[n] == ' ') return strstr(*line, "  carsim:") != NULL;
    }
    return false;
}

static void module_command(const module_t *m, const char *key, const char *value) {
    int i = module_index(m);
    if (!key) {
        print_module_help(m);
        return;
    }
    if (!value && (strcmp(key, "on") == 0 || strcmp(key, "off") == 0)) {
        module_on[i] = strcmp(key, "on") == 0;
    } else if (!value && strcmp(key, "defaults") == 0) {
        memcpy(m->settings, m->defaults, m->settings_size);  // settings only; on/off stays
    } else if (value && !module_on[i]) {
        printf("error: %s: off (not loaded), switch it on first\n", m->name);
        return;
    } else {
        const char *err = value && m->set ? m->set(key, value) : "expected: on, off, defaults or <setting> <value>";
        if (err) {
            printf("error: %s: %s\n", m->name, err);
            return;
        }
    }
    modules_sync();  // on or off, or a setting that changes which frames the module takes
    if (!value || !carsim_setting(m, key)) settings_changed();
    print_module(m);
}

static void cpu_command(const char *value) {
    if (!value) {
        print_cpu();
        return;
    }
    for (int c = 0; c < CPU_COUNT; c++) {
        char mhz[4];
        snprintf(mhz, sizeof mhz, "%u", cpu_mhz[c]);
        if (strcmp(value, mhz) != 0) continue;
        if (c == (int)g_cpu) printf("cpu: already %u MHz\n", cpu_mhz[c]);
        else system_switch_cpu((cpu_speed_t)c);
        return;
    }
    printf("error: cpu is 48 or 125 (MHz)\n");
}

static void probe_command(const char *what, const char *value) {
    const module_t *m = module_find("buttons");
    if (what && !module_on[module_index(m)]) {
        printf("error: probe: buttons is off (not loaded), switch it on first\n");
        return;
    }
    const char *err = buttons_probe(what, value);
    if (err) {
        printf("error: probe: %s\n", err);
        return;
    }
    modules_sync();  // a probe takes the button frames
    buttons_probe_print();
}

static void run_command(char *line) {
    char *word[4] = {0};
    int n = 0;
    for (char *p = strtok(line, " \t"); p && n < 4; p = strtok(NULL, " \t")) word[n++] = p;
    if (n == 0) return;
    if (n > 3) {
        printf("error: too many words\n");
        return;
    }

    if (strcmp(word[0], "status") == 0) {
        print_status();
    } else if (strcmp(word[0], "trace") == 0) {
        bus_trace();
    } else if (strcmp(word[0], "probe") == 0) {
        probe_command(word[1], word[2]);
    } else if (strcmp(word[0], "help") == 0) {
        print_help();
    } else if (strcmp(word[0], "save") == 0) {
        bool ok = settings_save();
        led_saved(ok);
        printf("settings: %s\n", ok ? "saved" : "save failed");
    } else if (strcmp(word[0], "modules") == 0 && n == 1) {
        print_modules();
    } else if (strcmp(word[0], "revert") == 0) {
        settings_revert();
        modules_sync();
        print_status();
    } else if (strcmp(word[0], "defaults") == 0) {
        system_save_defaults();
    } else if (strcmp(word[0], "restart") == 0 && n == 1) {
        system_restart();
    } else if (strcmp(word[0], "mode") == 0 && n == 2) {
        for (int m = 0; m < MODE_COUNT; m++) {
            if (strcmp(word[1], mode_names[m]) != 0) continue;
            if (m == (int)g_mode) printf("mode: already %s\n", mode_names[m]);
            else system_switch_mode((operation_mode_t)m);
            return;
        }
        printf("error: mode is normal, passive or carsim\n");
    } else if (strcmp(word[0], "lin") == 0 && n <= 2) {
        if (n == 1) print_lin();
        else if (strcmp(word[1], "normal") == 0 || strcmp(word[1], "swapped") == 0) {
            bool swap = word[1][0] == 's';
            if (swap && g_board.type != 'A') printf("error: lin swapped needs hardware A\n");
            else if (swap == g_lin_swap) print_lin();
            else system_switch_lin(swap);
        } else {
            printf("error: lin is normal or swapped\n");
        }
    } else if (strcmp(word[0], "cpu") == 0 && n <= 2) {
        cpu_command(word[1]);
    } else if (module_find(word[0])) {
        module_command(module_find(word[0]), word[1], word[2]);
    } else {
        printf("error: unknown command, type help\n");
    }
}

void console_poll(void) {
    static bool connected;
    static char line[48];
    static unsigned len;

    if (!stdio_usb_connected()) {
        if (connected) led_disconnected();
        connected = false;
        bus_drop_log();
        return;
    }
    if (!connected) {
        connected = true;
        led_connected();
        print_status();
    }
    bus_print_log();
    buttons_probe_poll();
    for (int c; (c = getchar_timeout_us(0)) != PICO_ERROR_TIMEOUT;) {
        if (c == '\r' || c == '\n') {
            line[len] = '\0';
            run_command(line);
            len = 0;
        } else if (len < sizeof line - 1) {
            line[len++] = (char)c;
        }
    }
}
