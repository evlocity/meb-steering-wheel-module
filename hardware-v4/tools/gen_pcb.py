"""Build adapter-v4.kicad_pcb from netlist.py and routes.py. Run with KiCad's python.

  place  - new board: outline, footprints on both sides, nets (overwrites adapter-v4.kicad_pcb)
  route  - tracks, vias and copper areas from routes.py
  finish - silkscreen: names, pin legend, reference designators
  pads   - list every pad's position in the board frame
"""
import math
import os
import sys

import pcbnew

sys.path.insert(0, os.path.dirname(__file__))
from gen_sch import PROJECT, lib_symbol, uid  # noqa: E402
from sexpr import find, find1  # noqa: E402
from netlist import BOARD, BOARD_X0, ORIGIN, PARTS  # noqa: E402

HW = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PCB = os.path.join(HW, PROJECT + ".kicad_pcb")
KICAD_FP = os.environ.get("KICAD_FP", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\footprints")
MM = pcbnew.FromMM
NAME = "ID LIN light adapter rev D"
VIA, VIA_DRILL = 0.6, 0.3
LAYERS = {"F": pcbnew.F_Cu, "G": pcbnew.In1_Cu, "P": pcbnew.In2_Cu, "B": pcbnew.B_Cu}
# Under the module's ceramic antenna (board frame x0, y0, x1, y1): no plane copper.
ANT = (4.0, 21.0, 11.0, 23.8)

# Board Setup > Physical Stackup: JLCPCB's standard 1.6 mm 4-layer build (JLC04161H-7628).
STACKUP = """\t\t(stackup
\t\t\t(layer "F.SilkS" (type "Top Silk Screen") (color "White"))
\t\t\t(layer "F.Paste" (type "Top Solder Paste"))
\t\t\t(layer "F.Mask" (type "Top Solder Mask") (color "Blue") (thickness 0.01))
\t\t\t(layer "F.Cu" (type "copper") (thickness 0.035))
\t\t\t(layer "dielectric 1" (type "prepreg") (thickness 0.2104) (material "FR4") (epsilon_r 4.4) (loss_tangent 0.02))
\t\t\t(layer "In1.Cu" (type "copper") (thickness 0.0152))
\t\t\t(layer "dielectric 2" (type "core") (thickness 1.065) (material "FR4") (epsilon_r 4.6) (loss_tangent 0.02))
\t\t\t(layer "In2.Cu" (type "copper") (thickness 0.0152))
\t\t\t(layer "dielectric 3" (type "prepreg") (thickness 0.2104) (material "FR4") (epsilon_r 4.4) (loss_tangent 0.02))
\t\t\t(layer "B.Cu" (type "copper") (thickness 0.035))
\t\t\t(layer "B.Mask" (type "Bottom Solder Mask") (color "Blue") (thickness 0.01))
\t\t\t(layer "B.Paste" (type "Bottom Solder Paste"))
\t\t\t(layer "B.SilkS" (type "Bottom Silk Screen") (color "White"))
\t\t\t(copper_finish "HAL lead-free")
\t\t\t(dielectric_constraints no)
\t\t)
"""


def pt(x, y):
    """Board-frame mm (netlist.py) -> sheet position."""
    return pcbnew.VECTOR2I(MM(ORIGIN[0] + x), MM(ORIGIN[1] + y))


def rel(p):
    """Sheet position -> board-frame mm."""
    return round(pcbnew.ToMM(p.x) - ORIGIN[0], 4), round(pcbnew.ToMM(p.y) - ORIGIN[1], 4)


def fp_path(lib):
    return os.path.join(HW, "lib", "adapter.pretty") if lib == "adapter" else os.path.join(KICAD_FP, lib + ".pretty")


def place():
    board = pcbnew.NewBoard(PCB)
    board.SetCopperLayerCount(4)
    x0, y0, x1, y1 = BOARD

    edge = pcbnew.PCB_SHAPE(board)
    edge.SetShape(pcbnew.SHAPE_T_RECT)
    edge.SetStart(pcbnew.VECTOR2I(MM(x0), MM(y0)))
    edge.SetEnd(pcbnew.VECTOR2I(MM(x1), MM(y1)))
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

    for ref, (_lib_id, value, fpid, pinnets, _sch, (x, y, r, side)) in PARTS.items():
        lib, name = fpid.split(":")
        fp = pcbnew.FootprintLoad(fp_path(lib), name)
        if fp is None:
            raise SystemExit(f"footprint not found: {fpid}")
        fp.SetFPID(pcbnew.LIB_ID(lib, name))
        if os.path.exists(os.path.join(HW, "lib", "adapter.3dshapes", name + ".wrl")):
            # KiCad ships no 3D model for this package: tools/gen_3d.py makes a plain one.
            fp.Models().clear()
            model = pcbnew.FP_3DMODEL()
            model.m_Filename = "${KIPRJMOD}/lib/adapter.3dshapes/" + name + ".wrl"
            fp.Add3DModel(model)
        fp.SetReference(ref)
        fp.SetValue(value)
        fp.SetPath(pcbnew.KIID_PATH("/" + uid("sym", ref)))
        board.Add(fp)
        fp.SetPosition(pt(x, y))
        if side == "B":
            fp.Flip(fp.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
        fp.SetOrientationDegrees(r)
        fp.Reference().SetTextSize(pcbnew.VECTOR2I(MM(0.6), MM(0.6)))
        fp.Reference().SetTextThickness(MM(0.1))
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
                pin = names[num].replace("/", "{slash}")
                nc_name = f"unconnected-({ref}-{pin}-Pad{num})" if pin else f"unconnected-({ref}-Pad{num})"
                nc = pcbnew.NETINFO_ITEM(board, nc_name)
                board.Add(nc)
                pad.SetNet(nc)
    pcbnew.SaveBoard(PCB, board)

    with open(PCB, encoding="utf8") as f:
        text = f.read()
    if "(stackup" not in text:
        with open(PCB, "w", encoding="utf8", newline="\n") as f:
            f.write(text.replace("\t(setup\n", "\t(setup\n" + STACKUP, 1))
    print("placed", len(PARTS), "footprints,", len(nets), "nets")


def rect_poly(zone, x0, y0, x1, y1):
    ol = zone.Outline()
    ol.NewOutline()
    for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        ol.Append(pt(x, y).x, pt(x, y).y)


def route():
    import routes
    board = pcbnew.LoadBoard(PCB)

    def net(name):
        n = board.FindNet("/" + name)
        if n is None:
            raise SystemExit(f"unknown net: {name}")
        return n

    def pad(ref, number):
        return rel(board.FindFootprintByReference(ref).FindPadByNumber(str(number)).GetPosition())

    netpads = [(p.GetNetname().lstrip("/"), layer, rel(p.GetPosition()))
               for fp in board.GetFootprints() for p in fp.Pads() for layer, cu in LAYERS.items() if p.IsOnLayer(cu)]
    tracks, vias = routes.build(pad, netpads)
    for name, layer, width, pts in tracks:
        for a, b in zip(pts, pts[1:]):
            if math.dist(a, b) < 1e-6:
                continue
            t = pcbnew.PCB_TRACK(board)
            t.SetStart(pt(*a))
            t.SetEnd(pt(*b))
            t.SetWidth(MM(width))
            t.SetLayer(LAYERS[layer])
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

    # Inner layer 1: one GND plane, with a window under the module's antenna.
    z = pcbnew.ZONE(board)
    z.SetLayer(pcbnew.In1_Cu)
    z.SetNet(net("GND"))
    z.SetZoneName("GND plane")
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    z.SetLocalClearance(MM(0.2))
    z.SetMinThickness(MM(0.2))
    z.SetThermalReliefGap(MM(0.25))
    z.SetThermalReliefSpokeWidth(MM(0.4))
    z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
    w, h = BOARD[2] - BOARD[0], BOARD[3] - BOARD[1]
    ol = z.Outline()
    ol.NewOutline()
    for x, y in ((BOARD_X0, 0), (BOARD_X0 + w, 0), (BOARD_X0 + w, h), (BOARD_X0, h)):
        ol.Append(pt(x, y).x, pt(x, y).y)
    board.Add(z)
    k = pcbnew.ZONE(board)
    k.SetIsRuleArea(True)
    k.SetLayer(pcbnew.In1_Cu)
    k.SetZoneName("antenna window")
    k.SetDoNotAllowZoneFills(True)
    for allow in (k.SetDoNotAllowTracks, k.SetDoNotAllowVias, k.SetDoNotAllowPads, k.SetDoNotAllowFootprints):
        allow(False)
    rect_poly(k, *ANT)
    board.Add(k)
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(PCB, board)
    print("routed:", len(tracks), "track segments,", len(vias), "vias")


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


def bbox(item, grow=0.0):
    b = item.GetBoundingBox()
    x0, y0 = rel(pcbnew.VECTOR2I(b.GetLeft(), b.GetTop()))
    x1, y1 = rel(pcbnew.VECTOR2I(b.GetRight(), b.GetBottom()))
    return x0 - grow, y0 - grow, x1 + grow, y1 + grow


def hits(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def hull(boxes):
    return (min(o[0] for o in boxes), min(o[1] for o in boxes), max(o[2] for o in boxes), max(o[3] for o in boxes))


# Left off the silkscreen: the module covers most of the top side, the connectors carry their names.
NO_REF = ("U1", "J1", "J2")
# The one designator placed by hand: the search below finds no room for it beside the pin legend.
REF_AT = {"JP2": (9.5, 30.65, 90)}


def place_refs(board):
    """Put each reference designator beside its part, on the part's own side, where it overlaps no
    pad, via, part body, silkscreen or board edge. Tried in order: centred above, below, left or
    right of the part, then slid along that side, then a step further out. A part with no free
    spot goes without."""
    w, h = BOARD[2] - BOARD[0], BOARD[3] - BOARD[1]
    placed, hidden = [], []
    for back in (False, True):
        silk_layer = pcbnew.B_SilkS if back else pcbnew.F_SilkS
        cu = pcbnew.B_Cu if back else pcbnew.F_Cu
        blocked = [bbox(d, 0.1) for d in board.GetDrawings()
                   if isinstance(d, pcbnew.PCB_TEXT) and d.GetLayer() == silk_layer]
        blocked += [bbox(t, 0.1) for t in board.GetTracks() if t.Type() == pcbnew.PCB_VIA_T]
        if not back:  # the module's two pin headers lie on the top side
            blocked += [(0, 0, 2.8, 23.2), (15.2, 0, 18.0, 23.2)]
        mine = []
        for fp in board.GetFootprints():
            blocked += [bbox(p, 0.1) for p in fp.Pads() if p.IsOnLayer(cu)]
            if fp.IsFlipped() != back:
                continue
            mine.append(fp)
            blocked += [bbox(g, 0.05) for g in fp.GraphicalItems() if g.GetLayer() == silk_layer]
            if fp.GetReference() != "U1":
                blocked.append(hull([bbox(p) for p in fp.Pads()]))  # under the part
        for fp in sorted(mine, key=lambda f: f.GetReference()):
            ref = fp.Reference()
            ref.SetTextSize(pcbnew.VECTOR2I(MM(0.8), MM(0.8)))
            ref.SetTextThickness(MM(0.12))
            if fp.GetReference() in NO_REF:
                ref.SetVisible(False)
                continue
            if fp.GetReference() in REF_AT:
                x, y, a = REF_AT[fp.GetReference()]
                ref.SetTextAngleDegrees(a)
                ref.SetPosition(pt(x, y))
                blocked.append(bbox(ref, 0.1))
                placed.append(fp.GetReference())
                continue
            bl, bt, br, bb = hull([bbox(p) for p in fp.Pads()]
                                  + [bbox(g) for g in fp.GraphicalItems() if g.GetLayer() == silk_layer])
            cx, cy = (bl + br) / 2, (bt + bb) / 2
            ref.SetTextAngleDegrees(0)
            ref.SetPosition(pt(cx, cy))
            rw, rh = (lambda b: ((b[2] - b[0]) / 2 + 0.15, (b[3] - b[1]) / 2 + 0.15))(bbox(ref))
            reach_x, reach_y = (br - bl) / 2 + rw, (bb - bt) / 2 + rw
            spots = []
            for out in (0.0, 0.4, 0.8):
                for k in range(int(max(reach_x, reach_y) / 0.3) + 1):
                    for sft in ((0.0,) if k == 0 else (0.3 * k, -0.3 * k)):
                        if abs(sft) <= reach_x:
                            spots += [(out, abs(sft), cx + sft, bt - rh - out, 0), (out, abs(sft), cx + sft, bb + rh + out, 0)]
                        if abs(sft) <= reach_y:
                            spots += [(out, abs(sft), bl - rh - out, cy + sft, 90), (out, abs(sft), br + rh + out, cy + sft, 90)]
                        if abs(sft) <= (bb - bt) / 2 + rh:
                            spots += [(out, abs(sft), bl - rw - out, cy + sft, 0), (out, abs(sft), br + rw + out, cy + sft, 0)]
            for _out, _slide, x, y, a in sorted(spots, key=lambda c: c[:2]):
                ref.SetTextAngleDegrees(a)
                ref.SetPosition(pt(x, y))
                b = bbox(ref)
                inside = BOARD_X0 + 0.3 <= b[0] and b[2] <= BOARD_X0 + w - 0.3 and 0.3 <= b[1] and b[3] <= h - 0.3
                if inside and not any(hits(b, o) for o in blocked):
                    blocked.append(bbox(ref, 0.1))
                    placed.append(fp.GetReference())
                    break
            else:
                ref.SetVisible(False)
                hidden.append(fp.GetReference())
    print("reference designators on the silkscreen:", " ".join(sorted(placed)) or "-")
    print("without one (no room):", " ".join(sorted(hidden)) or "-")


def finish():
    board = pcbnew.LoadBoard(PCB)
    # Top, on the part of the board the module leaves free: the six lines of both connectors, in
    # their order from left to right as seen from this side.
    silk(board, "SIG KL30 LIN", 4.7, 30.44)
    silk(board, "GND CL CH", 4.7, 31.54)
    # Bottom: the connector names and the revision in the strip outside the right pin row, each
    # name at its end of the board, and the first and last line next to each connector.
    silk(board, "CAR", 18.2, 1.75, angle=90, back=True)
    silk(board, "rev D", 18.2, 11.75, angle=90, back=True)
    silk(board, "WHEEL", 18.2, 21.3, angle=90, back=True)
    silk(board, "SIG", 3.85, 5.65, back=True)
    silk(board, "CH", 13.5, 5.65, back=True)
    silk(board, "SIG", 1.3, 30.9, back=True)
    silk(board, "CH", 15.15, 29.6, angle=90, back=True)
    place_refs(board)
    pcbnew.SaveBoard(PCB, board)
    print("finished")


def pads():
    """Print every pad's position in the board frame: the numbers routes.py is written against."""
    board = pcbnew.LoadBoard(PCB)
    for fp in sorted(board.GetFootprints(), key=lambda f: f.GetReference()):
        side = "B" if fp.IsFlipped() else "F"
        c = fp.GetCourtyard(pcbnew.B_CrtYd if fp.IsFlipped() else pcbnew.F_CrtYd).BBox()
        cx0, cy0 = rel(pcbnew.VECTOR2I(c.GetLeft(), c.GetTop()))
        cx1, cy1 = rel(pcbnew.VECTOR2I(c.GetRight(), c.GetBottom()))
        print(f"{fp.GetReference()} [{side}] courtyard x {cx0:.2f}..{cx1:.2f}  y {cy0:.2f}..{cy1:.2f}")
        for p in fp.Pads():
            b = p.GetBoundingBox()
            bx0, by0 = rel(pcbnew.VECTOR2I(b.GetLeft(), b.GetTop()))
            bx1, by1 = rel(pcbnew.VECTOR2I(b.GetRight(), b.GetBottom()))
            x, y = rel(p.GetPosition())
            print(f"   {p.GetNumber():>3} ({x:7.3f}, {y:7.3f})  x {bx0:.3f}..{bx1:.3f}  y {by0:.3f}..{by1:.3f}"
                  f"  {p.GetNetname().lstrip('/')}")


if __name__ == "__main__":
    {"place": place, "route": route, "finish": finish, "pads": pads}[sys.argv[1]]()
