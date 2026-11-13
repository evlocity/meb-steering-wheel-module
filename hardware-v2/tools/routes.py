"""Tracks, vias and copper areas of the v2 board. Coordinates hang off the pad positions that
netlist.py gives the parts, so a part that moves a little takes its traces along."""
import math

W, WP = 0.25, 0.4      # signal / power (GND, KL30, +5V on the bottom) track width, mm
CH = 0.3               # default 45-degree corner, leg length
PAD_GAP = 0.5          # track edge to a module pin's pad along a pin row: room for hand soldering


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
        cuts = sorted((p for p in ends[(net, layer)] if inside(p, a, b)), key=lambda p: math.dist(a, p))
        pts = [a] + cuts + [b]
        out += [(net, layer, w, [p, q]) for p, q in zip(pts, pts[1:])]
    return out


def build(pad, board, netpads=()):
    """pad(ref, number) -> (x, y) of the pad centre; board = (x0, y0, x1, y1); netpads = every pad
    as (net, layer, (x, y)). Returns (tracks, vias, areas): tracks as (net, layer "F"/"B", width,
    [(x, y), (x, y)]), vias as (net, x, y), areas as (net, layer, [(x, y), ...], silkscreen label
    position or None)."""
    T, V, A = [], [], []
    bx0, by0, bx1, by1 = board

    def run(net, pts, w=W, layer="F", ch=CH):
        T.append((net, layer, w, [(round(x, 4), round(y, 4)) for x, y in chamfer(pts, ch)]))

    def via(net, x, y):
        V.append((net, round(x, 4), round(y, 4)))
        return x, y

    # --- Module lines: out of the pin towards the middle of the module, then under it straight
    # --- into the transceiver pin. The GPIO choice (netlist.py) makes them arrive in pin order.
    for net, pin, end in (("CAR_RXD", 11, ("U2", 1)), ("CAR_SLP", 10, ("U2", 2)), ("CAR_TXD", 4, ("U2", 4)),
                          ("BYPASS_LED", 5, ("R5", 1)),
                          ("WHL_RXD", 6, ("U3", 1)), ("WHL_SLP", 7, ("U3", 2)), ("WHL_TXD", 8, ("U3", 4))):
        px, py = pad("U1", pin)
        ex, ey = pad(*end)
        run(net, [(px, py), (px, ey), (ex, ey)])

    # --- VBAT: one pad group per via, joined on the bottom by a column between the two WAKE_N
    # --- vias and a branch under each transceiver.
    spine = pad("U2", 3)[0] - 0.975 - 0.55          # WAKE_N vias, 0.25 mm off the pad ends
    for ref in ("U2", "U3"):
        x, y = pad(ref, 3)
        run("VBAT", [(x, y), via("VBAT", spine, y)])
    x, y = pad("U4", 1)
    v_u4 = via("VBAT", x - 0.8, y + 0.4125)
    run("VBAT", [(x, y), (x, v_u4[1]), v_u4], ch=0)
    x, y = pad("U2", 7)
    v_u2 = via("VBAT", x + 1.525, y)
    c21, c11 = pad("C2", 1), pad("C1", 1)
    run("VBAT", [(x, y), v_u2, c21])
    dx = c11[0] - c21[0]                            # C1 sits a little right of C2: one 45-degree step
    run("VBAT", [c21, (c21[0], c11[1] + 0.9 + dx), (c11[0], c11[1] + 0.9), c11], ch=0)
    x, y = pad("U3", 7)
    v_u3 = via("VBAT", x + 1.475, y)
    run("VBAT", [(x, y), v_u3])
    c31, t1, d11 = pad("C3", 1), pad("TVS1", 1), pad("D1", 1)
    v_row = via("VBAT", c31[0], (c31[1] + 0.475 + t1[1] - 0.9) / 2)   # midway between C3 and TVS1
    run("VBAT", [c31, v_row, t1])
    run("VBAT", [t1, d11])
    run("VBAT", [v_u2, (spine, v_u2[1]), (spine, pad("U3", 3)[1])], layer="B")
    run("VBAT", [(spine, v_u3[1]), v_u3], layer="B")
    run("VBAT", [v_u4, (v_u4[0], v_u2[1])], layer="B")   # regulator input: short way to C2 and C1
    run("VBAT", [v_row, (v_row[0], v_u3[1])], layer="B")

    # --- +5V: regulator output to C6, then on the bottom under the module's top pin row to pin 1.
    u46, c61, u11 = pad("U4", 6), pad("C6", 1), pad("U1", 1)
    v_5v = via("+5V", c61[0] - 1.35, c61[1])
    run("+5V", [u46, c61, v_5v])
    y5 = pad("U1", 10)[1] + 0.85 + PAD_GAP + WP / 2
    run("+5V", [v_5v, (v_5v[0], y5), (u11[0], y5), u11], w=WP, layer="B")

    # --- Regulator and car-side transceiver.
    u28, r41, u42 = pad("U2", 8), pad("R4", 1), pad("U4", 2)
    run("INH_CAR", [u28, r41])
    dx = u28[0] - u42[0]                            # the regulator's EN pin sits a little left of pin 8
    run("INH_CAR", [u28, (u42[0], u28[1] - dx), u42], ch=0)
    c62, ep = pad("C6", 2), pad("U4", 7)
    run("GND", [c62, (c62[0] + 0.8, c62[1]), (c62[0] + 0.8 + (c62[1] - ep[1]), ep[1]), ep], w=WP, ch=0)

    # --- LIN, car side: straight across the top block, then up to J1 and down to the relay.
    u26, c41, k14, j13 = pad("U2", 6), pad("C4", 1), pad("K1", 4), pad("J1", 3)
    run("LIN_CAR", [u26, c41, (k14[0], u26[1])])
    run("LIN_CAR", [k14, (k14[0], j13[1]), j13])

    # --- Bypass relay LED: K1 sits a little higher than R5, one 45-degree step.
    r52, k11 = pad("R5", 2), pad("K1", 1)
    run("BYPASS_A", [r52, (r52[0] + 0.9, r52[1]), (r52[0] + 0.9 + r52[1] - k11[1], k11[1]), k11], ch=0)

    # --- Wheel side: master termination, and LIN straight into J2.
    run("INH_WHL", [pad("U3", 8), pad("R1", 1)])
    r12, d42 = pad("R1", 2), pad("D4", 2)
    run("TERM", [r12, (r12[0], d42[1]), d42])
    u36, c51, d41, k13, j23 = pad("U3", 6), pad("C5", 1), pad("D4", 1), pad("K1", 3), pad("J2", 3)
    drop = c51[1] - u36[1]
    run("LIN_WHL", [u36, (c51[0] - drop, u36[1]), c51, j23], ch=0)
    run("LIN_WHL", [(d41[0], c51[1]), d41])
    run("LIN_WHL", [k13, (k13[0], c51[1])])

    # --- KL30: straight between the connectors, and under the relay's lines to D1 on the bottom.
    j12, j24, d12 = pad("J1", 2), pad("J2", 4), pad("D1", 2)
    xk = k14[0] + 0.725 + 0.225 + WP / 2
    run("KL30", [j12, (xk, j12[1]), (xk, j24[1]), j24], w=WP)
    va = via("KL30", xk, (k14[1] + k13[1]) / 2)
    vb = via("KL30", d12[0], d12[1] - 0.9 - 0.75)   # above D1's pad
    flat = 2.2                                      # leaves a straight run long enough for its label
    run("KL30", [va, (xk, vb[1] - (xk - vb[0] - flat)), (vb[0] + flat, vb[1]), vb], w=WP, layer="B", ch=0)
    run("KL30", [vb, d12], w=WP)
    run("SIG", [pad("J1", 1), pad("J2", 5)])

    # --- GND. Module: on the bottom under its bottom pin row to a via at TVS1; GP14 joins that
    # --- line (the hardware type B mark). From TVS1 on top past C3, U3 and C5 to J2, the link under
    # --- the connectors, and the top block. U2 pin 5 and the relay LED use the bottom copper area.
    u12, t2, c32 = pad("U1", 2), pad("TVS1", 2), pad("C3", 2)
    ygb = u12[1] - 0.85 - PAD_GAP - WP / 2
    v_mod = via("GND", t2[0], t2[1] - 0.9 - 0.75)
    run("GND", [u12, (u12[0], ygb), (t2[0], ygb), v_mod], w=WP, layer="B")
    gp14 = pad("U1", 9)
    run("GND", [gp14, (gp14[0], ygb)], w=WP, layer="B")
    run("GND", [t2, v_mod, (t2[0], c32[1]), c32], w=WP)
    u35, c52, j22, j14 = pad("U3", 5), pad("C5", 2), pad("J2", 2), pad("J1", 4)
    xv = u35[0] + 1.325
    yd = (u35[1] + 0.3 + c32[1] - 0.475) / 2        # between U3's pads and C3's, past C3's VBAT pad
    run("GND", [c32, (c32[0], yd), (xv, yd)], w=WP)
    xs = j22[0] - 0.85 - 0.6                        # one 45-degree step up to J2's pin
    run("GND", [u35, (xv, u35[1], CH), (xv, c52[1], CH), c52, (xs - (c52[1] - j22[1]), c52[1]), (xs, j22[1]), j22],
        w=WP, ch=0)
    xl = j14[0] + 0.85 + 0.5                        # between the signal pads and the mounting pads
    run("GND", [j14, (xl, j14[1]), (xl, j22[1]), j22], w=WP)
    c12, c42, c22 = pad("C1", 2), pad("C4", 2), pad("C2", 2)
    step = c22[1] - c42[1]                          # C2 sits a little lower than C4's GND pad
    run("GND", [j14, c12, c42, (c22[0] + step, c42[1]), c22], w=WP, ch=0)
    x, y = pad("U2", 5)
    run("GND", [(x, y), via("GND", x + 1.675, y)], w=WP)
    x, y = pad("K1", 2)
    run("GND", [(x, y), via("GND", x, (k11[1] + y) / 2)], w=WP)

    # --- Heat spreader for the regulator: GND copper on top from its GND end to J1, a larger area
    # --- on the bottom, and vias between them right at the regulator.
    top_y0, top_y1 = by0 + 0.6, j13[1] - 0.65
    A.append(("GND", "F", [(ep[0] + 0.35, top_y0), (xl - 0.4, top_y0), (xl - 0.4, top_y1), (ep[0] + 0.35, top_y1)],
              None))
    # Bottom outline: around the VBAT branches under U2 and U3, the KL30 via and its trace.
    x_u4, x_mid, x_fin, x_east = v_u4[0] + 0.7, v_u3[0] + 0.7, spine + 0.65, bx1 - 0.6
    y_k30, y_low = va[1] - 0.92, pad("K1", 2)[1] + 1.31
    A.append(("GND", "B", [(x_u4, top_y0), (x_east, top_y0), (x_east, y_k30), (xk - 0.875, y_k30),
                           (xk - 0.875, y_low), (x_mid, y_low), (x_mid, v_u3[1] - 0.6), (x_fin, v_u3[1] - 0.6),
                           (x_fin, v_u2[1] + 0.6), (x_mid, v_u2[1] + 0.6), (x_mid, v_u2[1] - 0.6),
                           (x_u4, v_u2[1] - 0.6)],
              (c41[0] + 1.6, v_u2[1])))
    r42 = pad("R4", 2)
    for dy in (-1.05, -0.35, 0.35, 1.05):           # between the regulator and R4
        via("GND", (ep[0] + 0.8 + r42[0] - 0.475) / 2, ep[1] + dy)
    for x in (c11[0] - 0.225, c12[0] + 0.225):      # along the top edge, either side of C1's label
        via("GND", x, by0 + 1.2)
    stops = [(n, layer, (round(x, 4), round(y, 4))) for n, layer, (x, y) in netpads]
    stops += [(n, layer, (x, y)) for n, x, y in V for layer in "FB"]
    return split(T, stops), V, A
