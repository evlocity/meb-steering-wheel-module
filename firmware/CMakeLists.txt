cmake_minimum_required(VERSION 3.13)

set(PICO_BOARD waveshare_rp2040_zero)
if(NOT PICO_SDK_PATH)
    set(PICO_SDK_PATH $ENV{PICO_SDK_PATH})
endif()
include(${PICO_SDK_PATH}/pico_sdk_init.cmake)

project(lin_light_bridge C CXX ASM)
set(CMAKE_C_STANDARD 11)
pico_sdk_init()

# Raise BUILD_NUMBER by one for every new firmware version.
file(STRINGS ${CMAKE_CURRENT_LIST_DIR}/BUILD_NUMBER FW_BUILD LIMIT_COUNT 1)
if(NOT FW_BUILD MATCHES "^[0-9]+$")
    message(FATAL_ERROR "BUILD_NUMBER must hold a whole number, not '${FW_BUILD}'")
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${CMAKE_CURRENT_LIST_DIR}/BUILD_NUMBER)
message(STATUS "Firmware build ${FW_BUILD}")

add_executable(lin_light_bridge
    src/main.c
    src/board.c
    src/bridge.c
    src/bus.c
    src/carsim.c
    src/console.c
    src/led.c
    src/settings.c
    src/modules.c
    src/modules/backlight.c
    src/modules/buttons.c
)
target_include_directories(lin_light_bridge PRIVATE src)
target_link_libraries(lin_light_bridge
    pico_stdlib
    pico_multicore
    hardware_flash
    hardware_pio
    hardware_uart
    hardware_watchdog
)
# Never let a stalled USB host block the main loop long enough to trip the watchdog.
target_compile_definitions(lin_light_bridge PRIVATE PICO_STDIO_USB_STDOUT_TIMEOUT_US=2000)
target_compile_definitions(lin_light_bridge PRIVATE FW_BUILD=${FW_BUILD})
pico_set_program_version(lin_light_bridge "build ${FW_BUILD}")
pico_enable_stdio_usb(lin_light_bridge 1)
pico_enable_stdio_uart(lin_light_bridge 0)
pico_add_extra_outputs(lin_light_bridge)
