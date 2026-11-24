"""Generate lib/adapter.pretty/ESP32-S3-Zero.kicad_mod (Waveshare drawing: 18.0 x 23.5 mm, rows 15.24 mm
apart, first pin 1.59 mm from the USB end). Only the pins that land on the carrier get a pad."""
import os

from netlist import MODULE_PINS

OUT = os.path.join(os.path.dirname(__file__), "..", "lib", "adapter.pretty", "ESP32-S3-Zero.kicad_mod")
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


if __name__ == "__main__":
    main()
