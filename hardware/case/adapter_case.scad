// Two-part snap-fit case for the ID LIN light adapter rev A, with the RP2040-Zero soldered on
// its male headers.
// The base holds the board on a ledge; the lid clicks onto it with a ridge on its inner lip and
// presses the board edge down with six tabs. Plugs go into J1/J2 through notches in the base's
// right wall, the USB-C cable through a window split between the base and lid walls.
//
// Coordinates: x along the board (KiCad x - 100), y = 126.4 - KiCad y (USB-C end at +y),
// z = 0 at the bottom of the base. Part sizes come from adapter.kicad_pcb and KiCad's 3D models.
//
// part: "base" / "lid" (print orientation), "assembly", "exploded",
//       "check_base" / "check_lid" (must render empty: case overlapping the board, parts or plugs)
part = "assembly";

$fn = 32;

/* [Board and module] */
pcb_l = 53.3;
pcb_w = 26.4;
pcb_t = 1.6;
part_h = 4.25;        // tallest part on the board: the JST GH headers
header_spacer = 2.5;  // module standoff: plastic spacer of its male headers, soldered into the board
pin_tail = 2.0;       // header pins below the board, trimmed after soldering
module_t = 1.0;       // RP2040-Zero PCB
usb_h = 3.2;          // USB-C receptacle on top of the module
usb_x = 10.3;         // receptacle centre (module centre)

/* [Case] */
wall = 1.8;
floor_t = 1.6;
roof_t = 1.6;
gap = 0.3;            // board edge to wall
under = 3.0;          // floor to board bottom: room for the trimmed header pins
top_gap = 1.0;        // above the tallest parts
ledge = 0.8;          // board rests on this much of the wall-side ledge
lip_t = 1.0;
lip_h = 2.5;
lip_gap = 0.15;       // lip to base wall
ridge = 0.35;         // snap ridge on the lip (interference = ridge - lip_gap)
ridge_h = 1.0;
usb_w = 12.5;         // window for the USB-C plug's moulding
usb_hgt = 6.5;
r_out = 1.5;          // outer corner radius
explode = 15;
case_color = [0.13, 0.13, 0.13];  // black, opaque

in_l = pcb_l + 2 * gap;
in_w = pcb_w + 2 * gap;
out_l = in_l + 2 * wall;
out_w = in_w + 2 * wall;
x0 = -gap - wall;     // outer corner
y0 = -gap - wall;
z_bb = floor_t + under;              // board bottom
z_bt = z_bb + pcb_t;                 // board top
z_split = z_bt + part_h + top_gap;   // base rim = lid rim
mod_z = z_bt + header_spacer;
usb_zc = mod_z + module_t + usb_h / 2;
z_ceil = max(mod_z + module_t + usb_h + top_gap, usb_zc + usb_hgt / 2 + 0.4);
z_top = z_ceil + roof_t;
ridge_z = z_split - lip_h / 2;
usb_x0 = usb_x - usb_w / 2;
usb_x1 = usb_x + usb_w / 2;
usb_z0 = usb_zc - usb_hgt / 2;

// Part boxes in KiCad coordinates: [x0, x1, y0, y1, height] (pads and 3D body).
parts = [
    [120.55, 124.65, 123.40, 125.20, 1.60],  // C1
    [130.22, 132.67, 109.05, 110.00, 0.80],  // C2
    [125.47, 127.92, 123.83, 124.78, 0.80],  // C3
    [142.12, 143.07, 102.55, 105.00, 0.80],  // C4
    [142.12, 143.07, 119.68, 122.13, 0.80],  // C5
    [124.22, 125.17, 102.05, 104.50, 0.80],  // C6
    [130.25, 136.75, 113.85, 116.55, 2.22],  // D1
    [136.40, 140.60, 118.70, 120.30, 1.26],  // D4
    [147.40, 152.80, 100.78, 109.22, 4.25],  // J1
    [147.40, 152.80, 116.10, 125.80, 4.25],  // J2
    [138.03, 144.97, 112.36, 116.44, 2.10],  // K1
    [132.58, 135.03, 117.47, 118.42, 0.45],  // R1
    [130.18, 132.62, 104.83, 105.78, 0.45],  // R4
    [124.56, 127.01, 114.12, 115.07, 0.45],  // R5
    [130.15, 136.65, 122.95, 125.65, 2.22],  // TVS1
    [122.55, 129.45, 107.70, 112.61, 1.75],  // U2
    [122.68, 129.58, 117.32, 122.22, 1.75],  // U3
    [126.91, 128.89, 102.31, 104.46, 0.83],  // U4
];
J1 = parts[8];
J2 = parts[9];
function ky(y) = 126.4 - y;

// Connector notches in the right wall (case y), 0.5 mm around each header.
notches = [[ky(J2[3]) - 0.5, ky(J2[2]) + 0.5], [ky(J1[3]) - 0.5, ky(J1[2]) + 0.5]];

// Lip pieces that stay, per wall (case coordinates along that wall). Cut away along the
// module's edge, at the USB-C window and at the connectors.
lip_bottom = [[19.8, 46.8]];
lip_top = [[-gap, usb_x0 - 0.3], [usb_x1 + 0.3, 46.8]];
lip_left = [[-gap, pcb_w + gap]];
lip_right = [[notches[0][1], notches[1][0]]];

// Tabs from the lip down to the board top, on free strips along the board edge.
tabs_bottom = [[25.2, 29.6], [37, 45]];
tabs_top = [[0.6, 3.2], [34, 41]];
tabs_left = [[9, 17]];
tabs_right = [[11.5, 16]];

module rrect(l, w, r, h) {
    hull() for (x = [r, l - r], y = [r, w - r]) translate([x, y, 0]) cylinder(r = r, h = h);
}

// Band along the inside of the walls, from `o` outside the wall face to `d` inside it,
// limited to `spans`.
module band(side, spans, d, z0, z1, o = 0) {
    for (s = spans) {
        if (side == "bottom") translate([s[0], -gap - o, z0]) cube([s[1] - s[0], d + o, z1 - z0]);
        if (side == "top") translate([s[0], pcb_w + gap - d, z0]) cube([s[1] - s[0], d + o, z1 - z0]);
        if (side == "left") translate([-gap - o, s[0], z0]) cube([d + o, s[1] - s[0], z1 - z0]);
        if (side == "right") translate([pcb_l + gap - d, s[0], z0]) cube([d + o, s[1] - s[0], z1 - z0]);
    }
}

module lip_mask(z0, z1, d) {
    band("bottom", lip_bottom, d, z0, z1, 1);
    band("top", lip_top, d, z0, z1, 1);
    band("left", lip_left, d, z0, z1, 1);
    band("right", lip_right, d, z0, z1, 1);
}

module base() {
    difference() {
        translate([x0, y0, 0]) rrect(out_l, out_w, r_out, z_split);
        // Cavity above the ledge, and inside the ledge down to the floor.
        translate([-gap, -gap, z_bb]) cube([in_l, in_w, z_split]);
        translate([-gap + ledge, -gap + ledge, floor_t]) cube([in_l - 2 * ledge, in_w - 2 * ledge, z_split]);
        // Groove for the lid's snap ridge, all round.
        translate([-gap - 0.35, -gap - 0.35, ridge_z - ridge_h / 2 - 0.1])
            cube([in_l + 0.7, in_w + 0.7, ridge_h + 0.2]);
        // Lead-in chamfer on the rim.
        translate([0, 0, z_split - 0.6]) hull() {
            translate([-gap, -gap, 0]) cube([in_l, in_w, 0.01]);
            translate([-gap - 0.6, -gap - 0.6, 0.6]) cube([in_l + 1.2, in_w + 1.2, 0.01]);
        }
        // Plug notches for J1 and J2, open at the top.
        for (n = notches) translate([pcb_l, n[0], z_bt - 0.3]) cube([gap + wall + 1, n[1] - n[0], z_split]);
        // Lower half of the USB-C window, open at the top.
        translate([usb_x0, pcb_w, usb_z0]) cube([usb_w, gap + wall + 1, z_split]);
    }
}

module ridge_ring() {
    // Triangular ridge on the outside of the lip.
    o = lip_gap;
    difference() {
        hull() {
            translate([-gap + o - ridge, -gap + o - ridge, ridge_z - 0.01])
                cube([in_l - 2 * o + 2 * ridge, in_w - 2 * o + 2 * ridge, 0.02]);
            translate([-gap + o, -gap + o, ridge_z - ridge_h / 2])
                cube([in_l - 2 * o, in_w - 2 * o, ridge_h]);
        }
        translate([-gap + o + 0.01, -gap + o + 0.01, ridge_z - ridge_h])
            cube([in_l - 2 * o - 0.02, in_w - 2 * o - 0.02, 2 * ridge_h]);
    }
}

module lid() {
    root = 1.5;  // band inside the lid wall that carries the lip
    difference() {
        union() {
            difference() {
                translate([x0, y0, z_split]) rrect(out_l, out_w, r_out, z_top - z_split);
                translate([-gap, -gap, z_split - 0.01]) cube([in_l, in_w, z_ceil - z_split + 0.01]);
            }
            // Lip, its root and the ridge, kept only where they clear the parts.
            intersection() {
                union() {
                    translate([-gap + lip_gap, -gap + lip_gap, z_split - lip_h - 0.01])
                        cube([in_l - 2 * lip_gap, in_w - 2 * lip_gap, lip_h + 0.02]);
                    translate([-gap - 0.01, -gap - 0.01, z_split - 0.01]) cube([in_l + 0.02, in_w + 0.02, root]);
                    ridge_ring();
                }
                lip_mask(z_split - lip_h - 0.1, z_split + root, lip_gap + lip_t + 0.01);
            }
            // Hold-down tabs: end 0.1 mm above the board.
            intersection() {
                translate([-gap + lip_gap, -gap + lip_gap, z_bt + 0.1])
                    cube([in_l - 2 * lip_gap, in_w - 2 * lip_gap, z_split - z_bt]);
                union() {
                    band("bottom", tabs_bottom, lip_gap + lip_t, z_bt + 0.1, z_split + 0.1);
                    band("top", tabs_top, lip_gap + lip_t, z_bt + 0.1, z_split + 0.1);
                    band("left", tabs_left, lip_gap + lip_t, z_bt + 0.1, z_split + 0.1);
                    band("right", tabs_right, lip_gap + lip_t, z_bt + 0.1, z_split + 0.1);
                }
            }
        }
        // Inside of the lip, the root and the tabs.
        translate([-gap + lip_gap + lip_t, -gap + lip_gap + lip_t, z_bt])
            cube([in_l - 2 * (lip_gap + lip_t), in_w - 2 * (lip_gap + lip_t), z_split - z_bt + root + 0.01]);
        // Upper half of the USB-C window.
        translate([usb_x0, pcb_w, usb_z0]) cube([usb_w, gap + wall + 1, usb_hgt]);
        // Pry slots at the seam on both short ends.
        for (x = [x0 - 1, pcb_l + gap + wall - 0.8])
            translate([x, pcb_w / 2 - 5, z_split - 0.01]) cube([1.8, 10, 1.0]);
    }
}

// Board, module stack and plugs, for the fit checks.
module pcb_mock() {
    translate([0, 0, z_bb]) cube([pcb_l, pcb_w, pcb_t]);
    for (p = parts) translate([p[0] - 100, ky(p[3]), z_bt]) cube([p[1] - p[0], p[3] - p[2], p[4]]);
    for (sx = [1.41, 16.65]) {
        translate([sx, 0.37, z_bt]) cube([2.54, 22.86, header_spacer]);                  // header spacers
        translate([sx + 0.8, 0.9, z_bb - pin_tail]) cube([0.9, 21.8, pin_tail]);         // trimmed pins
        translate([sx + 0.95, 0.9, mod_z + module_t]) cube([0.64, 21.8, 2.0]);           // pin tips
    }
    translate([1.3, 0.05, mod_z]) cube([18, 23.5, module_t]);                              // RP2040-Zero
    translate([1.3, 0.05, mod_z + module_t]) cube([18, 16.5, 1.6]);                       // buttons, LED
    translate([usb_x - 4.47, 16.8, mod_z + module_t]) cube([8.94, 7.35, usb_h]);          // USB-C
}

module plugs_mock() {
    for (j = [J1, J2]) {
        translate([j[1] - 100 - 0.25, ky(j[3]) + 1.2, z_bt + 0.3]) cube([7.0, j[3] - j[2] - 2.4, 3.7]);
        translate([j[1] - 100 + 6.5, ky(j[3]) + 2.0, z_bt + 1.0]) cube([10, j[3] - j[2] - 4.0, 2.4]);
    }
    translate([usb_x - 4.2, 24.0, usb_zc - 1.3]) cube([8.4, 6.5, 2.6]);                   // plug shell
    translate([usb_x - 6.0, pcb_w - 1.5, usb_zc - 3.0]) cube([12.0, 20, 6.0]);           // moulding
}

echo(str("outside: ", out_l, " x ", out_w, " x ", z_top, " mm; base ", z_split, " mm, lid ", z_top - z_split, " mm"));

if (part == "base") color(case_color) base();
if (part == "lid") color(case_color) translate([0, 0, z_top]) rotate([180, 0, 0]) lid();
if (part == "assembly" || part == "exploded") {
    e = part == "exploded" ? explode : 0;
    color(case_color) base();
    color(case_color) translate([0, 0, e]) lid();
    color("DarkGreen") pcb_mock();
    color("Orange") plugs_mock();
}
if (part == "check_base") intersection() { base(); union() { pcb_mock(); plugs_mock(); } }
if (part == "check_lid") intersection() { lid(); union() { pcb_mock(); plugs_mock(); } }
