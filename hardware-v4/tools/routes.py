"""Tracks and vias of the v4 board, in the board frame of netlist.py (mm, origin top left, seen from
the top). Layers: F top, P the inner power layer (In2), B bottom; In1 is the GND plane. Pad
positions come from the board, so a part that moves a little takes its trace ends along; the points
in between are written out, and gen_pcb.py's DRC run tells when they no longer fit."""
import math

W, WP = 0.25, 0.5      # signal / power track width, mm
CH = 0.3               # default 45-degree corner, leg length


def chamfer(pts, default=CH):
    """Orthogonal polyline -> the same line with each right-angle corner cut at 45 degrees.
    A point may carry its own leg length as a third value (0 keeps the corner square)."""
    out = [pts[0][:2]]
    prev_c = 0.0
    for i in range(1, len(pts) - 1):
        (ax, ay), (bx, by), (cx, cy) = pts[i - 1][:2], pts[i][:2], pts[i + 1][:2]
        c = pts[i][2] if len(pts[i]) > 2 else default
        la, lb = math.dist((ax, ay), (bx, by)), math.dist((bx, by), (cx, cy))
        square = abs((bx - ax) * (cx - bx) + (by - ay) * (cy - by)) < 1e-9 and la > 1e-9 and lb > 1e-9
        if not square or c <= 0:
            out.append((bx, by))
            prev_c = 0.0
            continue
        if la < prev_c + c - 1e-9 or lb < c - 1e-9:
            raise ValueError(f"corner at {bx:.3f},{by:.3f} has no room for a {c} mm chamfer")
        out.append((bx - (bx - ax) / la * c, by - (by - ay) / la * c))
        out.append((bx + (cx - bx) / lb * c, by + (cy - by) / lb * c))
        prev_c = c
    out.append(pts[-1][:2])
    return out


def split(tracks, stops):
    """Polylines -> single segments, cut wherever a pad, via or other track end of the same net lies
    on them, so every junction is a shared end point. stops: (net, layer, (x, y))."""
    segs = [(net, layer, w, a, b) for net, layer, w, pts in tracks for a, b in zip(pts, pts[1:])
            if math.dist(a, b) > 1e-6]
    ends = {}
    for net, layer, _w, a, b in segs:
        ends.setdefault((net, layer), set()).update((a, b))
    for net, layer, p in stops:
        ends.setdefault((net, layer), set()).add(p)

    def inside(p, a, b):
        d = math.dist(a, b)
        t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / d
        off = abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d
        return off < 1e-6 and 1e-6 < t < d - 1e-6

    out = []
    for net, layer, w, a, b in segs:
        cuts = sorted((p for p in ends.get((net, layer), ()) if inside(p, a, b)), key=lambda p: math.dist(a, p))
        pts = [a] + cuts + [b]
        out += [(net, layer, w, [p, q]) for p, q in zip(pts, pts[1:])]
    return out


def build(pad, netpads=()):
    """pad(ref, number) -> (x, y) of the pad centre; netpads = every pad as (net, layer, (x, y)).
    Returns (tracks, vias): tracks as (net, layer, width, [(x, y), (x, y)]), vias as (net, x, y)."""
    T, V = [], []

    def run(net, pts, w=W, layer="F", ch=CH):
        T.append((net, layer, w, [(round(x, 4), round(y, 4)) for x, y in chamfer(pts, ch)]))

    def via(net, x, y):
        V.append((net, round(x, 4), round(y, 4)))
        return x, y

    def diag(a, b, first="h"):
        """a -> b as one straight leg and one 45-degree leg; first = which comes first."""
        (ax, ay), (bx, by) = a, b
        dx, dy = bx - ax, by - ay
        d = min(abs(dx), abs(dy))
        sx, sy = math.copysign(d, dx), math.copysign(d, dy)
        if first == "d":
            return [a, (ax + sx, ay + sy), b]
        return [a, (bx - sx, by - sy), b]

    # --- Module lines, top: out of the pin, one 45-degree leg, into the transceiver pin. The middle
    # --- line of each transceiver (SLP) is level with its module pin.
    for ref, (txd, slp, rxd) in (("U2", (12, 13, 14)), ("U3", (15, 16, 17))):
        net = "CAR" if ref == "U2" else "WHL"
        px, py = pad("U1", txd)
        ex, ey = pad(ref, 4)
        run(net + "_TXD", [(px, py), (px - 0.82, py), (px - 0.82 - (ey - py), ey), (ex, ey)], ch=0)
        run(net + "_SLP", [pad("U1", slp), pad(ref, 2)])
        px, py = pad("U1", rxd)
        ex, ey = pad(ref, 1)
        run(net + "_RXD", [(px, py), (px - 0.17, py), (px - 0.17 - (py - ey), ey), (ex, ey)], ch=0)

    # --- Transceivers: GND pin into the centre pad and down to the plane, WAKE_N to VBAT on the
    # --- power layer. U3's supply pin goes down to its capacitor on the bottom; U2's capacitor is
    # --- on the top, and U2's centre-pad via serves C6 underneath.
    for ref, cap in (("U2", "C6"), ("U3", "C3")):
        x, y = pad(ref, 5)
        ex, ey = pad(ref, 9)
        run("GND", [(x, y), (ex - 0.6, y)], w=0.3)
        v_ep = via("GND", ex, ey)
        cx, cy = pad(cap, 2)
        run("GND", [v_ep, (ex, cy + abs(cx - ex)), (cx, cy)], layer="B", ch=0)
        x, y = pad(ref, 3)
        run("VBAT", [(x, y), via("VBAT", x + 0.75, y)])
    x, y = pad("U2", 7)
    v_u2 = via("VBAT", 10.09, y + 0.29)
    run("VBAT", [(x, y), (10.09 + 0.29, y), v_u2], ch=0)
    c21, c22 = pad("C2", 1), pad("C2", 2)
    run("VBAT", diag(v_u2, c21), w=0.3, ch=0)
    x, y = pad("U3", 7)
    v_u3 = via("VBAT", 10.2, y + 0.22)
    run("VBAT", [(x, y), (10.2 + 0.22, y), v_u3], ch=0)
    cx, cy = pad("C3", 1)
    run("VBAT", [v_u3, (cx, v_u3[1] - (cx - 10.2)), (cx, cy)], layer="B", ch=0)

    # --- LIN: straight between each connector and the relay on the bottom; each transceiver joins
    # --- its half through a via next to its pin, the node capacitors sit on the lines.
    lin = pad("J1", 3)[0]
    run("LIN_CAR", [pad("J1", 3), pad("K1", 4)], layer="B")
    run("LIN_WHL", [pad("K1", 3), pad("J2", 4)], layer="B")
    for net, ref in (("LIN_CAR", "U2"), ("LIN_WHL", "U3")):
        x, y = pad(ref, 6)
        v = via(net, 10.09, y)
        run(net, [(x, y), v])
        run(net, [v, (lin, y)], layer="B")
    cx, cy = pad("C4", 1)
    run("LIN_CAR", [(lin, cy), (cx, cy)], layer="B")
    # Wheel side, top: C5 sits on the line, then the master termination INH -> R1 -> D4 -> LIN.
    x, y = pad("U3", 6)
    run("LIN_WHL", [(10.09, y), pad("D4", 1)])
    x, y = pad("C5", 2)
    v_mid = via("GND", x, 13.6)
    run("GND", [(x, y), v_mid], w=0.4)
    x, y = pad("U3", 8)
    r11 = pad("R1", 1)
    run("INH_WHL", [(x, y), (x, r11[1]), r11])
    run("TERM", [pad("R1", 2), pad("D4", 2)])

    # --- Board temperature, top: 3V3 down past the module pins to R6, TEMP from there to its pin and
    # --- to TH1 and C8 in the middle of the board. Both return to the plane through C5's via.
    p3, p5, r61, r62 = pad("U1", 3), pad("U1", 5), pad("R6", 1), pad("R6", 2)
    th1, th2, c81, c82 = pad("TH1", 1), pad("TH1", 2), pad("C8", 1), pad("C8", 2)
    xl = 2.75                                        # between the module pins and R3's GND trace
    run("+3V3", [p3, (xl, p3[1] + (xl - p3[0])), (xl, r61[1] - (r61[0] - xl)), r61], ch=0)
    run("TEMP", diag(r62, p5))
    run("TEMP", diag(r62, c81) + [th1])
    run("GND", [th2, v_mid], w=0.4)
    run("GND", diag(c82, v_mid))

    # --- Pass-through, bottom: SIG and KL30 straight from J1 to J2, under the bodies of the two CAN
    # --- relays. GND goes through the plane.
    run("SIG", [pad("J1", 1), pad("J2", 6)], layer="B")
    run("KL30", [pad("J1", 2), pad("J2", 5)], w=WP, layer="B")
    # KL30 to D1: SIG runs between them on the bottom, so across on the top.
    d12 = pad("D1", 2)
    v_k1, v_k2 = via("KL30", pad("J1", 2)[0], 14.6), via("KL30", 4.85, 16.75)
    run("KL30", [v_k1, (v_k2[0], v_k1[1]), v_k2], w=0.3)
    run("KL30", diag(v_k2, d12, first="d"), w=0.3, layer="B", ch=0)
    # VBAT: D1 to the TVS, and up to the power layer.
    t1, d11 = pad("TVS1", 1), pad("D1", 1)
    run("VBAT", [t1, d11], w=WP, layer="B")
    v_bat = via("VBAT", 4.9, 11.95)
    run("VBAT", [(t1[0], 11.95), v_bat], w=WP, layer="B")

    # --- GND vias of the bottom parts.
    j14, c42 = pad("J1", 4), pad("C4", 2)
    v = via("GND", 10.25, 6.45)                      # both clear of J1's CAN-L pin
    run("GND", [j14, (j14[0], c42[1] - (c42[0] - j14[0])), c42], w=0.4, layer="B", ch=0)
    run("GND", [(j14[0], v[1]), v], w=0.4, layer="B")
    run("GND", [(j14[0], 4.5), via("GND", 10.06, 4.5)], w=0.4, layer="B")   # second via: the wheel's return current
    # J2's ground: a via under the connector's body.
    x, y = pad("J2", 3)
    run("GND", [(x, y), (x, 28.125), via("GND", 9.0, 28.75)], w=0.3, layer="B", ch=0)
    # The LEDs of the two CAN relays: each cathode comes up through a via in its pad to its resistor
    # on the top; the two resistors share one ground via.
    k21, k22, k31, k32 = pad("K2", 1), pad("K2", 2), pad("K3", 1), pad("K3", 2)
    r81, r82, r91, r92 = pad("R8", 1), pad("R8", 2), pad("R9", 1), pad("R9", 2)
    for net, r, k in (("BYP_L", r81, k22), ("BYP_H", r91, k32)):
        v = via(net, r[0], k[1])
        run(net, [r, v])
        run(net, [v, k], layer="B")
    v_lg = via("GND", 5.2, r82[1])
    run("GND", [r82, v_lg])
    run("GND", [r92, (v_lg[0], r92[1], CH), v_lg], ch=0)
    x, y = pad("K1", 2)
    run("GND", [(x, y), via("GND", x, y + 0.93)], w=0.4, layer="B")
    v_gl = via("GND", 5.2, 8.525)                    # C1, D2, R3 on top; the TVS underneath
    x, y = pad("TVS1", 2)
    run("GND", [(x, y), (v_gl[0] - (v_gl[1] - y), y), v_gl], w=0.4, layer="B", ch=0)

    # --- Bypass relay LED: on the top, up the strip outside the right pin row, with R5 in it; back
    # --- in between GP13 and GP12, through a via and to the relay on the bottom as on rev C. The
    # --- bottom of the strip belongs to the CAN lines.
    p18, r51, r52, k11 = pad("U1", 18), pad("R5", 1), pad("R5", 2), pad("K1", 1)
    yg = (pad("U1", 12)[1] + pad("U1", 13)[1]) / 2
    v_by = via("BYPASS_A", 15.45, yg)
    run("BYPASS_LED", [p18, (r51[0], p18[1]), r51])
    run("BYPASS_A", [r52, (r52[0], yg), v_by])
    xb = 15.4                                        # clear of the module pins and the WAKE_N vias
    run("BYPASS_A", [v_by, (xb, yg + (v_by[0] - xb)), (xb, k11[1], CH), k11], layer="B", ch=0)

    # --- Step-down converter, top. The switching loop C1 - U4 - D2 stays on this side.
    vin, sw, boot, gnd, fb, shdn = (pad("U4", n) for n in (5, 6, 1, 2, 3, 4))
    c11, c12, d21, d22, l11, l12 = pad("C1", 1), pad("C1", 2), pad("D2", 1), pad("D2", 2), pad("L1", 1), pad("L1", 2)
    run("VBAT", [vin, (vin[0], c11[1])], w=WP)
    run("SW", [sw, (l11[0] - 2.2, sw[1]), (l11[0] - 2.2 + (sw[1] - l11[1]), l11[1]), (l11[0] - 1.3, l11[1])], w=WP, ch=0)
    run("SW", [pad("C7", 2), (pad("C7", 2)[0], sw[1])])
    run("SW", [d21, (d21[0], sw[1])], w=WP)
    run("BOOT", [boot, (boot[0], pad("C7", 1)[1]), pad("C7", 1)])
    run("GND", [gnd, via("GND", gnd[0], 2.5)], w=0.4)
    run("GND", [d22, (c12[0] + 0.175, d22[1]), c12], w=0.6, ch=0)
    run("GND", [c12, v_gl], w=WP)
    v_c1 = via("VBAT", 5.2, 6.25)
    run("VBAT", [v_c1, (v_c1[0] + (v_c1[1] - c11[1]), c11[1]), c11], w=WP, ch=0)
    # Output: a via in L1's output pad, to the power layer and to C6 right below on the bottom.
    # C6's ground pad shares U2's centre-pad via and J1's ground vias.
    c61, c62 = pad("C6", 1), pad("C6", 2)
    v_out = via("+4V6", 13.3, 6.55)
    run("+4V6", [v_out, (v_out[0], l12[1])], w=WP)
    run("+4V6", [v_out, (v_out[0], c61[1])], w=WP, layer="B")
    run("GND", [c62, (c42[0] + (c62[1] - c42[1]), c62[1]), c42], w=0.4, layer="B", ch=0)
    # Feedback divider and D5 in the left column; +4V6 arrives on the power layer.
    d51, d52, r21, r22, r31, r32 = pad("D5", 1), pad("D5", 2), pad("R2", 1), pad("R2", 2), pad("R3", 1), pad("R3", 2)
    v_in = via("+4V6", d52[0], 4.25)
    run("+4V6", [d52, v_in], w=0.4)
    run("+4V6", [v_in, (r21[0], v_in[1] + (v_in[0] - r21[0])), r21], ch=0)
    p1 = pad("U1", 1)
    run("+5V", [d51, (p1[0] + (p1[1] - d51[1]), d51[1]), p1], w=WP, ch=0)
    run("FB", [r22, r31])
    run("FB", [r22, (4.85, r22[1]), (4.85, fb[1]), fb])
    run("GND", [r32, (r32[0], v_gl[1] - (v_gl[0] - 1.185 - r32[0])), (v_gl[0] - 1.185, v_gl[1]), v_gl], ch=0)
    # Enable: from U2's INH on the power layer, around the right of the board. R4 holds it low.
    x, y = pad("U2", 8)
    v_ia = via("INH_CAR", x, 10.9)
    run("INH_CAR", [(x, y), v_ia])
    r41, r42 = pad("R4", 1), pad("R4", 2)
    run("INH_CAR", [v_ia, (v_ia[0] + (r41[1] - v_ia[1]), r41[1]), r41], ch=0)
    v_r4 = via("GND", 13.6, r42[1])
    run("GND", [r42, v_r4])
    run("GND", diag(c22, v_r4), w=0.3, ch=0)
    v_ib = via("INH_CAR", 5.5, 3.6)
    run("INH_CAR", [shdn, (shdn[0] - (shdn[1] - v_ib[1]), v_ib[1]), v_ib], ch=0)
    run("INH_CAR", [v_ia, (11.6, 10.35), (13.75, 10.35), (14.0, 10.1), (14.0, 3.95), (13.75, 3.7), (5.6, 3.7), v_ib],
        layer="P", ch=0)

    # --- Power layer: VBAT tree and the +4V6 link.
    run("VBAT", [v_bat, (4.3, 11.35), (4.3, 7.15), v_c1], w=WP, layer="P", ch=0)
    run("VBAT", [v_bat, (v_u2[0] - (v_bat[1] - v_u2[1]), v_bat[1]), v_u2], w=WP, layer="P", ch=0)
    run("VBAT", [v_bat, (4.9, 14.75), (4.9 + (v_u3[1] - 14.75), v_u3[1]), v_u3], w=WP, layer="P", ch=0)
    wk2, wk3 = (pad("U2", 3)[0] + 0.75, pad("U2", 3)[1]), (pad("U3", 3)[0] + 0.75, pad("U3", 3)[1])
    run("VBAT", [v_u3, (v_u3[0] + 0.25, 17.3), (wk3[0] - (17.3 - wk3[1]), 17.3), wk3], w=0.4, layer="P", ch=0)
    run("VBAT", [wk3, wk2], w=0.4, layer="P")
    yl = 5.45                                        # between J1's GND vias and C1's VBAT via
    run("+4V6", [v_out, (v_out[0] - (v_out[1] - yl), yl), (4.65, yl), (v_in[0], yl - (4.65 - v_in[0])), v_in],
        w=WP, layer="P", ch=0)

    # --- CAN bus, bottom. Car side: from J1 out between the module pins into the strip outside the
    # --- right pin row, down past GP7 and back in below it, CAN-L above CAN-H all the way so they
    # --- never cross. CAN-L goes up east of the termination parts to K2, CAN-H into K3 from below.
    WS = 0.2

    def gap(a, b):
        return (pad("U1", a)[1] + pad("U1", b)[1]) / 2

    j15, j16, j21, j22 = pad("J1", 5), pad("J1", 6), pad("J2", 1), pad("J2", 2)
    k23, k24, k33, k34 = pad("K2", 3), pad("K2", 4), pad("K3", 3), pad("K3", 4)
    jp11, jp12, r111, r112 = pad("JP1", 1), pad("JP1", 2), pad("R11", 1), pad("R11", 2)
    u66, u67 = pad("U6", 6), pad("U6", 7)
    xi, xo = 17.9, 18.35                             # the two lanes of the strip
    yn, ys = 23.2, 23.95                             # and their way back in, clear of each other's via
    yl1, xv = 6.25, u66[0]
    run("CANL_CAR", [j15, (j15[0], yl1, CH), (12.65, yl1), (12.65 + (yl1 - gap(11, 12)), gap(11, 12)),
                     (xi, gap(11, 12), CH), (xi, yn, CH), (xv, yn), (xv, jp12[1], CH), jp12],
        w=WS, layer="B", ch=0)
    run("CANL_CAR", [jp12, (11.5, jp12[1], CH), (11.5, k23[1], CH), k23], w=WS, layer="B", ch=0)
    yh1, xh = 4.9, 15.1
    run("CANH_CAR", [j16, (j16[0], yh1), (xh, yh1, CH), (xh, gap(10, 11) + 0.44), (xh + 0.44, gap(10, 11)),
                     (xo, gap(10, 11), CH), (xo, ys, CH), (10.6, ys, CH), (10.6, k33[1]), k33],
        w=WS, layer="B", ch=0)
    run("CANH_CAR", [k33, (r111[0] - (r111[1] - k33[1]), k33[1]), r111], w=WS, layer="B", ch=0)
    run("TERM_CAR", [jp11, r112], w=WS, layer="B")
    # The car-side transceiver on the top takes both lines through a via each.
    run("CANL_CAR", [u66, via("CANL_CAR", xv, yn)], w=WS)
    run("CANH_CAR", [u67, via("CANH_CAR", u67[0], ys)], w=WS)
    # Wheel side: CAN-L from K2 down the gap between the LIN line and the relay pads, CAN-H from K3.
    xc, yc = 8.9, 25.75
    yt = j22[1] - 0.85                               # upper end of J2's pins
    run("CANL_WHL", [k24, (xc, k24[1], CH), (xc, yc, CH), (j22[0] - (yt - yc), yc), (j22[0], yt), j22],
        w=WS, layer="B", ch=0)
    run("CANH_WHL", [k34, (11.9, k34[1]), (j21[0], k34[1] + (j21[0] - 11.9)), j21], w=WS, layer="B", ch=0)
    # Under J2's body both come up to the top side, for the wheel-side transceiver.
    run("CANL_WHL", [j22, via("CANL_WHL", j22[0], 28.75)], w=WS, layer="B")
    run("CANH_WHL", [j21, via("CANH_WHL", j21[0], 28.9)], w=WS, layer="B")

    # --- Power layer: the lines from TX and RX, down the same strip.
    p10, p11 = pad("U1", 10), pad("U1", 11)
    run("CAN_CS_CAR", [p10, (xo, p10[1], CH), (xo, 23.2)], w=WS, layer="P", ch=0)
    run("CAN_INT", [p11, (xi, p11[1], CH), (xi, 23.2)], w=WS, layer="P", ch=0)

    # --- Left pin row. On the power layer inside the row: 3V3, and CAN_BYP from GP1, which goes to
    # --- the bottom between GP5 and GP6 and from there to both LED anodes.
    p3, p4, p6, p7, p8, p9 = (pad("U1", n) for n in (3, 4, 6, 7, 8, 9))
    run("+3V3", [p3, (3.1, p3[1], CH), (3.1, 23.0)], w=0.3, layer="P", ch=0)
    yv = gap(8, 9)
    v_byp = via("CAN_BYP", 1.95, yv)
    run("CAN_BYP", [p4, (2.6, p4[1], CH), (2.6, yv - 0.65), v_byp], w=WS, layer="P", ch=0)
    xk = 2.65                                        # between the module pins and the relay pads
    run("CAN_BYP", [v_byp, (v_byp[0] + (yv - k21[1]), k21[1]), k21], w=WS, layer="B", ch=0)
    run("CAN_BYP", [(xk, k21[1]), (xk, k31[1], CH), k31], w=WS, layer="B", ch=0)

    # --- SPI to the wheel-side controller, top: down inside the pin row, round below GP6 and into
    # --- U7 from the left, each line on its own lane.
    sck7, sdi7, sdo7, cs7 = (pad("U7", n) for n in (10, 11, 12, 13))
    run("CAN_SCK", [p6, (3.4, p6[1] + (3.4 - p6[0])), (3.4, 23.95, CH), (1.9, 23.95, CH), (1.9, sck7[1], CH), sck7],
        w=WS, ch=0)
    run("CAN_SDI", [p7, (3.0, p7[1] + (3.0 - p7[0])), (3.0, 23.55, CH), (1.5, 23.55, CH), (1.5, sdi7[1], CH), sdi7],
        w=WS, ch=0)
    run("CAN_SDO", [p8, (2.6, p8[1], CH), (2.6, 23.15, CH), (1.1, 23.15, CH), (1.1, sdo7[1], CH), sdo7], w=WS, ch=0)
    run("CAN_CS_WHL", [p9, (0.7, p9[1] + (p9[0] - 0.7)), (0.7, cs7[1], CH), cs7], w=WS, ch=0)

    # --- SPI to the car-side controller: out to the strip left of the pin row (power layer, SDO on
    # --- the bottom), down past GP6 and along the wheel end to three vias below U5's pins.
    sck5, sdi5, sdo5 = pad("U5", 10), pad("U5", 11), pad("U5", 12)
    ya, yb, yc = 30.1, 30.8, 31.5
    v_sdo, v_sdi, v_sck = via("CAN_SDO", sdo5[0], ya), via("CAN_SDI", sdi5[0], yb), via("CAN_SCK", sck5[0], yc)
    run("CAN_SDO", [sdo5, v_sdo], w=WS)
    run("CAN_SDI", [sdi5, v_sdi], w=WS)
    run("CAN_SCK", [sck5, v_sck], w=WS)
    run("CAN_SCK", [p6, (-0.2, p6[1], CH), (-0.2, yc, CH), v_sck], w=WS, layer="P", ch=0)
    run("CAN_SDI", [p7, (0.2, p7[1], CH), (0.2, yb, CH), v_sdi], w=WS, layer="P", ch=0)
    v_s = via("CAN_SDO", 1.3, 28.6)
    run("CAN_SDO", [p8, (0.2, p8[1], CH), (0.2, v_s[1] - (v_s[0] - 0.2)), v_s], w=WS, layer="B", ch=0)
    run("CAN_SDO", [v_s, (v_s[0], ya - 0.3), (v_s[0] + 0.3, ya), v_sdo], w=WS, layer="P", ch=0)

    # --- Wheel-side controller U7 and transceiver U8, top. Receive goes straight across; transmit
    # --- dives under J2's body on the bottom and comes up beside U8's pin.
    vss7, osc7, int7, rx7, tx7, vdd7, ep7 = (pad("U7", n) for n in (7, 6, 4, 2, 1, 14, 15))
    txd8, gnd8, vcc8, rxd8, vio8, canl8, canh8, stb8, ep8 = (pad("U8", n) for n in range(1, 10))
    run("GND", [vss7, (ep7[0] + 0.6, vss7[1])], w=0.3)
    via("GND", ep7[0], 26.9)
    via("GND", ep7[0], 28.0)
    xr = rxd8[0] - 0.3
    run("WHL_CRX", [rx7, (xr - (rx7[1] - rxd8[1]), rx7[1]), (xr, rxd8[1]), rxd8], w=WS, ch=0)
    v_t1, v_t2 = via("WHL_CTX", 6.5, 28.9), via("WHL_CTX", 12.95, 25.1)
    run("WHL_CTX", diag(tx7, v_t1), w=WS, ch=0)
    yt, xt = 29.75, 12.9
    run("WHL_CTX", [v_t1, (v_t1[0], yt, CH), (xt, yt, CH), (xt, v_t2[1] + 0.05), v_t2], w=WS, layer="B", ch=0)
    run("WHL_CTX", [txd8, (v_t2[0] - 0.15, txd8[1]), v_t2], w=WS, ch=0)
    # U8: both CAN pins down to the vias under J2, ground pins into the centre pad.
    run("CANL_WHL", [canl8, (canl8[0], 28.75)], w=WS)
    run("CANH_WHL", [canh8, (canh8[0], 28.9 - (j21[0] - canh8[0])), (j21[0], 28.9)], w=WS, ch=0)
    run("GND", [stb8, (stb8[0], ep8[1] + 0.6)], w=0.3)
    run("GND", [gnd8, via("GND", gnd8[0], 25.75)], w=0.3)
    # U8's supply: C12 above its pins, fed from a via beside it; the logic supply pin from a via
    # under J2's body.
    c121, c122, c101, c102 = pad("C12", 1), pad("C12", 2), pad("C10", 1), pad("C10", 2)
    run("GND", [c122, (c122[0], gnd8[1] - 0.58 - (c122[0] - gnd8[0])), (gnd8[0], gnd8[1] - 0.58), gnd8], w=0.3, ch=0)
    run("+3V3", [c121, vcc8], w=0.3)
    v3a = via("+3V3", 9.95, 23.3)
    run("+3V3", diag(v3a, c121), w=0.3, ch=0)
    v3c = via("+3V3", 9.85, 29.05)
    run("+3V3", [vio8, (vio8[0], v3c[1] - (vio8[0] - v3c[0])), v3c], w=WS, ch=0)
    # U7's supply: C10 below the pin, its ground pad into the centre pad.
    v3u = via("+3V3", 2.15, 29.2)
    run("+3V3", [vdd7, (vdd7[0], c101[1])], w=0.3)
    run("+3V3", diag(v3u, c101, first="d"), w=0.3, ch=0)
    run("GND", [c102, (c102[0], ep7[1] + 2.0)], w=0.3)
    # The pull-up on U7's chip select sits under the board, below GP6.
    r101, r102 = pad("R10", 1), pad("R10", 2)
    run("CAN_CS_WHL", [p9, (p9[0], r101[1] - (r101[0] - p9[0])), r101], w=WS, layer="B", ch=0)
    run("+3V3", [r102, (r102[0], v3u[1] - (v3u[0] - r102[0])), v3u], w=WS, layer="B", ch=0)
    # Wheel-side termination: 120 ohm and an open solder jumper between the two vias under J2.
    r121, r122, jp21, jp22 = pad("R12", 1), pad("R12", 2), pad("JP2", 1), pad("JP2", 2)
    run("CANH_WHL", [(j21[0], 28.9), r121], w=WS)
    run("CANL_WHL", [(canl8[0], 28.75), jp22], w=WS)
    run("TERM_WHL", [r122, (r122[0] - (jp21[1] - r122[1]), jp21[1]), jp21], w=WS, ch=0)
    # 3V3 on the power layer: on from the lane inside the left pin row to the three vias so far.
    run("+3V3", [(3.1, 23.0), (3.1, v3u[1], CH), v3u], w=0.3, layer="P", ch=0)
    run("+3V3", [(3.1, v3a[1]), v3a], w=0.3, layer="P")
    run("+3V3", [v3a, (v3a[0], v3c[1] - (v3a[0] - v3c[0])), v3c], w=0.3, layer="P", ch=0)

    # --- Car-side transceiver U6, top, under the module's end: ground pins into the centre pad, the
    # --- logic supply from C12, the bus supply through a via above its pin, with C11 underneath.
    txd6, gnd6, vcc6, rxd6, vio6, stb6, ep6 = (pad("U6", n) for n in (1, 2, 3, 4, 5, 8, 9))
    tx5, rx5, int5, osc5, vss5, cs5, vdd5, ep5 = (pad("U5", n) for n in (1, 2, 4, 6, 7, 13, 14, 15))
    c111, c112, c91, c92 = pad("C11", 1), pad("C11", 2), pad("C9", 1), pad("C9", 2)
    run("GND", [gnd6, (gnd6[0], ep6[1] - 0.6)], w=0.3)
    run("GND", [stb6, (stb6[0], ep6[1] + 0.6)], w=0.3)
    v_e6 = via("GND", 13.75, ep6[1])
    run("+3V3", [vio6, (vio6[0], 23.0, CH), (c121[0], 23.0, CH), c121], ch=0)
    v3b = via("+3V3", vcc6[0], 18.45)
    run("+3V3", [vcc6, v3b], w=0.3)
    run("+3V3", [v3b, c111], w=0.3, layer="B")
    run("GND", [c112, (c112[0], v_e6[1] - (c112[0] - v_e6[0])), v_e6], w=0.3, layer="B", ch=0)
    run("+3V3", [(3.1, 18.55), (10.2, 18.55), (10.55, 18.9), (v3b[0] - 0.45, 18.9), v3b], w=0.25, layer="P", ch=0)
    # Transmit: down the east side of U6 and along below the last module pin to U5.
    xl, yl = 14.95, 23.1
    run("CAR_CTX", [txd6, (xl, txd6[1], CH), (xl, yl, CH), (tx5[0], yl, CH), tx5], w=WS, ch=0)
    # Receive: on the power layer, north of U6 and down between U6 and the pin row.
    v_r1, v_r2 = via("CAR_CRX", 12.2, 18.25), via("CAR_CRX", rx5[0], 24.6)
    run("CAR_CRX", diag(rxd6, v_r1), w=WS, ch=0)
    run("CAR_CRX", [v_r1, (12.65, 17.8), (15.15, 17.8, CH), (15.15, 23.5), (15.75, 24.1), (16.5, 24.1), v_r2],
        w=WS, layer="P", ch=0)
    run("CAR_CRX", [rx5, v_r2], w=WS)

    # --- Interrupt and clock, shared by both controllers. From U7 up on the top to a via each between
    # --- the relay pads, across on the power layer, down between U6 and the pin row to a via above
    # --- U5's pin. The interrupt line from RX joins under U5; the oscillator sits under U5.
    v_i1, v_i2 = via("CAN_INT", 9.55, 21.38), via("CAN_INT", int5[0], 24.85)
    run("CAN_INT", [int7, (7.0, int7[1], CH), (7.0, v_i1[1], CH), v_i1], w=WS, ch=0)
    run("CAN_INT", [v_i1, (14.75, v_i1[1], CH), (14.75, 24.2), (15.4, 24.85), v_i2], w=WS, layer="P", ch=0)
    run("CAN_INT", [int5, v_i2], w=WS)
    run("CAN_INT", [(xi, 23.2), (xi, 26.3, CH), (int5[0], 26.3, CH), v_i2], w=WS, layer="P", ch=0)
    v_c1, v_c2 = via("CAN_CLK", 9.55, 19.3), via("CAN_CLK", osc5[0], 24.85)
    run("CAN_CLK", [osc7, (6.6, osc7[1], CH), (6.6, v_c1[1], CH), v_c1], w=WS, ch=0)
    run("CAN_CLK", [v_c1, (9.2, 19.3), (8.9, 19.6), (8.9, 21.7), (9.2, 22.0), (14.35, 22.0, CH), (14.35, 24.8), v_c2],
        w=WS, layer="P", ch=0)
    run("CAN_CLK", [osc5, v_c2], w=WS)
    y11, y12, y13, y14 = (pad("Y1", n) for n in (1, 2, 3, 4))
    run("CAN_CLK", [v_c2, (v_c2[0] + (y13[1] - v_c2[1]), y13[1]), y13], w=WS, layer="B", ch=0)

    # --- Car-side controller U5: ground, chip select from TX on the power layer, and the supply of
    # --- this corner, which comes along the wheel end on the power layer. No pull-up on this chip
    # --- select: TX idles high from reset on.
    c131, c132 = pad("C13", 1), pad("C13", 2)
    run("GND", [vss5, (vss5[0], ep5[1] - 0.7)], w=0.3)
    via("GND", 14.3, ep5[1])
    v_gy = via("GND", y12[0], y12[1])
    run("GND", [y12, (y12[0], c132[1] - (c132[0] - y12[0])), c132], w=0.3, layer="B", ch=0)
    v_cs = via("CAN_CS_CAR", cs5[0] + 0.05, 30.6)
    run("CAN_CS_CAR", [cs5, (cs5[0], v_cs[1] - 0.05), v_cs], w=WS, ch=0)
    run("CAN_CS_CAR", [(xo, 23.2), (xo, v_cs[1], CH), v_cs], w=WS, layer="P", ch=0)
    v3e = via("+3V3", vdd5[0], 29.75)
    run("+3V3", [vdd5, v3e], w=0.3)
    run("+3V3", diag(v3e, c91), w=0.3, ch=0)
    run("GND", [c92, via("GND", c92[0], 31.5)], w=0.3)
    run("+3V3", [y14, y11], w=0.3, layer="B")
    run("+3V3", [y11, (y11[0], c131[1] - (y11[0] - c131[0])), c131], w=0.3, layer="B", ch=0)
    run("+3V3", [v3e, (v3e[0], c131[1] + (v3e[0] - c131[0])), c131], w=WS, layer="B", ch=0)
    run("+3V3", [(3.1, 28.8), (3.95, 29.65), (13.2, 29.65), (13.45, 29.4), (v3e[0] - 0.35, 29.4), v3e],
        w=0.25, layer="P", ch=0)
    run("+3V3", [v3c, (v3c[0], 29.65)], w=0.25, layer="P")

    stops = [(n, layer, (round(x, 4), round(y, 4))) for n, layer, (x, y) in netpads]
    stops += [(n, layer, (x, y)) for n, x, y in V for layer in "FPB"]
    return split(T, stops), V
