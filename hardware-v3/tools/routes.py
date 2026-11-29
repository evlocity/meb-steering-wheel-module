"""Tracks and vias of the v3 board, in the board frame of netlist.py (mm, origin top left, seen from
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
    # --- power layer, the supply pin down to its capacitor on the bottom.
    for ref, cap in (("U2", "C2"), ("U3", "C3")):
        x, y = pad(ref, 5)
        ex, ey = pad(ref, 9)
        run("GND", [(x, y), (ex - 0.6, y)], w=0.3)
        v_ep = via("GND", ex, ey)
        cx, cy = pad(cap, 2)
        run("GND", [v_ep, (ex, cy + (cx - ex)), (cx, cy)], layer="B", ch=0)
        x, y = pad(ref, 3)
        run("VBAT", [(x, y), via("VBAT", x + 0.75, y)])
    x, y = pad("U2", 7)
    v_u2 = via("VBAT", 10.09, y + 0.29)
    run("VBAT", [(x, y), (10.09 + 0.29, y), v_u2], ch=0)
    cx, cy = pad("C2", 1)
    run("VBAT", [v_u2, (cx, v_u2[1] - (cx - 10.09)), (cx, cy)], layer="B", ch=0)
    x, y = pad("U3", 7)
    v_u3 = via("VBAT", 10.2, y + 0.22)
    run("VBAT", [(x, y), (10.2 + 0.22, y), v_u3], ch=0)
    cx, cy = pad("C3", 1)
    run("VBAT", [v_u3, (cx, v_u3[1] - (cx - 10.2)), (cx, cy)], layer="B", ch=0)

    # --- Connector strip, top. The pin rows mirror each other: SIG runs straight from J1 to J2 beside
    # --- the module, KL30 under the connectors. GND and LIN go to vias under the connector bodies.
    j1 = {n: pad("J1", n) for n in (1, 2, 3, 4)}
    j2 = {n: pad("J2", n) for n in (2, 3, 4, 5)}
    xs, xk, xv = 19.0, 20.7, 20.9
    run("SIG", [j1[1], (xs, j1[1][1]), (xs, j2[5][1]), j2[5]], ch=0)
    run("KL30", [j1[2], (xk, j1[2][1]), (xk, j2[4][1]), j2[4]], w=WP)
    v_g1, v_g2 = via("GND", xv, j1[4][1]), via("GND", xv, j2[2][1])
    run("GND", [j1[4], v_g1, via("GND", xv + 1.0, j1[4][1])], w=WP, ch=0)
    run("GND", [j2[2], v_g2, via("GND", xv + 1.0, j2[2][1])], w=WP, ch=0)
    v_lc, v_lw = via("LIN_CAR", xv, j1[3][1]), via("LIN_WHL", xv, j2[3][1])
    run("LIN_CAR", [j1[3], v_lc])
    run("LIN_WHL", [j2[3], v_lw])

    # --- LIN, bottom. Each half goes from its via to the relay under J2 and, through a gap between
    # --- two module pins, to the via beside its transceiver's LIN pin. C4 sits at J1's via.
    u2v, u3v = via("LIN_CAR", 10.09, pad("U2", 6)[1]), via("LIN_WHL", 10.09, pad("U3", 6)[1])
    run("LIN_CAR", [pad("U2", 6), u2v])
    run("LIN_WHL", [pad("U3", 6), u3v])
    k13, k14, c41 = pad("K1", 3), pad("K1", 4), pad("C4", 1)
    yc, yw = v_lc[1], v_lw[1]
    run("LIN_CAR", [c41, v_lc, (18.5, yc), (18.2, yc + 0.3), (18.2, 7.5), (17.8, 7.9), (15.6, 7.9), (14.7, 7.0),
                    (10.9, 7.0), (u2v[0], 7.81), u2v], layer="B", ch=0)     # past C2 on its upper side
    run("LIN_CAR", [(k14[0], yc), k14], layer="B")
    run("LIN_WHL", [v_lw, (9.3, yw), (9.0, yw - 0.3), (9.0, u3v[1] + 1.09), u3v], layer="B", ch=0)
    run("LIN_WHL", [(k13[0], yw), k13], layer="B")
    run("GND", diag(pad("C4", 2), (xv + 1.0, j1[4][1]), first="d"), w=0.4, layer="B")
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

    # --- Supply input, bottom of the strip: KL30 comes down at D1, VBAT goes up to the power layer
    # --- between the connectors. GND of the bottom parts.
    d11, d12, t1, t2 = pad("D1", 1), pad("D1", 2), pad("TVS1", 1), pad("TVS1", 2)
    run("KL30", [via("KL30", xk, d12[1]), d12], w=WP, layer="B")
    run("VBAT", [d11, t1], w=WP, layer="B")
    v_bat = via("VBAT", 21.5, 11.1)                  # between the two connectors, clear of their names
    ym = (d11[1] + t1[1]) / 2
    run("VBAT", [(d11[0], ym), (v_bat[0] - (v_bat[1] - ym), ym), v_bat], w=WP, layer="B", ch=0)
    run("GND", [t2, via("GND", 18.1, t2[1])], w=0.4, layer="B")
    run("GND", diag(pad("K1", 2), v_g2), w=0.4, layer="B")
    v_gl = via("GND", 5.2, 8.525)                    # C1, D2, R3 on top

    # --- Bypass relay LED, bottom: from the last module pin along the board's end to R5 and K1.
    p18, r51, r52, k11 = pad("U1", 18), pad("R5", 1), pad("R5", 2), pad("K1", 1)
    run("BYPASS_LED", [p18, (p18[0] + (r51[1] - p18[1]), r51[1]), r51], layer="B", ch=0)
    xb = k11[0] - 0.67
    run("BYPASS_A", [r52, (xb, r52[1]), (k11[0], r52[1] - 0.67), k11], layer="B", ch=0)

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
    # Output: a via under L1, between its pads, to the power layer and to C6 on the bottom.
    v_out = via("+4V6", l12[0] - 1.5, (l11[1] + l12[1]) / 2)
    run("+4V6", [v_out, (v_out[0], l12[1])], w=WP)
    c61, c62 = pad("C6", 1), pad("C6", 2)
    run("+4V6", [v_out, (v_out[0] + (c61[1] - v_out[1]), c61[1]), c61], w=WP, layer="B", ch=0)
    v = via("GND", 14.9, 4.4)
    run("GND", [c62, (v[0] - (v[1] - c62[1]), c62[1]), v], w=0.4, layer="B", ch=0)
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
    run("GND", [r42, via("GND", 13.6, r42[1])])
    v_ib = via("INH_CAR", 5.5, 3.6)
    run("INH_CAR", [shdn, (shdn[0] - (shdn[1] - v_ib[1]), v_ib[1]), v_ib], ch=0)
    run("INH_CAR", [v_ia, (11.6, 10.35), (13.15, 10.35), (13.4, 10.1), (13.4, 3.95), (13.15, 3.7), (5.6, 3.7), v_ib],
        layer="P", ch=0)

    # --- Power layer: VBAT tree and the +4V6 link. VBAT enters from the strip at the WAKE_N link and
    # --- reaches C1 through U3's via; the three branches on the left meet at tee.
    tee = (4.9, 11.95)
    run("VBAT", [tee, (4.3, 11.35), (4.3, 7.15), v_c1], w=WP, layer="P", ch=0)
    run("VBAT", [tee, (v_u2[0] - (tee[1] - v_u2[1]), tee[1]), v_u2], w=WP, layer="P", ch=0)
    run("VBAT", [tee, (4.9, 14.75), (4.9 + (v_u3[1] - 14.75), v_u3[1]), v_u3], w=WP, layer="P", ch=0)
    wk2, wk3 = (pad("U2", 3)[0] + 0.75, pad("U2", 3)[1]), (pad("U3", 3)[0] + 0.75, pad("U3", 3)[1])
    run("VBAT", [v_u3, (v_u3[0] + 0.25, 17.3), (wk3[0] - (17.3 - wk3[1]), 17.3), wk3], w=0.4, layer="P", ch=0)
    run("VBAT", [wk3, wk2], w=0.4, layer="P")
    yg = 10.48                                       # the gap between module pins 13 and 14
    run("VBAT", [v_bat, (v_bat[0] - (v_bat[1] - yg), yg), (wk2[0], yg)], w=0.4, layer="P", ch=0)
    yl = 5.45                                        # above C1's VBAT via
    run("+4V6", [v_out, (v_out[0], yl - 0.4), (v_out[0] - 0.4, yl), (4.65, yl), (v_in[0], yl - (4.65 - v_in[0])), v_in],
        w=WP, layer="P", ch=0)

    stops = [(n, layer, (round(x, 4), round(y, 4))) for n, layer, (x, y) in netpads]
    stops += [(n, layer, (x, y)) for n, x, y in V for layer in "FPB"]
    return split(T, stops), V
