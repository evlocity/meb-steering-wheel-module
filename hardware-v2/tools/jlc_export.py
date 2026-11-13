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

# (MPN, LCSC #), the same parts as hardware v1. Passives, SS14 and 1N4148W are JLCPCB basic parts;
# U2-U4, K1, TVS1 and J1/J2 are extended (setup fee each). Stock checked 2026-11-04.
MPN = {
    "U2": ("TJA1021T/20/CM,118", "C128810"), "U3": ("TJA1021T/20/CM,118", "C128810"),
    "U4": ("TPS7B8150QDRVRQ1", "C2876221"), "K1": ("CPC1117NTR", "C150424"),
    "D1": ("SS14", "C2480"), "TVS1": ("SMAJ26A-13-F", "C134975"),
    "D4": ("1N4148W", "C81598"),
    "R1": ("0603WAF1001T5E", "C21190"),
    "R4": ("0603WAF1003T5E", "C25803"), "R5": ("0603WAF3300T5E", "C23138"),
    "C1": ("CL31A106KBHNNNE", "C13585"), "C2": ("CC0603KRX7R9BB104", "C14663"),
    "C3": ("CC0603KRX7R9BB104", "C14663"), "C4": ("CL10B221KB8NNNC", "C1603"), "C5": ("CL10B102KB8NNNC", "C1588"),
    "C6": ("CL10A225KO8NNNC", "C23630"),
    "J1": ("SM04B-GHS-TB(LF)(SN)", "C189895"), "J2": ("SM05B-GHS-TB(LF)(SN)", "C189896"),
}

# JLCPCB's part models have a different zero orientation than these KiCad footprints
# (pin 1 checked in their placement viewer for v1).
JLC_ROT_OFFSET = {"SOIC-8_3.9x4.9mm_P1.27mm": 270, "SOP-4_3.8x4.1mm_P2.54mm": 270}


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
            rot = (float(row["Rot"]) + JLC_ROT_OFFSET.get(PARTS[row["Ref"]][2].split(":")[1], 0)) % 360
            w.writerow([row["Ref"], f"{float(row['PosX']):.3f}mm", f"{float(row['PosY']):.3f}mm",
                        "Top" if row["Side"] == "top" else "Bottom", f"{rot:g}"])


if __name__ == "__main__":
    main()
