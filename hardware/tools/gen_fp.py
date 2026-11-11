"""Generate lib/adapter.pretty/RP2040-Zero.kicad_mod (Waveshare drawing: 18.0 x 23.5 mm, rows 15.24 mm apart)."""
import os

from netlist import ZERO_PINS

OUT = os.path.join(os.path.dirname(__file__), "..", "lib", "adapter.pretty", "RP2040-Zero.kicad_mod")
HOLE_X, PITCH, TOP_Y = 7.62, 2.54, -10.16
PAD_D, DRILL = 1.7, 1.0
W, H = 9.0, 11.75
MODEL = "${KIPRJMOD}/lib/adapter.3dshapes/RP2040-Zero_on_headers.wrl"  # tools/gen_3d.py


def main():
    L = ['(footprint "RP2040-Zero"', '\t(version 20241229)', '\t(generator "gen_fp_py")', '\t(layer "F.Cu")',
         '\t(descr "Waveshare RP2040-Zero soldered on two 1x9 2.54mm male headers. Side rows only, GP9-GP13 omitted")',
         '\t(tags "RP2040 Waveshare module pin socket")',
         '\t(property "Reference" "REF**" (at 0 -13.2 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))',
         '\t(property "Value" "RP2040-Zero" (at 0 13.2 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))',
         '\t(attr through_hole)',
         f'\t(fp_rect (start {-W} {-H}) (end {W} {H}) (stroke (width 0.1) (type default)) (fill no) (layer "F.Fab"))',
         f'\t(fp_rect (start -9.9 -12.3) (end 9.9 12.1) (stroke (width 0.05) (type default)) (fill no) (layer "F.CrtYd"))',
         f'\t(fp_line (start -6.6 {-H - 0.12}) (end 6.6 {-H - 0.12}) (stroke (width 0.12) (type default)) (layer "F.SilkS"))',
         f'\t(fp_line (start -6.6 {H + 0.12}) (end 6.6 {H + 0.12}) (stroke (width 0.12) (type default)) (layer "F.SilkS"))',
         '\t(fp_text user "USB-C" (at 0 -9.8 0) (layer "F.SilkS") (effects (font (size 0.8 0.8) (thickness 0.12))))',
         '\t(fp_circle (center -5.9 -10.16) (end -5.7 -10.16) (stroke (width 0.12) (type default)) (fill yes) (layer "F.SilkS"))']
    for num in ZERO_PINS:
        left = num <= 9
        idx = (num - 1) if left else (num - 10)
        sign = -1 if left else 1
        y = TOP_Y + PITCH * idx
        shape = "rect" if num == 1 else "circle"
        L.append(f'\t(pad "{num}" thru_hole {shape} (at {sign * HOLE_X:.2f} {y:.2f}) (size {PAD_D} {PAD_D}) '
                 f'(drill {DRILL}) (layers "*.Cu" "*.Mask"))')
    L.append(f'\t(model "{MODEL}" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))')
    L.append(")")
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
