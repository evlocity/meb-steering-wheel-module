#include "console.h"

#include <stdio.h>
#include <string.h>

#include "bus.h"
#include "carsim.h"
#include "module.h"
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

static void print_module(const module_t *m) {
    printf("%s: %s", m->name, module_on[module_index(m)] ? "on" : "off");
    if (m->print) m->print();
    printf("\n");
}

static void print_status(void) {
    printf("firmware: %s\n", firmware_id);
    print_mode();
    for (unsigned i = 0; i < module_count; i++) print_module(modules[i]);
    printf("settings: %s\n", settings_unsaved() ? "not saved" : "saved");
}

static void print_help(void) {
    printf("commands:\n"
           "  status                       firmware build, mode, modules, settings saved or not\n"
           "  mode normal|passive|carsim   operation mode; saves the settings and restarts\n"
           "                               (carsim is never saved: it lasts until power-off)\n"
           "  save                         keep the current settings in flash\n"
           "  revert                       undo unsaved changes (back to the settings in flash)\n"
           "  defaults                     every module back to its defaults\n"
           "  <module>                     its settings and what they do\n"
           "  <module> on|off              switch a module on or off\n"
           "  <module> defaults            its settings back to the defaults (on/off stays)\n"
           "  <module> <setting> <value>   change a setting (live; save keeps it)\n"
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
        bus_update_owners();
    } else if (!value && strcmp(key, "defaults") == 0) {
        memcpy(m->settings, m->defaults, m->settings_size);  // settings only; on/off stays
    } else {
        const char *err = value && m->set ? m->set(key, value) : "expected: on, off, defaults or <setting> <value>";
        if (err) {
            printf("error: %s: %s\n", m->name, err);
            return;
        }
    }
    if (!value || !carsim_setting(m, key)) settings_changed();
    print_module(m);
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
    } else if (strcmp(word[0], "help") == 0) {
        print_help();
    } else if (strcmp(word[0], "save") == 0) {
        bool ok = settings_save(g_mode);
        printf("settings: %s\n", ok ? "saved" : "save failed");
    } else if (strcmp(word[0], "revert") == 0) {
        settings_revert();
        bus_update_owners();
        print_status();
    } else if (strcmp(word[0], "defaults") == 0) {
        settings_defaults();
        bus_update_owners();
        settings_changed();
        print_status();
    } else if (strcmp(word[0], "mode") == 0 && n == 2) {
        for (int m = 0; m < MODE_COUNT; m++) {
            if (strcmp(word[1], mode_names[m]) != 0) continue;
            if (m == (int)g_mode) printf("mode: already %s\n", mode_names[m]);
            else system_switch_mode((operation_mode_t)m);
            return;
        }
        printf("error: mode is normal, passive or carsim\n");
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
        connected = false;
        bus_drop_log();
        return;
    }
    if (!connected) {
        connected = true;
        print_status();
    }
    bus_print_log();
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
