#include <string.h>

#include "module.h"
#include "pico.h"

extern const module_t backlight_module;

const module_t *const modules[] = {
    &backlight_module,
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
