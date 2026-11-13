#include <stdio.h>

#include "bridge.h"
#include "bus.h"
#include "carsim.h"
#include "config.h"
#include "console.h"
#include "hardware/clocks.h"
#include "hardware/gpio.h"
#include "hardware/watchdog.h"
#include "led.h"
#include "module.h"
#include "pico/multicore.h"
#include "pico/stdio_usb.h"
#include "pico/stdlib.h"
#include "settings.h"

operation_mode_t g_mode;
const char *const mode_names[MODE_COUNT] = {"normal", "passive", "carsim"};
cpu_speed_t g_cpu;
const uint8_t cpu_mhz[CPU_COUNT] = {48, 125};

static void init_pins(void) {
    const uint outs[] = {PIN_CAR_TX, PIN_WHL_TX, PIN_CAR_SLP, PIN_WHL_SLP, PIN_BYPASS};
    for (unsigned i = 0; i < count_of(outs); i++) {
        gpio_init(outs[i]);
        gpio_put(outs[i], outs[i] != PIN_BYPASS);  // TXD recessive, transceivers awake, bypass closed
        gpio_set_dir(outs[i], GPIO_OUT);
    }
    gpio_set_drive_strength(PIN_BYPASS, GPIO_DRIVE_STRENGTH_12MA);  // ~6 mA into K1's LED via R5
    gpio_init(PIN_WHL_RX);
    gpio_set_dir(PIN_WHL_RX, GPIO_IN);
    gpio_pull_up(PIN_WHL_RX);
}

// As after any reset: core1 stopped, both TXD recessive, bypass closed (the buttons keep working).
static void release_bus(void) {
    multicore_reset_core1();
    gpio_put(PIN_CAR_TX, 1);
    gpio_put(PIN_WHL_TX, 1);
    gpio_put(PIN_BYPASS, 0);
}

static bool bus_idle_for(uint32_t us) {
    uint32_t t0 = time_us_32();
    while (time_us_32() - t0 < us) {
        if (!gpio_get(PIN_CAR_RX) || !gpio_get(PIN_WHL_RX)) return false;
    }
    return true;
}

static void start_bridge(void) {
    while (!bus_idle_for(BYPASS_IDLE_US)) {
        led_poll();
        watchdog_update();
    }
    gpio_put(PIN_BYPASS, 1);
    for (int i = 0; i < 10; i++) {  // PhotoMOS needs a few ms to open
        sleep_ms(1);
        watchdog_update();
    }
    multicore_launch_core1(bridge_core1_entry);
    bus_set_rewrite(true);
}

// The live settings, mode and speed carry over to the next run; nothing is written to flash.
static void restart(void) {
    settings_carry();
    watchdog_reboot(0, 0, 0);
    for (;;) tight_loop_contents();
}

static void switch_and_restart(void) {
    bus_stop();
    release_bus();
    sleep_ms(20);  // let USB send the line
    restart();
}

void system_switch_mode(operation_mode_t mode) {
    printf(mode == MODE_CARSIM ? "mode: %s until power-off, restarting\n" : "mode: %s, restarting\n",
           mode_names[mode]);
    g_mode = mode;
    switch_and_restart();
}

void system_switch_cpu(cpu_speed_t cpu) {
    bus_stop();
    release_bus();
    if (!settings_save_cpu(cpu)) printf("settings: save failed\n");
    printf(g_cpu == cpu ? "cpu: %u MHz saved, restarting\n" : "cpu: %u MHz, restarting\n", cpu_mhz[g_cpu]);
    sleep_ms(20);  // let USB send the line
    restart();
}

void system_save_defaults(void) {
    bus_stop();
    release_bus();
    if (!settings_save_defaults()) printf("settings: save failed\n");
    printf("defaults: %srestarting\n", settings_unsaved() ? "" : "saved, ");
    sleep_ms(20);
    restart();
}

static void go_to_sleep(void) {
    bus_stop();
    release_bus();
    sleep_ms(10);
    while (bus_log_pending() && stdio_usb_connected()) {
        bus_print_log();
        watchdog_update();
    }
    printf("sleep: %s\n", bus_sleep_reason());
    gpio_put(PIN_CAR_SLP, 0);
    gpio_put(PIN_WHL_SLP, 0);

    // INH now floats and the LDO drops our supply. Only reached when powered over USB,
    // so keep taking commands: that's how settings are changed without 12 V.
    sleep_ms(50);
    while (gpio_get(PIN_CAR_RX) && gpio_get(PIN_WHL_RX)) {
        console_poll();
        led_poll();
        watchdog_update();
    }
    restart();  // still the same power-up
}

int main(void) {
    settings_load();
    // Before the UARTs and USB start. The SDK starts at 125 MHz; 48 MHz comes from the USB
    // PLL, so the system PLL goes off. Every delay here uses the timer, not the clock speed.
    if (g_cpu == CPU_48MHZ) set_sys_clock_48mhz();
    led_init();  // after the clock change: its bit timing is derived from clk_sys
    led_boot();
    init_pins();
    bus_init();
    modules_sync();
    stdio_init_all();
    watchdog_enable(WATCHDOG_MS, true);

    if (g_mode == MODE_NORMAL) start_bridge();
    else if (g_mode == MODE_CARSIM) carsim_start();
    bool core1_running = g_mode != MODE_PASSIVE;

    uint32_t last_heartbeat = g_bridge_heartbeat;
    for (;;) {
        if (bus_poll()) go_to_sleep();
        if (g_mode == MODE_CARSIM) carsim_tick();
        console_poll();
        led_poll();

        if (!core1_running || g_bridge_heartbeat != last_heartbeat) {
            last_heartbeat = g_bridge_heartbeat;
            watchdog_update();
        }
    }
}
