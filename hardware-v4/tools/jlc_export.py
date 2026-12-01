"""Write JLCPCB assembly files (fab/jlcpcb-bom.csv, fab/jlcpcb-cpl.csv) from netlist.py and the KiCad pos file."""
import csv
import os
from collections import defaultdict

from gen_sch import PROJECT
from netlist import PARTS

HW = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FAB = os.path.join(HW, "fab")

# Not placed by JLCPCB: the module (hand-soldered on its two 1x9 headers) and the two solder jumpers.
NOT_ASSEMBLED = {"U1", "JP1", "JP2"}

# (MPN, LCSC #): references. Basic parts at JLCPCB: the passives and D4. Extended (set-up fee each):
# U2-U8, K1-K3, Y1, L1, D1/D2, D5, TVS1, TH1 and J1/J2. Stock checked 2026-11-24.
PART = {
    ("TJA1021TK/20/C,118", "C2999369"): "U2 U3",
    ("LMR16006YDDCR", "C290195"): "U4",
    ("MCP2518FDT-E/QBB", "C621395"): "U5 U7",
    ("TCAN3413DRBR", "C22445415"): "U6 U8",
    ("OT201640MJBA4SL", "C669085"): "Y1",
    ("SWPA4020S6R8MT", "C83425"): "L1",
    ("CPC1117NTR", "C150424"): "K1",
    ("GAQY412RS", "C42463226"): "K2 K3",
    ("RB160MM-60TR", "C323858"): "D1 D2",
    ("B5819WS", "C22624"): "D5",
    ("SMF26A-E3-08", "C1973422"): "TVS1",
    ("1N4148WS", "C2128"): "D4",
    ("0603WAF1001T5E", "C21190"): "R1",
    ("0402WGF1003TCE", "C25741"): "R2 R4 R10",
    ("0402WGF2002TCE", "C25765"): "R3",
    ("0402WGF3300TCE", "C25104"): "R5",
    ("0402WGF1002TCE", "C25744"): "R6",
    ("0402WGF2200TCE", "C25091"): "R8 R9",
    ("0402WGF1200TCE", "C25079"): "R11 R12",
    ("CL31A106KBHNNNE", "C13585"): "C1",
    ("CC0603KRX7R9BB104", "C14663"): "C2 C3",
    ("CL10B221KB8NNNC", "C1603"): "C4",
    ("CL10B102KB8NNNC", "C1588"): "C5",
    ("CL21A226MAQNNNE", "C45783"): "C6",
    ("CL05B104KO5NNNC", "C1525"): "C7 C8 C9 C10 C11 C12 C13",
    ("NCP15XH103F03RC", "C77131"): "TH1",
    ("SM06B-GHS-TB(LF)(SN)", "C133065"): "J1 J2",
}
MPN = {ref: part for part, refs in PART.items() for ref in refs.split()}

# JLCPCB's part models have a different zero orientation than these KiCad footprints. The first
# three were checked in their placement viewer for rev C (2026-11-23, top and bottom side); SOT-23-6
# needs 270 for their LMR16006 model, not the 180 of the usual tables. The VSON-8 and DFN-14 values
# follow from JLCPCB's footprint drawings, which are turned the same way as the HVSON-8 one; the
# SO-4 relay, the oscillator and the connectors are drawn as in KiCad (0). Check these in the
# placement viewer when ordering.
JLC_ROT_OFFSET = {"SOP-4_3.8x4.1mm_P2.54mm": 270, "HVSON-8-1EP_3x3mm_P0.65mm_EP1.6x2.4mm": 270, "SOT-23-6": 270,
                  "VSON-8-1EP_3x3mm_P0.65mm_EP1.65x2.4mm_Pin1Corner": 270,
                  "DFN-14-1EP_3x4.5mm_P0.65mm_EP1.65x4.25mm": 270}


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
        groups[(fp.split(":")[1], *MPN[ref])].append((ref, value))

    with open(os.path.join(FAB, "jlcpcb-bom.csv"), "w", newline="", encoding="utf8") as f:
        w = csv.writer(f)
        w.writerow(["Comment", "Designator", "Footprint", "Manufacturer Part #", "LCSC Part #"])
        for (fp, mpn, lcsc), items in sorted(groups.items(), key=lambda g: g[1][0][0]):
            values = {value for _ref, value in items}
            value = values.pop() if len(values) == 1 else ""   # J1 and J2: one part, two names
            comment = mpn if not value else value if value.split(" ")[0] in mpn else f"{value} {mpn}"
            w.writerow([comment, ",".join(sorted(ref for ref, _value in items)), fp, mpn, lcsc])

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
