"""Single source of truth for the adapter: parts, pin->net map, schematic and board placement.
The PCB positions match the hand-routed adapter.kicad_pcb."""

# RP2040-Zero pads used by the custom symbol/footprint: left column 1..9 (top->bottom),
# right column 10..18 (GP0..GP8). Bottom-row castellations (GP9..GP13) are not used.
ZERO_PINS = {
    1: ("5V", "power_in"), 2: ("GND", "power_in"), 3: ("3V3", "power_out"),
    4: ("GP29", "bidirectional"), 5: ("GP28", "bidirectional"), 6: ("GP27", "bidirectional"),
    7: ("GP26", "bidirectional"), 8: ("GP15", "bidirectional"), 9: ("GP14", "bidirectional"),
    **{10 + i: (f"GP{i}", "bidirectional") for i in range(9)},
}

# ref: (lib_id, value, footprint, {pin: net}, sch (x, y, rot), pcb (x, y, rot))
# Unlisted pins are marked no-connect in the schematic.
PARTS = {
    "U1": ("adapter:RP2040-Zero", "RP2040-Zero", "adapter:RP2040-Zero",
           # GP order matches the TJA1021 pin order so everything routes on the top layer.
           # No pull-up resistors on CAR_RXD/WHL_RXD: the firmware enables the RP2040's internal
           # ones, so 3V3 stays unconnected.
           {1: "+5V", 2: "GND",
            11: "CAR_RXD", 12: "CAR_SLP", 13: "CAR_TXD", 14: "BYPASS_LED",
            15: "WHL_RXD", 16: "WHL_SLP", 17: "WHL_TXD"},
           (63.5, 101.6, 0), (110.3, 114.6, 0)),
    # WAKE_N tied to VBAT: unused local wake, as the TJA1021 datasheet recommends.
    "U2": ("Interface_CAN_LIN:TJA1021xT", "TJA1021T/20", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm",
           {1: "CAR_RXD", 2: "CAR_SLP", 3: "VBAT", 4: "CAR_TXD", 5: "GND", 6: "LIN_CAR", 7: "VBAT", 8: "INH_CAR"},
           (137.16, 60.96, 0), (126.0, 110.155, 0)),
    "U3": ("Interface_CAN_LIN:TJA1021xT", "TJA1021T/20", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm",
           {1: "WHL_RXD", 2: "WHL_SLP", 3: "VBAT", 4: "WHL_TXD", 5: "GND", 6: "LIN_WHL", 7: "VBAT", 8: "INH_WHL"},
           (137.16, 127.0, 0), (126.1286, 119.7656, 0)),
    # EN from the car-side INH only: asleep, K1 joins both LIN halves, so a wake-up from
    # either side always reaches U2.
    "U4": ("Regulator_Linear:TPS7B8150DRV", "TPS7B8150-Q1",
           "Package_SON:WSON-6-1EP_2x2mm_P0.65mm_EP1x1.6mm",
           {1: "VBAT", 2: "INH_CAR", 3: "GND", 4: "GND", 6: "+5V", 7: "GND"},
           (132.08, 210.82, 0), (127.9, 103.3875, 90)),
    "K1": ("Relay_SolidState:CPC1117N", "CPC1117N", "Package_SO:SOP-4_3.8x4.1mm_P2.54mm",
           {1: "BYPASS_A", 2: "GND", 3: "LIN_WHL", 4: "LIN_CAR"},
           (243.84, 99.06, 0), (141.5, 114.4, 0)),
    "D1": ("Diode:SS14", "SS14", "Diode_SMD:D_SMA", {1: "VBAT", 2: "KL30"},
           (55.88, 205.74, 0), (133.5, 115.2, 0)),
    "TVS1": ("Diode:SMAJ26A", "SMAJ26A", "Diode_SMD:D_SMA", {1: "VBAT", 2: "GND"},
             (91.44, 213.36, 90), (133.4, 124.3, 0)),
    "D4": ("Diode:1N4148W", "1N4148W", "Diode_SMD:D_SOD-123", {1: "LIN_WHL", 2: "TERM"},
           (195.58, 160.02, 0), (138.5, 119.5, 0)),
    "R1": ("Device:R", "1k", "Resistor_SMD:R_0603_1608Metric", {1: "INH_WHL", 2: "TERM"},
           (170.18, 160.02, 90), (133.8048, 117.9443, 0)),
    "R4": ("Device:R", "100k", "Resistor_SMD:R_0603_1608Metric", {1: "INH_CAR", 2: "GND"},
           (170.18, 213.36, 0), (131.4, 105.3, 0)),
    "R5": ("Device:R", "330", "Resistor_SMD:R_0603_1608Metric", {1: "BYPASS_LED", 2: "BYPASS_A"},
           (208.28, 96.52, 90), (125.7863, 114.5938, 0)),
    "C1": ("Device:C", "10u 50V", "Capacitor_SMD:C_1206_3216Metric", {1: "VBAT", 2: "GND"},
           (78.74, 213.36, 0), (122.6, 124.3, 0)),
    "C2": ("Device:C", "100n", "Capacitor_SMD:C_0603_1608Metric", {1: "VBAT", 2: "GND"},
           (170.18, 45.72, 0), (131.448, 109.5244, 0)),
    "C3": ("Device:C", "100n", "Capacitor_SMD:C_0603_1608Metric", {1: "VBAT", 2: "GND"},
           (170.18, 111.76, 0), (126.7, 124.3, 0)),
    "C4": ("Device:C", "220p", "Capacitor_SMD:C_0603_1608Metric", {1: "LIN_CAR", 2: "GND"},
           (185.42, 71.12, 0), (142.6, 103.775, 90)),
    "C5": ("Device:C", "1n", "Capacitor_SMD:C_0603_1608Metric", {1: "LIN_WHL", 2: "GND"},
           (185.42, 137.16, 0), (142.5978, 120.9028, 270)),
    "C6": ("Device:C", "2u2", "Capacitor_SMD:C_0603_1608Metric", {1: "+5V", 2: "GND"},
           (157.48, 213.36, 0), (124.7, 103.275, 270)),
    # JST GH (1.25 mm, latching), side entry at the board edge; 4 vs 5 pins so the plugs can't be
    # swapped. Pin order mirrors between J1 and J2 so the pass-through nets nest on one layer.
    "J1": ("Connector_Generic:Conn_01x04", "CAR (clock spring side)",
           "Connector_JST:JST_GH_SM04B-GHS-TB_1x04-1MP_P1.25mm_Horizontal",
           {1: "SIG", 2: "KL30", 3: "LIN_CAR", 4: "GND"},
           (292.1, 63.5, 180), (150.1, 105.0, 90)),
    "J2": ("Connector_Generic:Conn_01x05", "WHEEL (J453 buttons)",
           "Connector_JST:JST_GH_SM05B-GHS-TB_1x05-1MP_P1.25mm_Horizontal",
           {2: "GND", 3: "LIN_WHL", 4: "KL30", 5: "SIG"},
           (292.1, 127.0, 180), (150.1, 120.95, 90)),
}

# Nets that need a PWR_FLAG because only passive parts feed them.
PWR_FLAGS = {"#FLG01": ("VBAT", (71.12, 193.04)), "#FLG02": ("GND", (78.74, 228.6)), "#FLG03": ("KL30", (43.18, 193.04))}

BOARD = (100.0, 100.0, 153.3, 126.4)  # x0, y0, x1, y1 in mm

TEXT_NOTES = [
    ((20.32, 251.46), "LIN light-frame adapter for MQB buttons in VW ID.3/ID.4. See README.md."),
    ((20.32, 256.54), "U2 = car side (slave), U3 = wheel side (master: R1/D4 termination switched by INH)."),
    ((20.32, 261.62), "K1 is normally closed: unpowered adapter = LIN_CAR and LIN_WHL joined (buttons work, unlit)."),
    ((20.32, 266.70), "U1 GP8 (pad 18) is the internal UART1 TX injection source: leave unconnected."),
    ((20.32, 271.78), "J1158 (hands-on detection) is fed from J453's 3-pin connector, so it sits on LIN_WHL."),
]
