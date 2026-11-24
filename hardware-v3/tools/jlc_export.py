"""Write JLCPCB assembly files (fab/jlcpcb-bom.csv, fab/jlcpcb-cpl.csv) from netlist.py and the KiCad pos file."""
import csv
import os
from collections import defaultdict

from gen_sch import PROJECT
from netlist import PARTS

HW = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FAB = os.path.join(HW, "fab")

# Hand-soldered: the module on its two 1x9 through-hole headers.
NOT_ASSEMBLED = {"U1"}

# (MPN, LCSC #). Basic parts at JLCPCB: the passives and D4. Extended (set-up fee each): U2-U4, K1,
# L1, D1/D2, D5, TVS1, TH1 and J1/J2. Stock checked 2026-11-23.
MPN = {
    "U2": ("TJA1021TK/20/C,118", "C2999369"), "U3": ("TJA1021TK/20/C,118", "C2999369"),
    "U4": ("LMR16006YDDCR", "C290195"), "L1": ("SWPA4020S6R8MT", "C83425"),
    "K1": ("CPC1117NTR", "C150424"),
    "D1": ("RB160MM-60TR", "C323858"), "D2": ("RB160MM-60TR", "C323858"), "D5": ("B5819WS", "C22624"),
    "TVS1": ("SMF26A-E3-08", "C1973422"), "D4": ("1N4148WS", "C2128"),
    "R1": ("0603WAF1001T5E", "C21190"),
    "R2": ("0402WGF1003TCE", "C25741"), "R4": ("0402WGF1003TCE", "C25741"),
    "R3": ("0402WGF2002TCE", "C25765"), "R5": ("0402WGF3300TCE", "C25104"),
    "C1": ("CL31A106KBHNNNE", "C13585"), "C2": ("CC0603KRX7R9BB104", "C14663"),
    "C3": ("CC0603KRX7R9BB104", "C14663"), "C4": ("CL10B221KB8NNNC", "C1603"), "C5": ("CL10B102KB8NNNC", "C1588"),
    "C6": ("CL21A226MAQNNNE", "C45783"), "C7": ("CL05B104KO5NNNC", "C1525"), "C8": ("CL05B104KO5NNNC", "C1525"),
    "TH1": ("NCP15XH103F03RC", "C77131"), "R6": ("0402WGF1002TCE", "C25744"),
    "J1": ("SM04B-GHS-TB(LF)(SN)", "C189895"), "J2": ("SM05B-GHS-TB(LF)(SN)", "C189896"),
}

# JLCPCB's part models have a different zero orientation than these KiCad footprints. All three
# were checked in their placement viewer on 2026-11-23, top and bottom side. SOT-23-6 needs 270
# for their LMR16006 model, not the 180 of the usual tables.
JLC_ROT_OFFSET = {"SOP-4_3.8x4.1mm_P2.54mm": 270, "HVSON-8-1EP_3x3mm_P0.65mm_EP1.6x2.4mm": 270, "SOT-23-6": 270}


def jlc_rotation(ref):
    """Board orientation -> JLCPCB's. A bottom part is seen from below there: mirrored, so 180 - angle."""
    fp = PARTS[ref][2].split(":")[1]
    _x, _y, rot, side = PARTS[ref][5]
    offset = JLC_ROT_OFFSET.get(fp, 0)
    return (rot + offset) % 360 if side == "F" else (180 - rot + offset) % 360


def main():
    groups = defaultdict(list)
    for ref, (_lib, value, fp, _pins, _sch, _pcb) in PARTS.items():
        if ref in NOT_ASSEMBLED:
            continue
        groups[(value, fp.split(":")[1], *MPN[ref])].append(ref)

    with open(os.path.join(FAB, "jlcpcb-bom.csv"), "w", newline="", encoding="utf8") as f:
        w = csv.writer(f)
        w.writerow(["Comment", "Designator", "Footprint", "Manufacturer Part #", "LCSC Part #"])
        for (value, fp, mpn, lcsc), refs in sorted(groups.items(), key=lambda g: g[1][0]):
            comment = value if value.split(" ")[0] in mpn else f"{value} {mpn}"
            w.writerow([comment, ",".join(sorted(refs)), fp, mpn, lcsc])

    with open(os.path.join(FAB, PROJECT + "-pos.csv"), encoding="utf8") as src, \
            open(os.path.join(FAB, "jlcpcb-cpl.csv"), "w", newline="", encoding="utf8") as f:
        w = csv.writer(f)
        w.writerow(["Designator", "Mid X", "Mid Y", "Layer", "Rotation"])
        for row in csv.DictReader(src):
            if row["Ref"] in NOT_ASSEMBLED:
                continue
            w.writerow([row["Ref"], f"{float(row['PosX']):.3f}mm", f"{float(row['PosY']):.3f}mm",
                        "Top" if row["Side"] == "top" else "Bottom", f"{jlc_rotation(row['Ref']):g}"])


if __name__ == "__main__":
    main()
