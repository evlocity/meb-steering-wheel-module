cmake_minimum_required(VERSION 3.13)

set(PICO_BOARD waveshare_rp2040_zero)
if(NOT PICO_SDK_PATH)
    set(PICO_SDK_PATH $ENV{PICO_SDK_PATH})
endif()
include(${PICO_SDK_PATH}/pico_sdk_init.cmake)

project(lin_light_bridge C CXX ASM)
set(CMAKE_C_STANDARD 11)
pico_sdk_init()

add_executable(lin_light_bridge
    src/main.c
    src/bridge.c
    src/bus.c
    src/carsim.c
    src/console.c
    src/settings.c
    src/modules.c
    src/modules/backlight.c
)
target_include_directories(lin_light_bridge PRIVATE src)
target_link_libraries(lin_light_bridge
    pico_stdlib
    pico_multicore
    hardware_flash
    hardware_uart
    hardware_watchdog
)
# Never let a stalled USB host block the main loop long enough to trip the watchdog.
target_compile_definitions(lin_light_bridge PRIVATE PICO_STDIO_USB_STDOUT_TIMEOUT_US=2000)
pico_enable_stdio_usb(lin_light_bridge 1)
pico_enable_stdio_uart(lin_light_bridge 0)
pico_add_extra_outputs(lin_light_bridge)
