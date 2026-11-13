"""Build adapter-v2.kicad_pcb from netlist.py and routes.py. Run with KiCad's python.

  place  - new board: outline, footprints, nets, rule areas (overwrites adapter-v2.kicad_pcb)
  route  - tracks, vias and the regulator's copper areas from routes.py
  finish - silkscreen labels
  labels [board] - only redo the net labels along the traces (safe on a hand-edited board)
"""
import math
import os
import sys

import pcbnew

sys.path.insert(0, os.path.dirname(__file__))
from gen_sch import PROJECT, lib_symbol, uid  # noqa: E402
from sexpr import find, find1  # noqa: E402
from netlist import BOARD, PARTS  # noqa: E402

HW = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PCB = os.path.join(HW, PROJECT + ".kicad_pcb")
KICAD_FP = os.environ.get("KICAD_FP", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\footprints")
MM = pcbnew.FromMM
NAME = "ID LIN light adapter rev B"
VIA, VIA_DRILL = 0.6, 0.3

# Board Setup > Physical Stackup: only the colours matter (3D view and renders).
STACKUP = """\t\t(stackup
\t\t\t(layer "F.SilkS" (type "Top Silk Screen") (color "White"))
\t\t\t(layer "F.Paste" (type "Top Solder Paste"))
\t\t\t(layer "F.Mask" (type "Top Solder Mask") (color "Blue") (thickness 0.01))
\t\t\t(layer "F.Cu" (type "copper") (thickness 0.035))
\t\t\t(layer "dielectric 1" (type "core") (thickness 1.51) (material "FR4") (epsilon_r 4.5) (loss_tangent 0.02))
\t\t\t(layer "B.Cu" (type "copper") (thickness 0.035))
\t\t\t(layer "B.Mask" (type "Bottom Solder Mask") (color "Blue") (thickness 0.01))
\t\t\t(layer "B.Paste" (type "Bottom Solder Paste"))
\t\t\t(layer "B.SilkS" (type "Bottom Silk Screen") (color "White"))
\t\t\t(copper_finish "HAL lead-free")
\t\t\t(dielectric_constraints no)
\t\t)
"""


def pt(x, y):
    return pcbnew.VECTOR2I(MM(x), MM(y))


def fp_path(lib):
    return os.path.join(HW, "lib", "adapter.pretty") if lib == "adapter" else os.path.join(KICAD_FP, lib + ".pretty")


def rect_poly(zone, x0, y0, x1, y1):
    ol = zone.Outline()
    ol.NewOutline()
    for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        ol.Append(MM(x), MM(y))


def module_gap():
    """Board-frame rectangle (x0, y0, x1, y1) between the RP2040-Zero's two pin rows."""
    x, y, r = PARTS["U1"][5]
    w, h = (6.5, 11.75) if r % 180 == 0 else (11.75, 6.5)
    return x - w, y - h, x + w, y + h


def body_gaps(board):
    """Board-frame rectangles (x0, y0, x1, y1) between the left and right pads of each part: the area
    under its body, kept free of top-layer copper. The module, connectors and U4 (GND pad underneath)
    are left out."""
    gaps = []
    for fp in board.GetFootprints():
        if fp.GetReference() in ("U1", "J1", "J2", "U4"):
            continue
        rows = []
        for p in fp.Pads():
            if not p.GetNumber().isdigit():
                continue
            lp = p.GetFPRelativePosition()
            sx, sy = pcbnew.ToMM(p.GetSize().x), pcbnew.ToMM(p.GetSize().y)
            if round(p.GetFPRelativeOrientation().AsDegrees()) % 180 == 90:
                sx, sy = sy, sx
            rows.append((pcbnew.ToMM(lp.x), pcbnew.ToMM(lp.y), sx / 2, sy / 2))
        left, right = [r for r in rows if r[0] < -0.05], [r for r in rows if r[0] > 0.05]
        if not left or not right or len(left) + len(right) != len(rows):
            continue
        lx0, lx1 = max(r[0] + r[2] for r in left) + 0.01, min(r[0] - r[2] for r in right) - 0.01
        ly0, ly1 = min(r[1] - r[3] for r in rows), max(r[1] + r[3] for r in rows)
        th = math.radians(fp.GetOrientationDegrees())
        c, s = math.cos(th), math.sin(th)
        fx, fy = pcbnew.ToMM(fp.GetPosition().x), pcbnew.ToMM(fp.GetPosition().y)
        pts = [(fx + x * c + y * s, fy - x * s + y * c) for x in (lx0, lx1) for y in (ly0, ly1)]
        gaps.append((min(q[0] for q in pts), min(q[1] for q in pts), max(q[0] for q in pts), max(q[1] for q in pts)))
    return gaps


def rule_area(board, layers, box, tracks=False):
    z = pcbnew.ZONE(board)
    z.SetIsRuleArea(True)
    z.SetDoNotAllowTracks(not tracks)
    z.SetDoNotAllowVias(True)
    z.SetDoNotAllowZoneFills(True)
    z.SetDoNotAllowPads(False)
    z.SetDoNotAllowFootprints(False)
    z.SetLayerSet(layers)
    rect_poly(z, *box)
    board.Add(z)


def place():
    board = pcbnew.NewBoard(PCB)
    x0, y0, x1, y1 = BOARD

    edge = pcbnew.PCB_SHAPE(board)
    edge.SetShape(pcbnew.SHAPE_T_RECT)
    edge.SetStart(pt(x0, y0))
    edge.SetEnd(pt(x1, y1))
    edge.SetLayer(pcbnew.Edge_Cuts)
    edge.SetWidth(MM(0.1))
    board.Add(edge)

    nets = {}
    for _lib_id, _val, _fp, pinnets, _sch, _pos in PARTS.values():
        for name in pinnets.values():
            if name not in nets:
                # Local schematic labels resolve to "/<name>" on the root sheet.
                nets[name] = pcbnew.NETINFO_ITEM(board, "/" + name)
                board.Add(nets[name])

    for ref, (_lib_id, value, fpid, pinnets, _sch, (x, y, r)) in PARTS.items():
        lib, name = fpid.split(":")
        fp = pcbnew.FootprintLoad(fp_path(lib), name)
        if fp is None:
            raise SystemExit(f"footprint not found: {fpid}")
        fp.SetFPID(pcbnew.LIB_ID(lib, name))
        fp.SetReference(ref)
        fp.SetValue(value)
        fp.SetPath(pcbnew.KIID_PATH("/" + uid("sym", ref)))
        board.Add(fp)
        fp.SetPosition(pt(x, y))
        fp.SetOrientationDegrees(r)
        fp.Reference().SetTextSize(pcbnew.VECTOR2I(MM(0.8), MM(0.8)))
        fp.Reference().SetTextThickness(MM(0.12))
        fp.Value().SetVisible(False)
        names = {n: find1(p, "name")[1] for u in find(lib_symbol(_lib_id), "symbol") for p in find(u, "pin")
                 for n in [find1(p, "number")[1]]}
        for pad in fp.Pads():
            num = pad.GetNumber()
            net = pinnets.get(int(num)) if num.isdigit() else None
            if net:
                pad.SetNet(nets[net])
            elif num in names:
                # Match the net name eeschema gives a no-connect pin, so schematic parity is clean.
                pin = names[num]
                nc_name = f"unconnected-({ref}-{pin}-Pad{num})" if pin else f"unconnected-({ref}-Pad{num})"
                nc = pcbnew.NETINFO_ITEM(board, nc_name)
                board.Add(nc)
                pad.SetNet(nc)

    # Between the RP2040-Zero's pin rows, on either side: traces only, no vias and no copper areas.
    rule_area(board, pcbnew.LSET.AllCuMask(), module_gap(), tracks=True)
    # Nor under the parts' bodies on the top: a crossing there goes around or via the bottom instead.
    top = pcbnew.LSET()
    top.AddLayer(pcbnew.F_Cu)
    for gap in body_gaps(board):
        rule_area(board, top, gap)
    pcbnew.SaveBoard(PCB, board)

    with open(PCB, encoding="utf8") as f:
        text = f.read()
    if "(stackup" not in text:
        with open(PCB, "w", encoding="utf8", newline="\n") as f:
            f.write(text.replace("\t(setup\n", "\t(setup\n" + STACKUP, 1))
    print("placed", len(PARTS), "footprints,", len(nets), "nets")


def route():
    import routes
    board = pcbnew.LoadBoard(PCB)
    layers = {"F": pcbnew.F_Cu, "B": pcbnew.B_Cu}

    def net(name):
        n = board.FindNet("/" + name)
        if n is None:
            raise SystemExit(f"unknown net: {name}")
        return n

    def pad(ref, number):
        p = board.FindFootprintByReference(ref).FindPadByNumber(str(number)).GetPosition()
        return pcbnew.ToMM(p.x), pcbnew.ToMM(p.y)

    netpads = [(p.GetNetname().lstrip("/"), layer, (pcbnew.ToMM(p.GetPosition().x), pcbnew.ToMM(p.GetPosition().y)))
               for fp in board.GetFootprints() for p in fp.Pads() for layer, cu in layers.items() if p.IsOnLayer(cu)]
    tracks, vias, areas = routes.build(pad, BOARD, netpads)
    for name, layer, width, pts in tracks:
        for a, b in zip(pts, pts[1:]):
            if math.dist(a, b) < 1e-6:
                continue
            t = pcbnew.PCB_TRACK(board)
            t.SetStart(pt(*a))
            t.SetEnd(pt(*b))
            t.SetWidth(MM(width))
            t.SetLayer(layers[layer])
            t.SetNet(net(name))
            board.Add(t)
    for name, x, y in vias:
        v = pcbnew.PCB_VIA(board)
        v.SetPosition(pt(x, y))
        v.SetViaType(pcbnew.VIATYPE_THROUGH)
        v.SetLayerPair(pcbnew.F_Cu, pcbnew.B_Cu)
        v.SetWidth(pcbnew.F_Cu, MM(VIA))
        v.SetDrill(MM(VIA_DRILL))
        v.SetNet(net(name))
        board.Add(v)
    # Copper areas that carry the regulator's heat away: joined to their pads and vias without spokes.
    for name, layer, outline, label in areas:
        z = pcbnew.ZONE(board)
        z.SetLayer(layers[layer])
        z.SetNet(net(name))
        z.SetZoneName("U4 heat spreader")
        z.SetPadConnection(pcbnew.ZONE_CONNECTION_FULL)
        z.SetLocalClearance(MM(0.25))
        z.SetMinThickness(MM(0.25))
        z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
        ol = z.Outline()
        ol.NewOutline()
        for x, y in outline:
            ol.Append(MM(x), MM(y))
        board.Add(z)
        if label:
            silk(board, name, *label, back=layer == "B")
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(PCB, board)
    print("routed:", sum(1 for _ in board.GetTracks()), "tracks/vias,", len(areas), "copper areas")


def silk(board, text, x, y, size=0.8, right=False, angle=0, back=False):
    t = pcbnew.PCB_TEXT(board)
    t.SetText(text)
    t.SetPosition(pt(x, y))
    t.SetTextAngleDegrees(angle)
    t.SetLayer(pcbnew.B_SilkS if back else pcbnew.F_SilkS)
    t.SetMirrored(back)
    t.SetTextSize(pcbnew.VECTOR2I(MM(size), MM(size)))
    t.SetTextThickness(MM(0.15 if size >= 1 else 0.12))
    if right:
        t.SetHorizJustify(pcbnew.GR_TEXT_H_ALIGN_RIGHT)
    board.Add(t)
    return t


# Reference designators with a fixed spot (x, y, angle): U1 under the module, because the module
# covers its own outline, and the parts in the tight spots, where the automatic search finds no
# room or would put a name next to the wrong part.
REF_SPOTS = {"U1": (105.5, 112.6, 0), "U2": (132.55, 106.72, 0), "C2": (134.4, 106.72, 0), "C4": (136.25, 106.72, 0),
             "U4": (127.75, 101.66, 90), "C6": (124.9, 102.5, 90), "R1": (132.9, 113.98, 0),
             "D4": (136.45, 115.9, 0), "TVS1": (121.6, 120.2, 0)}


def place_refs(board):
    """Put each reference designator beside its part where it overlaps no pad, via, part body,
    silkscreen or board edge. Tried in order: centred above, below, left or right of the part, then
    slid along that side, then a step further out."""
    x0, y0, x1, y1 = BOARD

    def box(item, grow=0.0):
        b = item.GetBoundingBox()
        return (pcbnew.ToMM(b.GetLeft()) - grow, pcbnew.ToMM(b.GetTop()) - grow,
                pcbnew.ToMM(b.GetRight()) + grow, pcbnew.ToMM(b.GetBottom()) + grow)

    def hits(a, b):
        return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

    def hull(boxes):
        return (min(o[0] for o in boxes), min(o[1] for o in boxes), max(o[2] for o in boxes), max(o[3] for o in boxes))

    blocked = [box(d, 0.1) for d in board.GetDrawings()
               if isinstance(d, pcbnew.PCB_TEXT) and d.GetLayer() == pcbnew.F_SilkS]
    blocked += [box(t, 0.1) for t in board.GetTracks() if t.Type() == pcbnew.PCB_VIA_T]
    for fp in board.GetFootprints():
        blocked += [box(p, 0.1) for p in fp.Pads()]
        blocked += [box(g, 0.05) for g in fp.GraphicalItems() if g.GetLayer() == pcbnew.F_SilkS]
        blocked.append(hull([box(p) for p in fp.Pads()]))  # under the part
    for fp in sorted(board.GetFootprints(), key=lambda f: f.GetReference()):
        ref = fp.Reference()
        if fp.GetReference() in ("J1", "J2") or not ref.IsVisible():
            continue
        if fp.GetReference() in REF_SPOTS:
            x, y, a = REF_SPOTS[fp.GetReference()]
            ref.SetTextAngleDegrees(a)
            ref.SetPosition(pt(x, y))
            blocked.append(box(ref, 0.1))
            continue
        bl, bt, br, bb = hull([box(p) for p in fp.Pads()]
                              + [box(g) for g in fp.GraphicalItems() if g.GetLayer() == pcbnew.F_SilkS])
        cx, cy = (bl + br) / 2, (bt + bb) / 2
        ref.SetTextAngleDegrees(0)
        w, h = (lambda b: ((b[2] - b[0]) / 2 + 0.15, (b[3] - b[1]) / 2 + 0.15))(box(ref))
        reach_x, reach_y = (br - bl) / 2 + w, (bb - bt) / 2 + w
        spots = []
        for out in (0.0, 0.4, 0.8, 1.2):
            for k in range(int(max(reach_x, reach_y) / 0.3) + 1):
                for s in ((0.0,) if k == 0 else (0.3 * k, -0.3 * k)):
                    if abs(s) <= reach_x:
                        spots += [(out, abs(s), cx + s, bt - h - out, 0), (out, abs(s), cx + s, bb + h + out, 0)]
                    if abs(s) <= reach_y:
                        spots += [(out, abs(s), bl - h - out, cy + s, 90), (out, abs(s), br + h + out, cy + s, 90)]
                    if abs(s) <= (bb - bt) / 2 + h:
                        spots += [(out, abs(s), bl - w - out, cy + s, 0), (out, abs(s), br + w + out, cy + s, 0)]
        for _out, _slide, x, y, a in sorted(spots, key=lambda c: c[:2]):
            ref.SetTextAngleDegrees(a)
            ref.SetPosition(pt(x, y))
            b = box(ref)
            if x0 + 0.25 <= b[0] and b[2] <= x1 - 0.25 and y0 + 0.25 <= b[1] and b[3] <= y1 - 0.25 \
                    and not any(hits(b, o) for o in blocked):
                blocked.append(box(ref, 0.1))
                break
        else:
            print("no free spot for", fp.GetReference())


LABEL_SPACING = 10.0  # mm between two labels of the same net on the same side
_removed = []  # removed items stay referenced: SWIG frees them while other proxies still point to them


def net_labels(board):
    """Net names beside the traces: every trace run on the bottom, and the GND traces on the top.
    Each label sits next to a straight segment, clear of pads, vias, other traces and silkscreen.
    The labels form the group "net labels", which a re-run replaces. Returns the number placed."""
    for g in list(board.Groups()):
        if g.GetName() == "net labels":
            for item in g.GetItems():
                board.Remove(item)
                _removed.append(item)
            board.Remove(g)
            _removed.append(g)
    group = pcbnew.PCB_GROUP(board)
    group.SetName("net labels")
    board.Add(group)
    x0, y0, x1, y1 = BOARD
    mm = pcbnew.ToMM

    def box(item, grow=0.0):
        b = item.GetBoundingBox()
        return (mm(b.GetLeft()) - grow, mm(b.GetTop()) - grow, mm(b.GetRight()) + grow, mm(b.GetBottom()) + grow)

    def hits(a, b):
        return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

    def seg_near(r, a, b, d):
        """Segment a-b comes within d of rectangle r (sampled every 0.05 mm)."""
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05))
        for i in range(n + 1):
            x, y = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
            if r[0] - d < x < r[2] + d and r[1] - d < y < r[3] + d:
                return True
        return False

    placed = 0
    vias = [t for t in board.GetTracks() if t.Type() == pcbnew.PCB_VIA_T]
    for copper, silk_layer, crtyd, only in ((pcbnew.B_Cu, pcbnew.B_SilkS, pcbnew.B_CrtYd, None),
                                            (pcbnew.F_Cu, pcbnew.F_SilkS, pcbnew.F_CrtYd, "/GND")):
        tracks = [t for t in board.GetTracks() if t.Type() == pcbnew.PCB_TRACE_T and t.GetLayer() == copper]
        segs = [((mm(t.GetStartX()), mm(t.GetStartY())), (mm(t.GetEndX()), mm(t.GetEndY())), mm(t.GetWidth()) / 2)
                for t in tracks]
        # Other text gets a wider margin, so a label never reads as part of a neighbouring word.
        blocked = [box(v, 0.2) for v in vias]
        blocked += [box(d, 0.4) for d in board.GetDrawings()
                    if isinstance(d, pcbnew.PCB_TEXT) and d.GetLayer() == silk_layer]
        for fp in board.GetFootprints():
            blocked += [box(p, 0.2) for p in fp.Pads() if p.IsOnLayer(copper)]
            blocked += [box(g, 0.1) for g in fp.GraphicalItems() if g.GetLayer() in (silk_layer, crtyd)]
            if fp.GetCourtyard(crtyd).OutlineCount():  # not under a part or a connector
                c = fp.GetCourtyard(crtyd).BBox()
                blocked.append((mm(c.GetLeft()), mm(c.GetTop()), mm(c.GetRight()), mm(c.GetBottom())))
            blocked += [box(f, 0.4) for f in (fp.Reference(), fp.Value())
                        if f.IsVisible() and f.GetLayer() == silk_layer]
        done = []  # (net, x, y)
        for t in sorted(tracks, key=lambda t: -t.GetLength()):
            net = t.GetNetname()
            (ax, ay), (bx, by), half = ((mm(t.GetStartX()), mm(t.GetStartY())),
                                        (mm(t.GetEndX()), mm(t.GetEndY())), mm(t.GetWidth()) / 2)
            horiz = abs(ay - by) < 0.001
            if (only and net != only) or not (horiz or abs(ax - bx) < 0.001):
                continue
            cx, cy = (ax + bx) / 2, (ay + by) / 2
            if any(n == net and math.hypot(cx - x, cy - y) < LABEL_SPACING for n, x, y in done):
                continue
            label = silk(board, net.lstrip("/"), cx, cy, angle=0 if horiz else 90, back=copper == pcbnew.B_Cu)
            b = box(label)
            along, across = (b[2] - b[0], b[3] - b[1]) if horiz else (b[3] - b[1], b[2] - b[0])
            room = (abs(bx - ax) if horiz else abs(by - ay)) - along
            off = half + 0.15 + across / 2
            spots = [(s * 0.5 * k, side * off) for k in range(int(room / 1.0) + 1) for s in (1, -1)
                     for side in (-1, 1)] if room >= 0 else []
            for d_along, d_across in spots:
                x, y = (cx + d_along, cy + d_across) if horiz else (cx + d_across, cy + d_along)
                label.SetPosition(pt(x, y))
                b = box(label)
                if x0 + 0.3 <= b[0] and b[2] <= x1 - 0.3 and y0 + 0.3 <= b[1] and b[3] <= y1 - 0.3 \
                        and not any(hits(b, o) for o in blocked) \
                        and not any(seg_near(b, p, q, h + 0.1) for p, q, h in segs):
                    blocked.append(box(label, 0.4))
                    group.AddItem(label)
                    done.append((net, x, y))
                    placed += 1
                    break
            else:
                board.Remove(label)
                _removed.append(label)
    return placed


def labels():
    path = sys.argv[2] if len(sys.argv) > 2 else PCB
    board = pcbnew.LoadBoard(path)
    print("net labels:", net_labels(board))
    pcbnew.SaveBoard(path, board)


def finish():
    board = pcbnew.LoadBoard(PCB)
    # All text is on the top, except the board name and the bottom net labels.
    # Pin labels left of each connector's pads, connector name at the outer end (J1 top, J2 bottom).
    for ref, title, side in (("J1", "CAR", -1), ("J2", "WHEEL", 1)):
        fp = board.FindFootprintByReference(ref)
        fp.Reference().SetVisible(False)
        pads = [p for p in fp.Pads() if p.GetNumber().isdigit()]
        x = min(pcbnew.ToMM(p.GetBoundingBox().GetLeft()) for p in pads) - 0.2
        ys = []
        for pad in pads:
            ys.append(pcbnew.ToMM(pad.GetPosition().y))
            silk(board, PARTS[ref][3].get(int(pad.GetNumber()), "NC").split("_")[0], x, ys[-1], right=True)
        silk(board, title, x, (min(ys) - 1.5) if side < 0 else (max(ys) + 1.5), right=True)
    # Under the module on both sides, level with U2's pin 3: no module line runs there.
    gx0, _gy0, gx1, _gy1 = module_gap()
    name_y = pcbnew.ToMM(board.FindFootprintByReference("U2").FindPadByNumber("3").GetPosition().y)
    for back in (False, True):
        silk(board, NAME, (gx0 + gx1) / 2, name_y, back=back)
    place_refs(board)
    net_labels(board)

    pcbnew.SaveBoard(PCB, board)
    print("finished")


if __name__ == "__main__":
    {"place": place, "route": route, "finish": finish, "labels": labels}[sys.argv[1]]()
