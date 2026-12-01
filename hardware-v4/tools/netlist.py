"""Single source of truth for the adapter, hardware v4 (rev D, ESP32 with CAN FD): parts, pin->net map,
schematic and board placement. Rev D is rev C (hardware-v3/) plus a CAN FD man-in-the-middle: J1 and
J2 are 6-pin and carry CAN-L and CAN-H next to the four lines of rev C. Each side has its own
MCP2518FD controller and TCAN3413 transceiver; two normally closed relays join the two halves while
the board is off or told to stay out. The board is 0.8 mm wider on the left and 1.2 mm on the
right, for the lines that pass the module's two pin rows, and 8.8 mm longer at the wheel end:
20.0 x 32.3 mm."""

# Board frame: x right, y down, seen from the top; the origin is the top left corner of the module
# (as on rev C), so the board starts at x = BOARD_X0. The module's USB-C end is at y = 0. ORIGIN
# is where the origin sits on the KiCad sheet.
ORIGIN = (100.0, 100.0)
BOARD_X0, BOARD_W, BOARD_H = -0.8, 20.0, 32.3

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
VSON8 = "adapter:VSON-8-1EP_3x3mm_P0.65mm_EP1.65x2.4mm_Pin1Corner"   # tools/gen_fp.py
DFN14 = "Package_DFN_QFN:DFN-14-1EP_3x4.5mm_P0.65mm_EP1.65x4.25mm"
OSC2016 = "Crystal:Crystal_SMD_2016-4Pin_2.0x1.6mm"
SO4 = "Package_SO:SO-4_4.4x3.9mm_P2.54mm"
JST6 = "Connector_JST:JST_GH_SM06B-GHS-TB_1x06-1MP_P1.25mm_Horizontal"
JUMPER = "adapter:SolderJumper_Open_1.7x1.0mm"

MCP2518 = "adapter:MCP2518FD"


def can_controller(side, cs):
    return {1: side + "_CTX", 2: side + "_CRX", 4: "CAN_INT", 6: "CAN_CLK", 7: "GND", 10: "CAN_SCK",
            11: "CAN_SDI", 12: "CAN_SDO", 13: cs, 14: "+3V3", 15: "GND"}


def can_transceiver(side):
    # STB tied low: always in normal mode. Whether the board sends is up to the controller.
    return {1: side + "_CTX", 2: "GND", 3: "+3V3", 4: side + "_CRX", 5: "+3V3", 6: "CANL_" + side,
            7: "CANH_" + side, 8: "GND", 9: "GND"}


# ref: (lib_id, value, footprint, {pin: net}, sch (x, y, rot), pcb (x, y, rot, side "F"/"B"))
# Unlisted pins are marked no-connect in the schematic.
PARTS = {
    # The seven LIN and bypass lines use the right pin row, GP13..GP7, in the order of the parts they
    # go to: no strapping pin and no UART0 pin among them, and all are high-impedance while the ESP32
    # boots. No pull-up resistors on CAR_RXD/WHL_RXD: the firmware enables the ESP32's internal ones.
    # The other seven pins carry the temperature line and the CAN side. TX is a chip select and RX
    # the interrupt input: the boot ROM's messages on TX do no harm on a chip select.
    "U1": ("adapter:ESP32-S3-Zero", "ESP32-S3-Zero", "adapter:ESP32-S3-Zero",
           {1: "+5V", 2: "GND", 3: "+3V3", 4: "CAN_BYP", 5: "TEMP",
            6: "CAN_SCK", 7: "CAN_SDI", 8: "CAN_SDO", 9: "CAN_CS_WHL", 10: "CAN_CS_CAR", 11: "CAN_INT",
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
    # Underneath, right below L1's output pad: J1's sixth pin took its place of rev C.
    "C6": ("Device:C", "22u", "Capacitor_SMD:C_0805_2012Metric", {1: "+4V6", 2: "GND"},
           (187.96, 215.9, 0), (12.5, 7.5, 180, "B")),
    # 0.765 V x (1 + 100k/20k) = 4.6 V: below any USB host's 5 V, so with USB plugged in the host
    # feeds the module and nothing flows back into it.
    "R2": ("Device:R", "100k", R0402, {1: "+4V6", 2: "FB"},
           (200.66, 210.82, 0), (3.9, 5.3, 0, "F")),
    "R3": ("Device:R", "20k", R0402, {1: "FB", 2: "GND"},
           (200.66, 226.06, 0), (3.9, 6.4, 180, "F")),
    # Keeps USB power out of the converter and the 12 V side when the module is on USB alone.
    "D5": ("Device:D_Schottky", "B5819WS", "Diode_SMD:D_SOD-323", {1: "+5V", 2: "+4V6"},
           (215.9, 205.74, 0), (3.9, 2.3, 270, "F")),
    "R4": ("Device:R", "100k", R0402, {1: "INH_CAR", 2: "GND"},
           (106.68, 220.98, 0), (12.3, 11.3, 0, "F")),
    "K1": ("Relay_SolidState:CPC1117N", "CPC1117N", "Package_SO:SOP-4_3.8x4.1mm_P2.54mm",
           {1: "BYPASS_A", 2: "GND", 3: "LIN_WHL", 4: "LIN_CAR"},
           (243.84, 99.06, 0), (11.125, 11.4, 180, "B")),
    "D1": ("Device:D_Schottky", "RB160MM-60", SOD123F, {1: "VBAT", 2: "KL30"},
           (55.88, 205.74, 0), (3.5, 14.3, 270, "B")),
    "TVS1": ("Diode:SMF26A", "SMF26A", "Diode_SMD:D_SMF", {1: "VBAT", 2: "GND"},
             (91.44, 213.36, 90), (3.5, 9.6, 90, "B")),
    "D4": ("Diode:1N4148WS", "1N4148WS", "Diode_SMD:D_SOD-323", {1: "LIN_WHL", 2: "TERM"},
           (195.58, 160.02, 0), (6.6, 16.18, 180, "F")),
    "R1": ("Device:R", "1k", R0603, {1: "INH_WHL", 2: "TERM"},
           (170.18, 160.02, 90), (6.375, 17.9, 180, "F")),
    "R5": ("Device:R", "330", R0402, {1: "BYPASS_LED", 2: "BYPASS_A"},
           (208.28, 96.52, 90), (18.38, 14.0, 90, "F")),
    "C1": ("Device:C", "10u 50V", "Capacitor_SMD:C_1206_3216Metric", {1: "VBAT", 2: "GND"},
           (76.2, 213.36, 0), (6.6, 7.05, 270, "F")),
    # On the top, below U2: C6 has its place of rev C on the bottom.
    "C2": ("Device:C", "100n", C0603, {1: "VBAT", 2: "GND"},
           (170.18, 45.72, 0), (11.9, 12.6, 0, "F")),
    "C3": ("Device:C", "100n", C0603, {1: "VBAT", 2: "GND"},
           (170.18, 111.76, 0), (12.25, 15.55, 0, "B")),
    "C4": ("Device:C", "220p", C0603, {1: "LIN_CAR", 2: "GND"},
           (185.42, 71.12, 0), (9.2, 7.25, 0, "B")),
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
    # JST GH (1.25 mm, latching), side entry, under the board at its two short ends. Both are 6-pin:
    # SIG, KL30, LIN, GND as on rev C, then CAN-L and CAN-H. The six lines keep their order from one
    # connector to the other, so J2 counts the other way round.
    "J1": ("Connector_Generic:Conn_01x06", "CAR (clock spring side)", JST6,
           {1: "SIG", 2: "KL30", 3: "LIN_CAR", 4: "GND", 5: "CANL_CAR", 6: "CANH_CAR"},
           (281.94, 63.5, 180), (9.0, 3.2, 0, "B")),
    "J2": ("Connector_Generic:Conn_01x06", "WHEEL (J453 buttons)", JST6,
           {1: "CANH_WHL", 2: "CANL_WHL", 3: "GND", 4: "LIN_WHL", 5: "KL30", 6: "SIG"},
           (281.94, 127.0, 180), (9.0, 29.1, 180, "B")),

    # --- CAN FD. One controller and one transceiver per side, both controllers on one SPI bus and one
    # --- 40 MHz clock. Their interrupt outputs share a line: the firmware sets them to open drain.
    "U5": (MCP2518, "MCP2518FD", DFN14, can_controller("CAR", "CAN_CS_CAR"),
           (335.28, 55.88, 0), (15.7, 27.2, 270, "F")),
    "U6": ("adapter:TCAN3413", "TCAN3413", VSON8, can_transceiver("CAR"),
           (386.08, 55.88, 0), (13.4, 20.6, 270, "F")),
    "U7": (MCP2518, "MCP2518FD", DFN14, can_controller("WHL", "CAN_CS_WHL"),
           (335.28, 119.38, 0), (4.25, 26.5, 180, "F")),
    "U8": ("adapter:TCAN3413", "TCAN3413", VSON8, can_transceiver("WHL"),
           (386.08, 119.38, 0), (11.2, 26.4, 270, "F")),
    # 40 MHz clock into both OSC1 pins. Enable pin tied high.
    "Y1": ("Oscillator:ASE-xxxMHz", "40MHz", OSC2016, {1: "+3V3", 2: "GND", 3: "CAN_CLK", 4: "+3V3"},
           (335.28, 170.18, 0), (16.6, 26.6, 180, "B")),
    # Normally closed: with no LED current the two CAN halves are one bus again. One line each.
    # R8/R9 give each LED about 7 mA from GP1, the forward current in the relay's listing.
    "K2": ("adapter:GAQY412RS", "GAQY412RS", SO4,
           {1: "CAN_BYP", 2: "BYP_L", 3: "CANL_CAR", 4: "CANL_WHL"},
           (386.08, 165.1, 0), (7.1, 19.15, 0, "B")),
    "K3": ("adapter:GAQY412RS", "GAQY412RS", SO4,
           {1: "CAN_BYP", 2: "BYP_H", 3: "CANH_CAR", 4: "CANH_WHL"},
           (386.08, 185.42, 0), (7.1, 23.62, 0, "B")),
    "R8": ("Device:R", "220", R0402, {1: "BYP_L", 2: "GND"},
           (353.06, 165.1, 90), (4.35, 18.9, 270, "F")),
    "R9": ("Device:R", "220", R0402, {1: "BYP_H", 2: "GND"},
           (353.06, 185.42, 90), (4.35, 21.3, 90, "F")),
    # Keeps U7 deselected while the ESP32 boots. U5's chip select is TX, which idles high.
    "R10": ("Device:R", "100k", R0402, {1: "CAN_CS_WHL", 2: "+3V3"},
            (396.24, 208.28, 0), (2.0, 25.5, 270, "B")),
    # Bus termination for each half, off until its solder jumper is closed.
    "R11": ("Device:R", "120", R0402, {1: "CANH_CAR", 2: "TERM_CAR"},
            (332.74, 205.74, 90), (12.25, 22.15, 90, "B")),
    "JP1": ("Jumper:SolderJumper_2_Open", "CAR 120R", JUMPER, {1: "TERM_CAR", 2: "CANL_CAR"},
            (368.3, 205.74, 0), (12.25, 20.05, 90, "B")),
    "R12": ("Device:R", "120", R0402, {1: "CANH_WHL", 2: "TERM_WHL"},
            (332.74, 220.98, 90), (12.125, 30.2, 270, "F")),
    "JP2": ("Jumper:SolderJumper_2_Open", "WHEEL 120R", JUMPER, {1: "TERM_WHL", 2: "CANL_WHL"},
            (368.3, 220.98, 0), (10.875, 30.4, 90, "F")),
    "C9": ("Device:C", "100n 16V", C0402, {1: "+3V3", 2: "GND"},
           (322.58, 236.22, 0), (18.35, 30.4, 270, "F")),
    "C10": ("Device:C", "100n 16V", C0402, {1: "+3V3", 2: "GND"},
            (335.28, 236.22, 0), (3.3, 29.52, 0, "F")),
    "C11": ("Device:C", "100n 16V", C0402, {1: "+3V3", 2: "GND"},
            (347.98, 236.22, 0), (14.1, 18.45, 0, "B")),
    "C12": ("Device:C", "100n 16V", C0402, {1: "+3V3", 2: "GND"},
            (360.68, 236.22, 0), (11.355, 23.75, 0, "F")),
    "C13": ("Device:C", "100n 16V", C0402, {1: "+3V3", 2: "GND"},
            (373.38, 236.22, 0), (16.6, 28.45, 180, "B")),
}

# Nets that need a PWR_FLAG because only passive parts feed them.
PWR_FLAGS = {"#FLG01": ("VBAT", (71.12, 193.04)), "#FLG02": ("GND", (78.74, 228.6)),
             "#FLG03": ("KL30", (43.18, 193.04)), "#FLG04": ("+5V", (228.6, 193.04))}

BOARD = (ORIGIN[0] + BOARD_X0, ORIGIN[1], ORIGIN[0] + BOARD_X0 + BOARD_W, ORIGIN[1] + BOARD_H)  # on the sheet

TEXT_NOTES = [
    ((20.32, 238.76), "LIN light-frame adapter for MQB buttons in VW ID.3/ID.4, hardware v4 (ESP32, CAN FD). See README.md."),
    ((20.32, 243.84), "U2 = car side (slave), U3 = wheel side (master: R1/D4 termination switched by INH)."),
    ((20.32, 248.92), "K1 is normally closed: unpowered adapter = LIN_CAR and LIN_WHL joined (buttons work, unlit)."),
    ((20.32, 254.0), "U4 makes 4.6 V for the module's 5V pin and only runs while U2's INH is high: asleep, the ESP32 has no power."),
    ((20.32, 259.08), "J1158 (hands-on detection) is fed from J453's 3-pin connector, so it sits on LIN_WHL."),
    ((20.32, 264.16), "Hardware type D. USB and 12 V may be connected together: D5 keeps USB power out of U4, and 4.6 V stays below USB's 5 V."),
    ((20.32, 269.24), "TH1 (10k NTC, B 3380) reads the board temperature under the middle of the module: 1.65 V on GP2 at 25 C, 0.42 V at 85 C."),
    ((20.32, 274.32), "CAN FD: U5/U6 = car side, U7/U8 = wheel side. SPI: SCK GP3, SDI GP4, SDO GP5; CS wheel GP6, CS car TX (GP43); INT RX (GP44), open drain, both controllers."),
    ((20.32, 279.4), "K2 and K3 are normally closed: car and wheel CAN are one bus until GP1 is high. With no CAN wires on J1/J2 the rest works as on rev C. JP1/JP2 closed = 120 ohm on that half."),
]
