"""Single source of truth for the adapter, hardware v3 (rev C, ESP32): parts, pin->net map, schematic
and board placement. The LIN circuit is the one of v1/v2 (hardware/, hardware-v2/). Different: a
Waveshare ESP32-S3-Zero instead of the RP2040-Zero, a step-down converter instead of the linear
regulator (the ESP32's radio draws too much for that), smaller packages, a 4-layer board with parts
on both sides. The module sits over the board; a 6.4 mm strip past its far end carries the two
connectors on the top side. Side by side they need 20.4 mm, so the board is 1.2 mm wider than the
module on each side: 20.4 x 29.9 mm."""

# Board frame: x right, y down, seen from the top; the origin is the top left corner of the module,
# so the board starts at x = BOARD_X0. The module's USB-C end is at y = 0. ORIGIN is where the
# origin sits on the KiCad sheet.
ORIGIN = (100.0, 100.0)
MODULE_W, MODULE_H = 18.0, 23.5
BOARD_X0, BOARD_W, BOARD_H = -1.2, 20.4, 29.9

# ESP32-S3-Zero side pins: left column 1..9 (top->bottom), right column 10..18; TX and RX are
# GP43 and GP44. The pads on the module's underside (GP14-GP18, GP38-GP42, GP45) are not used.
MODULE_PINS = {
    1: ("5V", "power_in"), 2: ("GND", "power_in"), 3: ("3V3", "power_out"),
    4: ("GP1", "bidirectional"), 5: ("GP2", "bidirectional"), 6: ("GP3", "bidirectional"),
    7: ("GP4", "bidirectional"), 8: ("GP5", "bidirectional"), 9: ("GP6", "bidirectional"),
    10: ("TX", "bidirectional"), 11: ("RX", "bidirectional"),
    12: ("GP13", "bidirectional"), 13: ("GP12", "bidirectional"), 14: ("GP11", "bidirectional"),
    15: ("GP10", "bidirectional"), 16: ("GP9", "bidirectional"), 17: ("GP8", "bidirectional"),
    18: ("GP7", "bidirectional"),
}

SOD123F = "Diode_SMD:D_SOD-123F"
C0603, R0603 = "Capacitor_SMD:C_0603_1608Metric", "Resistor_SMD:R_0603_1608Metric"
C0402, R0402 = "Capacitor_SMD:C_0402_1005Metric", "Resistor_SMD:R_0402_1005Metric"
HVSON8 = "Package_SON:HVSON-8-1EP_3x3mm_P0.65mm_EP1.6x2.4mm"

# ref: (lib_id, value, footprint, {pin: net}, sch (x, y, rot), pcb (x, y, rot, side "F"/"B"))
# Unlisted pins are marked no-connect in the schematic.
PARTS = {
    # All seven lines use the right pin row, GP13..GP7, in the order of the parts they go to: no
    # strapping pin and no UART0 pin among them, and all are high-impedance while the ESP32 boots.
    # No pull-up resistors on CAR_RXD/WHL_RXD: the firmware enables the ESP32's internal ones.
    "U1": ("adapter:ESP32-S3-Zero", "ESP32-S3-Zero", "adapter:ESP32-S3-Zero",
           {1: "+5V", 2: "GND", 3: "+3V3", 5: "TEMP",
            12: "CAR_TXD", 13: "CAR_SLP", 14: "CAR_RXD",
            15: "WHL_TXD", 16: "WHL_SLP", 17: "WHL_RXD", 18: "BYPASS_LED"},
           (63.5, 101.6, 0), (9.0, 11.75, 0, "F")),
    # WAKE_N tied to VBAT: unused local wake, as the TJA1021 datasheet recommends.
    "U2": ("Interface_CAN_LIN:TJA1021xTK", "TJA1021TK/20", HVSON8,
           {1: "CAR_RXD", 2: "CAR_SLP", 3: "VBAT", 4: "CAR_TXD", 5: "GND", 6: "LIN_CAR", 7: "VBAT", 8: "INH_CAR",
            9: "GND"},
           (137.16, 60.96, 0), (12.5, 8.885, 180, "F")),
    "U3": ("Interface_CAN_LIN:TJA1021xTK", "TJA1021TK/20", HVSON8,
           {1: "WHL_RXD", 2: "WHL_SLP", 3: "VBAT", 4: "WHL_TXD", 5: "GND", 6: "LIN_WHL", 7: "VBAT", 8: "INH_WHL",
            9: "GND"},
           (137.16, 127.0, 0), (12.5, 16.505, 180, "F")),
    # 12 V -> 4.6 V, 2.1 MHz. SHDN from the car-side INH only: asleep, K1 joins both LIN halves, so a
    # wake-up from either side always reaches U2. R4 beats the pin's own 1 uA pull-up.
    "U4": ("Regulator_Switching:LMR16006YQ", "LMR16006Y", "Package_TO_SOT_SMD:SOT-23-6",
           {1: "BOOT", 2: "GND", 3: "FB", 4: "INH_CAR", 5: "VBAT", 6: "SW"},
           (132.08, 210.82, 0), (7.2, 2.6, 270, "F")),
    "L1": ("Device:L", "6u8", "Inductor_SMD:L_Sunlord_SWPA4020S", {1: "SW", 2: "+4V6"},
           (172.72, 210.82, 90), (12.8, 4.65, 270, "F")),
    "D2": ("Device:D_Schottky", "RB160MM-60", SOD123F, {1: "SW", 2: "GND"},
           (160.02, 220.98, 270), (9.0, 6.95, 270, "F")),
    "C7": ("Device:C", "100n 16V", C0402, {1: "BOOT", 2: "SW"},
           (157.48, 200.66, 90), (9.5, 2.6, 270, "F")),
    "C6": ("Device:C", "22u", "Capacitor_SMD:C_0805_2012Metric", {1: "+4V6", 2: "GND"},
           (187.96, 215.9, 0), (13.6, 4.4, 90, "B")),
    # 0.765 V x (1 + 100k/20k) = 4.6 V: below any USB host's 5 V, so with USB plugged in the host
    # feeds the module and nothing flows back into it.
    "R2": ("Device:R", "100k", R0402, {1: "+4V6", 2: "FB"},
           (200.66, 210.82, 0), (3.9, 5.3, 0, "F")),
    "R3": ("Device:R", "20k", R0402, {1: "FB", 2: "GND"},
           (200.66, 223.52, 0), (3.9, 6.4, 180, "F")),
    # Keeps USB power out of the converter and the 12 V side when the module is on USB alone.
    "D5": ("Device:D_Schottky", "B5819WS", "Diode_SMD:D_SOD-323", {1: "+5V", 2: "+4V6"},
           (215.9, 205.74, 0), (3.9, 2.3, 270, "F")),
    "R4": ("Device:R", "100k", R0402, {1: "INH_CAR", 2: "GND"},
           (106.68, 220.98, 0), (12.3, 11.3, 0, "F")),
    # K1, R5, D1, TVS1 and C4 sit on the bottom of the connector strip: D1 and TVS1 under J2, the
    # others under J1.
    "K1": ("Relay_SolidState:CPC1117N", "CPC1117N", "Package_SO:SOP-4_3.8x4.1mm_P2.54mm",
           {1: "BYPASS_A", 2: "GND", 3: "LIN_WHL", 4: "LIN_CAR"},
           (243.84, 99.06, 0), (14.4, 27.5, 180, "B")),
    "D1": ("Device:D_Schottky", "RB160MM-60", SOD123F, {1: "VBAT", 2: "KL30"},
           (55.88, 205.74, 0), (7.3, 24.9, 180, "B")),
    "TVS1": ("Diode:SMF26A", "SMF26A", "Diode_SMD:D_SMF", {1: "VBAT", 2: "GND"},
             (91.44, 213.36, 90), (7.25, 27.6, 180, "B")),
    "D4": ("Diode:1N4148WS", "1N4148WS", "Diode_SMD:D_SOD-323", {1: "LIN_WHL", 2: "TERM"},
           (195.58, 160.02, 0), (6.6, 16.18, 180, "F")),
    "R1": ("Device:R", "1k", R0603, {1: "INH_WHL", 2: "TERM"},
           (170.18, 160.02, 90), (6.375, 17.9, 180, "F")),
    "R5": ("Device:R", "330", R0402, {1: "BYPASS_LED", 2: "BYPASS_A"},
           (208.28, 96.52, 90), (17.85, 24.5, 180, "B")),
    "C1": ("Device:C", "10u 50V", "Capacitor_SMD:C_1206_3216Metric", {1: "VBAT", 2: "GND"},
           (76.2, 213.36, 0), (6.6, 7.05, 270, "F")),
    "C2": ("Device:C", "100n", C0603, {1: "VBAT", 2: "GND"},
           (170.18, 45.72, 0), (12.25, 7.9, 0, "B")),
    "C3": ("Device:C", "100n", C0603, {1: "VBAT", 2: "GND"},
           (170.18, 111.76, 0), (12.25, 15.55, 0, "B")),
    "C4": ("Device:C", "220p", C0603, {1: "LIN_CAR", 2: "GND"},
           (185.42, 71.12, 0), (15.35, 24.4, 0, "B")),
    "C5": ("Device:C", "1n", C0603, {1: "LIN_WHL", 2: "GND"},
           (185.42, 137.16, 0), (9.0, 15.405, 90, "F")),
    # Board temperature on GP2 (ADC1): 3V3 - R6 - TEMP - TH1 - GND, so hot reads low, where the ADC is
    # most exact. TH1 sits mid-board under the module; its GND pad goes to the plane through C5's via.
    "TH1": ("Device:Thermistor_NTC", "10k NTC", R0402, {1: "TEMP", 2: "GND"},
            (40.64, 157.48, 0), (9.0, 12.25, 270, "F")),
    "R6": ("Device:R", "10k", R0402, {1: "+3V3", 2: "TEMP"},
           (40.64, 137.16, 0), (3.4, 10.2, 270, "F")),
    "C8": ("Device:C", "100n 16V", C0402, {1: "TEMP", 2: "GND"},
           (53.34, 157.48, 0), (8.0, 12.22, 270, "F")),
    # JST GH (1.25 mm, latching), side entry, on the top past the module's far end, both opening to
    # that edge: J2 on the left, J1 on the right, so SIG and KL30 of the two face each other.
    # 4 vs 5 pins so the plugs can't be swapped. Same pins as on v1/v2: an existing harness fits.
    "J1": ("Connector_Generic:Conn_01x04", "CAR (clock spring side)",
           "Connector_JST:JST_GH_SM04B-GHS-TB_1x04-1MP_P1.25mm_Horizontal",
           {1: "SIG", 2: "KL30", 3: "LIN_CAR", 4: "GND"},
           (292.1, 63.5, 180), (14.4, 26.7, 0, "F")),
    "J2": ("Connector_Generic:Conn_01x05", "WHEEL (J453 buttons)",
           "Connector_JST:JST_GH_SM05B-GHS-TB_1x05-1MP_P1.25mm_Horizontal",
           {2: "GND", 3: "LIN_WHL", 4: "KL30", 5: "SIG"},
           (292.1, 127.0, 180), (4.2, 26.7, 0, "F")),
}

# Nets that need a PWR_FLAG because only passive parts feed them.
PWR_FLAGS = {"#FLG01": ("VBAT", (71.12, 193.04)), "#FLG02": ("GND", (78.74, 228.6)),
             "#FLG03": ("KL30", (43.18, 193.04)), "#FLG04": ("+5V", (228.6, 193.04))}

# x0, y0, x1, y1 on the sheet
BOARD = (ORIGIN[0] + BOARD_X0, ORIGIN[1], ORIGIN[0] + BOARD_X0 + BOARD_W, ORIGIN[1] + BOARD_H)

TEXT_NOTES = [
    ((20.32, 251.46), "LIN light-frame adapter for MQB buttons in VW ID.3/ID.4, hardware v3 (ESP32). See README.md."),
    ((20.32, 256.54), "U2 = car side (slave), U3 = wheel side (master: R1/D4 termination switched by INH)."),
    ((20.32, 261.62), "K1 is normally closed: unpowered adapter = LIN_CAR and LIN_WHL joined (buttons work, unlit)."),
    ((20.32, 266.70), "U4 makes 4.6 V for the module's 5V pin and only runs while U2's INH is high: asleep, the ESP32 has no power."),
    ((20.32, 271.78), "J1158 (hands-on detection) is fed from J453's 3-pin connector, so it sits on LIN_WHL."),
    ((20.32, 276.86), "Hardware type C. USB and 12 V may be connected together: D5 keeps USB power out of U4, and 4.6 V stays below USB's 5 V."),
    ((20.32, 281.94), "TH1 (10k NTC, B 3380) reads the board temperature under the middle of the module: 1.65 V on GP2 at 25 C, 0.42 V at 85 C."),
]
