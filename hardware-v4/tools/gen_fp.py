"""Generate lib/adapter.pretty: ESP32-S3-Zero.kicad_mod (Waveshare drawing: 18.0 x 23.5 mm, rows
15.24 mm apart, first pin 1.59 mm from the USB end; only the pins that land on the carrier get a
pad), a small two-pad solder jumper, and KiCad's VSON-8 with its pin-1 mark at the corner."""
import os
import re

from netlist import MODULE_PINS

PRETTY = os.path.join(os.path.dirname(__file__), "..", "lib", "adapter.pretty")
OUT = os.path.join(PRETTY, "ESP32-S3-Zero.kicad_mod")
JUMPER = "SolderJumper_Open_1.7x1.0mm"
KICAD_FP = os.environ.get("KICAD_FP", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\footprints")
VSON = "VSON-8-1EP_3x3mm_P0.65mm_EP1.65x2.4mm"
VSON_CORNER = VSON + "_Pin1Corner"
HOLE_X, PITCH, TOP_Y = 7.62, 2.54, -10.16
PAD_D, DRILL = 1.7, 1.0
W, H = 9.0, 11.75
SPACER = 1.27          # half the width of a pin header's plastic body
MODEL = "${KIPRJMOD}/lib/adapter.3dshapes/ESP32-S3-Zero_on_headers.wrl"  # tools/gen_3d.py


def pad_xy(num):
    left = num <= 9
    idx = (num - 1) if left else (num - 10)
    return (-HOLE_X if left else HOLE_X), TOP_Y + PITCH * idx


def main():
    rows = max((n - 1) % 9 for n in MODULE_PINS) + 1
    y_end = TOP_Y + PITCH * (rows - 1) + SPACER
    L = ['(footprint "ESP32-S3-Zero"', '\t(version 20241229)', '\t(generator "gen_fp_py")', '\t(layer "F.Cu")',
         f'\t(descr "Waveshare ESP32-S3-Zero on two 1x{rows} 2.54mm male headers, 2.5 mm above the board. '
         'The antenna end hangs over the board edge")',
         '\t(tags "ESP32-S3 Waveshare module")',
         '\t(property "Reference" "REF**" (at 0 -13.2 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))',
         '\t(property "Value" "ESP32-S3-Zero" (at 0 13.2 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))',
         '\t(attr through_hole)',
         f'\t(fp_rect (start {-W} {-H}) (end {W} {H}) (stroke (width 0.1) (type default)) (fill no) (layer "F.Fab"))']
    # Courtyard: the two header bodies only, so parts can sit under the module between them.
    for sign in (-1, 1):
        x0, x1 = sorted((sign * (HOLE_X - SPACER - 0.15), sign * (HOLE_X + SPACER)))
        L.append(f'\t(fp_rect (start {x0:.2f} {TOP_Y - SPACER:.2f}) (end {x1:.2f} {y_end:.2f}) '
                 '(stroke (width 0.05) (type default)) (fill no) (layer "F.CrtYd"))')
    for num in MODULE_PINS:
        x, y = pad_xy(num)
        shape = "rect" if num == 1 else "circle"
        L.append(f'\t(pad "{num}" thru_hole {shape} (at {x:.2f} {y:.2f}) (size {PAD_D} {PAD_D}) '
                 f'(drill {DRILL}) (layers "*.Cu" "*.Mask"))')
    L.append(f'\t(model "{MODEL}" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))')
    L.append(")")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(L) + "\n")
    jumper()
    vson_corner()


def jumper():
    """Two 0.7 x 1.0 mm pads 0.3 mm apart, no paste, one mask opening over both: a blob of solder closes it."""
    L = [f'(footprint "{JUMPER}"', '\t(version 20241229)', '\t(generator "gen_fp_py")', '\t(layer "F.Cu")',
         '\t(descr "Solder jumper, open, two 0.7 x 1.0 mm pads 0.3 mm apart")', '\t(tags "solder jumper open")',
         '\t(property "Reference" "REF**" (at 0 -1.4 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))',
         f'\t(property "Value" "{JUMPER}" (at 0 1.6 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))',
         '\t(attr smd allow_soldermask_bridges)',
         '\t(fp_rect (start -0.95 -0.6) (end 0.95 0.6) (stroke (width 0) (type default)) (fill yes) (layer "F.Mask"))',
         '\t(fp_rect (start -1.1 -0.75) (end 1.1 0.75) (stroke (width 0.05) (type default)) (fill no) (layer "F.CrtYd"))',
         '\t(fp_rect (start -0.85 -0.5) (end 0.85 0.5) (stroke (width 0.1) (type default)) (fill no) (layer "F.Fab"))']
    for num, x in (("1", -0.5), ("2", 0.5)):
        L.append(f'\t(pad "{num}" smd rect (at {x} 0) (size 0.7 1.0) (layers "F.Cu" "F.Mask"))')
    L.append(")")
    with open(os.path.join(PRETTY, JUMPER + ".kicad_mod"), "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(L) + "\n")


def vson_corner():
    """KiCad's VSON-8 with the pin-1 triangle moved 0.7 mm along the edge, to outside the corner:
    beside the pin it lands on the neighbours of U6 and U8."""
    with open(os.path.join(KICAD_FP, "Package_SON.pretty", VSON + ".kicad_mod"), encoding="utf8") as f:
        text = f.read()
    marks = [m for m in re.finditer(r"\t\(fp_poly\n.*?\n\t\)\n", text, re.S) if '(layer "F.SilkS")' in m.group(0)]
    assert len(marks) == 1, "expected one silkscreen polygon: the pin-1 mark"
    moved = re.sub(r"\(xy (\S+) (\S+)\)", lambda m: f"(xy {m.group(1)} {float(m.group(2)) - 0.7:g})", marks[0].group(0))
    text = text[:marks[0].start()] + moved + text[marks[0].end():]
    text = text.replace(f'(footprint "{VSON}"', f'(footprint "{VSON_CORNER}"', 1)
    with open(os.path.join(PRETTY, VSON_CORNER + ".kicad_mod"), "w", encoding="utf8", newline="\n") as f:
        f.write(text)


if __name__ == "__main__":
    main()
