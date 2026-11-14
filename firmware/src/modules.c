#include <string.h>

#include "bus.h"
#include "module.h"
#include "pico.h"

extern const module_t backlight_module;
extern const module_t buttons_module;

const module_t *const modules[] = {
    &backlight_module,
    &buttons_module,
};
const unsigned module_count = count_of(modules);
volatile bool module_on[count_of(modules)];

const module_t *module_find(const char *name) {
    for (unsigned i = 0; i < module_count; i++) {
        if (strcmp(modules[i]->name, name) == 0) return modules[i];
    }
    return NULL;
}

int module_index(const module_t *m) {
    for (unsigned i = 0; i < module_count; i++) {
        if (modules[i] == m) return (int)i;
    }
    return -1;
}

void modules_sync(void) {
    static bool loaded[count_of(modules)];
    for (unsigned i = 0; i < module_count; i++) {
        if (module_on[i] && !loaded[i] && modules[i]->load) modules[i]->load();
        loaded[i] = module_on[i];
    }
    bus_update_owners();
}
