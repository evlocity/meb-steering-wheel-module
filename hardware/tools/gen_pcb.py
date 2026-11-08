"""Build adapter.kicad_pcb from netlist.py. Run with KiCad's python.

  place  - new board: outline, footprints, nets (overwrites adapter.kicad_pcb)
  route  - export DSN, run Freerouting, import SES
  finish - silkscreen labels
  labels [board] - only redo the net labels along the traces (safe on the hand-routed board)
"""
import glob
import math
import os
import re
import subprocess
import sys

import pcbnew

sys.path.insert(0, os.path.dirname(__file__))
from gen_sch import lib_symbol, uid  # noqa: E402
from sexpr import find, find1  # noqa: E402
from netlist import BOARD, PARTS  # noqa: E402

HW = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PCB = os.path.join(HW, "adapter.kicad_pcb")
KICAD_FP = os.environ.get("KICAD_FP", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\footprints")
FREEROUTING = os.environ.get("FREEROUTING_JAR", r"C:\Users\Windows\tools\freerouting.jar")
MM = pcbnew.FromMM


def pt(x, y):
    return pcbnew.VECTOR2I(MM(x), MM(y))


def fp_path(lib):
    return os.path.join(HW, "lib", "adapter.pretty") if lib == "adapter" else os.path.join(KICAD_FP, lib + ".pretty")


def rect_poly(zone, x0, y0, x1, y1):
    ol = zone.Outline()
    ol.NewOutline()
    for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        ol.Append(MM(x), MM(y))


STUB = 0.5  # mm a track runs straight out of a pad before its first bend


def exit_dir(pad):
    """((ux, uy), half): unit vector straight out of the pad (board frame) and the pad's half length along
    it, or None when the pad has no clear exit side."""
    fp = pad.GetParentFootprint()
    th = math.radians(fp.GetOrientationDegrees())
    c, s = math.cos(th), math.sin(th)
    dx = pcbnew.ToMM(pad.GetPosition().x - fp.GetPosition().x)
    dy = pcbnew.ToMM(pad.GetPosition().y - fp.GetPosition().y)
    lx, ly = dx * c - dy * s, dx * s + dy * c  # pad offset in the footprint frame
    sx, sy = pcbnew.ToMM(pad.GetSize().x), pcbnew.ToMM(pad.GetSize().y)
    if round(pad.GetFPRelativeOrientation().AsDegrees()) % 180 == 90:
        sx, sy = sy, sx
    if abs(lx) < 0.05 and abs(ly) < 0.05:
        return None
    if fp.GetReference() == "U1" or abs(lx) >= 2 * abs(ly) or (abs(ly) < 2 * abs(lx) and sx >= 1.25 * sy):
        ax, ay, half = math.copysign(1, lx), 0.0, sx / 2
    elif abs(ly) >= 2 * abs(lx) or sy >= 1.25 * sx:
        ax, ay, half = 0.0, math.copysign(1, ly), sy / 2
    else:
        return None
    return (ax * c + ay * s, -ax * s + ay * c), half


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


def straighten_exits(board):
    """Make each trace leave its pad straight for STUB mm before it bends, wherever that stays clear.

    Tried in order on the run of segments leaving a pad: shift the bends outward until a later segment
    along the exit direction absorbs the offset; shorten a 45-degree piece that runs into a perpendicular
    one; or, for a run between two pads facing the same way, move the run out with a stub at each end."""
    x0, y0, x1, y1 = BOARD
    kx, ky = PARTS["U1"][5][:2]
    pads = [p for fp in board.GetFootprints() for p in fp.Pads()]
    clear = MM(0.205)
    removed = []
    gaps = body_gaps(board)

    def drop(t):  # keep the proxy alive: SWIG otherwise frees the item while other proxies still use it
        board.Remove(t)
        removed.append(t)

    def mm(v):
        return pcbnew.ToMM(v.x), pcbnew.ToMM(v.y)

    def uid_of(t):  # SWIG hands out a new proxy per call, so compare by UUID
        return t.m_Uuid.AsString()

    def is_via(t):
        return t.Type() == pcbnew.PCB_VIA_T

    def dot(a, b):
        return a[0] * b[0] + a[1] * b[1]

    def add(a, d, k=1.0):
        return a[0] + d[0] * k, a[1] + d[1] * k

    def unit(a, b):
        d = math.dist(a, b)
        return ((b[0] - a[0]) / d, (b[1] - a[1]) / d) if d > 1e-6 else (0.0, 0.0)

    def pad_at(p, net, layer):
        v = pt(*p)
        return next((q for q in pads if q.GetNetCode() == net and q.IsOnLayer(layer) and q.HitTest(v)), None)

    def far_end(t, v):
        return t.GetEnd() if (t.GetStart().x, t.GetStart().y) == (v.x, v.y) else t.GetStart()

    def endpoint_map(layer):
        ends = {}
        for t in board.GetTracks():
            if t.IsOnLayer(layer):
                for v in {(t.GetStart().x, t.GetStart().y), (t.GetEnd().x, t.GetEnd().y)}:
                    ends.setdefault(v, []).append(t)
        return ends

    def track(a, b, width, net, layer):
        t = pcbnew.PCB_TRACK(board)
        t.SetStart(pt(*a))
        t.SetEnd(pt(*b))
        t.SetWidth(width)
        t.SetLayer(layer)
        t.SetNetCode(net)
        return t

    def fits(segments, width, net, layer, skip):
        for a, b in segments:
            n = max(2, int(math.dist(a, b) / 0.05))
            for i in range(n + 1):
                x, y = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
                if not (x0 + 0.65 <= x <= x1 - 0.65 and y0 + 0.65 <= y <= y1 - 0.65):
                    return False
                if abs(x - kx) < 6.5 and abs(y - ky) < 11.75:  # module keep-out
                    return False
                hw = pcbnew.ToMM(width) / 2
                if layer == pcbnew.F_Cu and any(g[0] - hw < x < g[2] + hw and g[1] - hw < y < g[3] + hw for g in gaps):
                    return False  # under a part's body
            shape = track(a, b, width, net, layer).GetEffectiveShape(layer)
            if any(p.GetNetCode() != net and p.IsOnLayer(layer) and shape.Collide(p.GetEffectiveShape(layer), clear)
                   for p in pads):
                return False
            if any(uid_of(o) not in skip and o.GetNetCode() != net and o.IsOnLayer(layer)
                   and shape.Collide(o.GetEffectiveShape(layer), clear) for o in board.GetTracks()):
                return False
        return True

    def merge_fragments(layer):
        """Join the collinear pieces the router leaves at plain vertices; drop zero-length pieces and
        pieces that lie entirely inside a pad of their own net."""
        doomed = [t for t in board.GetTracks() if not is_via(t) and not t.IsLocked() and t.IsOnLayer(layer)
                  and (t.GetStart() == t.GetEnd()
                       or any(p.GetNetCode() == t.GetNetCode() and p.IsOnLayer(layer)
                              and p.HitTest(t.GetStart()) and p.HitTest(t.GetEnd()) for p in pads))]
        for t in doomed:
            drop(t)
        while True:
            for (vx, vy), ts in endpoint_map(layer).items():
                if len(ts) != 2 or any(is_via(t) or t.IsLocked() for t in ts) \
                        or ts[0].GetNetCode() != ts[1].GetNetCode() or ts[0].GetWidth() != ts[1].GetWidth():
                    continue
                v = (pcbnew.ToMM(vx), pcbnew.ToMM(vy))
                a, b = (mm(far_end(t, pcbnew.VECTOR2I(vx, vy))) for t in ts)
                if pad_at(v, ts[0].GetNetCode(), layer) is None and dot(unit(a, v), unit(v, b)) > 0.99999:
                    ts[0].SetStart(pt(*a))
                    ts[0].SetEnd(pt(*b))
                    drop(ts[1])
                    break
            else:
                return

    def chain(first, pad, layer):
        """Points and segments from the pad along `first`, up to a junction, via, pad or 5 segments."""
        ends = endpoint_map(layer)
        here = first.GetStart() if pad.HitTest(first.GetStart()) else first.GetEnd()
        pts, segs, cur = [mm(here)], [], first
        while len(segs) < 5:
            nxt = far_end(cur, here)
            segs.append(cur)
            pts.append(mm(nxt))
            others = [t for t in ends.get((nxt.x, nxt.y), []) if uid_of(t) != uid_of(cur)]
            if len(others) != 1 or is_via(others[0]) or others[0].IsLocked() \
                    or pad_at(pts[-1], pad.GetNetCode(), layer):
                break
            cur, here = others[0], nxt
        return pts, segs

    def need_for(pad, p0):
        u, half = exit_dir(pad)
        return dot(add(mm(pad.GetPosition()), u, half), u) - dot(p0, u) + STUB

    def plan(pad, pts, layer):
        """(new points, how many leading segments they replace, pieces to clearance-check) or None."""
        # A run between two pads that face the same way (the J1-J2 pass-through lines): leave both
        # centres straight and join the stubs.
        c = mm(pad.GetPosition())
        end = pad_at(pts[-1], pad.GetNetCode(), layer)
        ex = exit_dir(pad)
        if ex and end is not None and exit_dir(end) is not None and dot(exit_dir(end)[0], ex[0]) > 0.999:
            u, ce = ex[0], mm(end.GetPosition())
            if abs(dot(add(ce, c, -1), u)) < 0.002 and all(abs(dot(unit(a, b), u)) < 0.01 for a, b in zip(pts, pts[1:])):
                s = max(need_for(pad, c), need_for(end, ce))
                new = [c, add(c, u, s), add(ce, u, s), ce]
                if new != [c] + pts[1:]:
                    return new, len(pts) - 1, list(zip(new, new[1:]))
        # Otherwise first make the trace end at the pad centre, on the pad's centre line.
        if math.dist(pts[0], c) > 0.002:
            d0 = unit(pts[0], pts[1])
            rel = add(c, pts[0], -1)
            o = add(rel, d0, -dot(rel, d0))  # how far the centre sits off the segment's line
            if math.hypot(*o) < 0.002:
                return [c, pts[1]], 1, [(c, pts[0])]
            on = unit((0.0, 0.0), o)
            if len(pts) >= 3:
                d1 = unit(pts[1], pts[2])
                if abs(dot(d1, on)) > 0.999 and (dot(d1, on) < 0 or math.dist(pts[1], pts[2]) > math.hypot(*o) + 0.05):
                    p1 = add(pts[1], o)  # the next segment absorbs the shift
                    return [c, p1, pts[2]], 2, [(c, p1)] + ([(p1, pts[1])] if dot(d1, on) < 0 else [])
            ex = exit_dir(pad)
            a = need_for(pad, c) if ex and dot(d0, ex[0]) > 0.999 else \
                max(pcbnew.ToMM(pad.GetSize().x), pcbnew.ToMM(pad.GetSize().y)) / 2 + STUB
            if dot(add(pts[1], c, -1), d0) > a + 0.05:  # else a small jog back onto the old line
                x = add(c, d0, a)
                y = add(x, o, -1)
                return [c, x, y, pts[1]], 1, [(c, x), (x, y)]
            return None
        if exit_dir(pad) is None:
            return None
        u, _half = exit_dir(pad)
        need = need_for(pad, pts[0])
        d0 = unit(pts[0], pts[1])
        straight = math.dist(pts[0], pts[1]) if dot(d0, u) > 0.999 else 0.0
        if straight >= need - 0.01:
            return None
        s = need - straight
        for j in range(1, len(pts) - 1):
            if dot(unit(pts[j], pts[j + 1]), u) > 0.999 and math.dist(pts[j], pts[j + 1]) > s + 0.05:
                new = [pts[0]] + ([] if straight else [add(pts[0], u, s)]) \
                    + [add(p, u, s) for p in pts[1:j + 1]] + [pts[j + 1]]
                return new, j + 1, list(zip(new, new[1:]))[:-1]  # the last piece lies on the old segment
        if not straight and len(pts) >= 3 and abs(dot(d0, u) - math.sqrt(0.5)) < 0.01:
            side = unit((0.0, 0.0), add(d0, u, -dot(d0, u)))
            if dot(unit(pts[1], pts[2]), side) > 0.999 and dot(add(pts[1], pts[0], -1), u) > s + 0.05:
                q, x = add(pts[0], u, s), add(pts[1], side, -s)
                return [pts[0], q, x, pts[2]], 2, [(pts[0], q), (q, x), (x, pts[1])]
        end = pad_at(pts[-1], pad.GetNetCode(), layer)
        if end is not None and exit_dir(end) is not None and dot(exit_dir(end)[0], u) > 0.999 \
                and all(abs(dot(unit(a, b), u)) < 0.01 for a, b in zip(pts, pts[1:])):
            s = max(s, need_for(end, pts[-1]))
            new = [pts[0]] + [add(p, u, s) for p in pts] + [pts[-1]]
            return new, len(pts) - 1, list(zip(new, new[1:]))
        return None

    def unjog(layer):
        """Straighten short dog-legs A-B-C-D (AB and CD running the same way, BC short and across) by
        moving the CD run onto AB's line, where the segment after D absorbs the shift."""
        count = 0
        for _ in range(80):
            ends = endpoint_map(layer)

            def single(t, v):
                """The one other plain track at v, or None at a pad, via, junction or open end."""
                o = [x for x in ends.get((v.x, v.y), []) if uid_of(x) != uid_of(t)]
                if len(o) != 1 or is_via(o[0]) or o[0].IsLocked() or pad_at(mm(v), t.GetNetCode(), layer):
                    return None
                return o[0]

            changed = False
            for t in board.GetTracks():
                if is_via(t) or t.IsLocked() or not t.IsOnLayer(layer) or t.GetLength() > MM(1.6):
                    continue
                for bv, cv in ((t.GetStart(), t.GetEnd()), (t.GetEnd(), t.GetStart())):
                    a, c = single(t, bv), single(t, cv)
                    if a is None or c is None or a.GetWidth() != t.GetWidth() or c.GetWidth() != t.GetWidth():
                        continue
                    A, B, C = mm(far_end(a, bv)), mm(bv), mm(cv)
                    dv = far_end(c, cv)
                    D = mm(dv)
                    if dot(unit(A, B), unit(C, D)) < 0.999 or abs(dot(unit(A, B), unit(B, C))) > 0.001:
                        continue
                    e, via, elayer = single(c, dv), None, layer
                    if e is None:  # a via at D can move along, if its other-layer trace absorbs the shift
                        at_d = [x for x in ends.get((dv.x, dv.y), []) if uid_of(x) != uid_of(c)]
                        if len(at_d) != 1 or not is_via(at_d[0]) or at_d[0].IsLocked():
                            continue
                        via, elayer = at_d[0], (pcbnew.B_Cu if layer == pcbnew.F_Cu else pcbnew.F_Cu)
                        fl = [x for x in endpoint_map(elayer).get((dv.x, dv.y), []) if not is_via(x)]
                        if len(fl) != 1 or fl[0].IsLocked():
                            continue
                        e = fl[0]
                    elif e.GetWidth() != t.GetWidth():
                        continue
                    E = mm(far_end(e, dv))
                    jog = add(C, B, -1)
                    D2 = add(D, jog, -1)
                    if abs(abs(dot(unit(D, E), unit((0.0, 0.0), jog))) - 1) > 0.001:
                        if via is None:
                            continue
                        # The via's other-layer trace runs the other way: the jog moves to that side.
                        width, net = t.GetWidth(), t.GetNetCode()
                        skip = {uid_of(x) for x in (a, t, c, via)}
                        if not (fits([(B, D2)], width, net, layer, skip)
                                and fits([(D2, D)], e.GetWidth(), net, elayer, skip)
                                and all(fits([(D2, D2)], MM(0.6), net, ly, skip) for ly in (pcbnew.F_Cu, pcbnew.B_Cu))):
                            continue
                        ewidth = e.GetWidth()
                        for x in (a, t, c):
                            drop(x)
                        board.Add(track(A, D2, width, net, layer))
                        board.Add(track(D2, D, ewidth, net, elayer))
                        via.SetPosition(pt(*D2))
                        count += 1
                        changed = True
                        break
                    if math.dist(D2, E) < 0.01 or dot(add(E, D2, -1), add(E, D, -1)) <= 0:
                        continue
                    width, net = t.GetWidth(), t.GetNetCode()
                    skip = {uid_of(x) for x in (a, t, c, e) + ((via,) if via else ())}
                    longer = [(D2, D)] if math.dist(D2, E) > math.dist(D, E) else []
                    if not fits([(B, D2)] + (longer if elayer == layer else []), width, net, layer, skip) \
                            or (via and not (fits(longer, e.GetWidth(), net, elayer, skip)
                                             and all(fits([(D2, D2)], MM(0.6), net, ly, skip)
                                                     for ly in (pcbnew.F_Cu, pcbnew.B_Cu)))):
                        continue
                    ewidth = e.GetWidth()
                    for x in (a, t, c, e):
                        drop(x)
                    board.Add(track(A, D2, width, net, layer))
                    board.Add(track(D2, E, ewidth, net, elayer))
                    if via:
                        via.SetPosition(pt(*D2))
                    count += 1
                    changed = True
                    break
                if changed:
                    break
            if not changed:
                return count
        return count

    done = 0
    for layer in (pcbnew.F_Cu, pcbnew.B_Cu):
        merge_fragments(layer)
        for pad in pads:
            if not pad.IsOnLayer(layer) or not pad.GetNetname().startswith("/"):
                continue
            net = pad.GetNetCode()
            for _ in range(8):
                for first in [t for t in board.GetTracks() if not is_via(t) and t.IsOnLayer(layer)
                              and t.GetNetCode() == net and not t.IsLocked()
                              and pad.HitTest(t.GetStart()) != pad.HitTest(t.GetEnd())]:
                    pts, segs = chain(first, pad, layer)
                    p = plan(pad, pts, layer)
                    if p is None:
                        continue
                    new, n, check = p
                    width = segs[0].GetWidth()
                    if any(t.GetWidth() != width for t in segs[:n]) \
                            or not fits(check, width, net, layer, {uid_of(t) for t in segs[:n]}):
                        continue
                    for t in segs[:n]:
                        drop(t)
                    for a, b in zip(new, new[1:]):
                        if math.dist(a, b) > 1e-4:
                            board.Add(track(a, b, width, net, layer))
                    done += 1
                    break
                else:
                    break
        done += unjog(layer)
        merge_fragments(layer)
    return done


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
                if ref in ("U1", "J1") and net == "GND":  # pads squeezed by the edge or tracks
                    pad.SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
            elif num in names:
                # Match the net name eeschema gives a no-connect pin, so schematic parity is clean.
                pin = names[num]
                nc_name = f"unconnected-({ref}-{pin}-Pad{num})" if pin else f"unconnected-({ref}-Pad{num})"
                nc = pcbnew.NETINFO_ITEM(board, nc_name)
                board.Add(nc)
                pad.SetNet(nc)

    # No tracks between the RP2040-Zero's socket rows: everything routes around the module.
    ux, uy = PARTS["U1"][5][:2]
    keep = pcbnew.ZONE(board)
    keep.SetIsRuleArea(True)
    keep.SetDoNotAllowTracks(True)
    keep.SetDoNotAllowVias(True)
    keep.SetDoNotAllowPads(False)
    keep.SetDoNotAllowFootprints(False)
    keep.SetLayerSet(pcbnew.LSET.AllCuMask())
    rect_poly(keep, ux - 6.5, uy - 11.75, ux + 6.5, uy + 11.75)
    board.Add(keep)
    # Nor under the parts' bodies on the top: a crossing there goes around or via the bottom instead.
    top = pcbnew.LSET()
    top.AddLayer(pcbnew.F_Cu)
    for x0g, y0g, x1g, y1g in body_gaps(board):
        gap = pcbnew.ZONE(board)
        gap.SetIsRuleArea(True)
        gap.SetDoNotAllowTracks(True)
        gap.SetDoNotAllowVias(True)
        gap.SetDoNotAllowPads(False)
        gap.SetDoNotAllowFootprints(False)
        gap.SetLayerSet(top)
        rect_poly(gap, x0g, y0g, x1g, y1g)
        board.Add(gap)
    # 5V and GND leave the left socket row and go around the module's top edge; Freerouting
    # doesn't find that detour on its own. Locked tracks are kept as-is by the router.
    for net, pts in (("+5V", [(ux - 7.62, uy - 10.16), (ux - 7.62, uy - 12.6), (ux + 9.0, uy - 12.6)]),
                     ("GND", [(ux - 7.62, uy - 7.62), (ux - 9.32, uy - 7.62), (ux - 9.32, uy - 13.8),
                              (ux + 9.0, uy - 13.8)])):
        for a, b in zip(pts, pts[1:]):
            t = pcbnew.PCB_TRACK(board)
            t.SetStart(pt(*a))
            t.SetEnd(pt(*b))
            t.SetWidth(MM(0.4))
            t.SetLayer(pcbnew.F_Cu)
            t.SetNet(nets[net])
            t.SetLocked(True)
            board.Add(t)
    pcbnew.SaveBoard(PCB, board)
    print("placed", len(PARTS), "footprints,", len(nets), "nets")


def java():
    for pattern in (r"C:\Program Files\Microsoft\jdk-*\bin\java.exe", r"C:\Program Files\Java\*\bin\java.exe"):
        hits = sorted(glob.glob(pattern))
        if hits:
            return hits[-1]
    return "java"


def route():
    board = pcbnew.LoadBoard(PCB)
    dsn = PCB.replace(".kicad_pcb", ".dsn")
    if not pcbnew.ExportSpecctraDSN(board, dsn):
        raise SystemExit("DSN export failed")
    with open(dsn) as f:
        base = f.read()

    def settings(snap):
        # Bottom traces and vias cost the router extra, so the bottom only carries crossings.
        return (f"    (snap_angle {snap})\n"
                "    (autoroute_settings (vias on) (via_costs 600) (start_ripup_costs 100)\n"
                "      (layer_rule F.Cu (active on) (preferred_direction horizontal)"
                " (preferred_direction_trace_costs 1.0) (against_preferred_direction_trace_costs 1.0))\n"
                "      (layer_rule B.Cu (active on) (preferred_direction vertical)"
                " (preferred_direction_trace_costs 10.0) (against_preferred_direction_trace_costs 10.0)))\n")

    # Freerouting is not deterministic: keep the complete result with the least bottom copper.
    # 45-degree traces only if no horizontal/vertical attempt completes.
    best = None
    for snap in ("ninety_degree", "fortyfive_degree"):
        with open(dsn, "w") as f:
            f.write(base.replace("    (boundary\n", settings(snap) + "    (boundary\n", 1))
        for attempt in range(1, 7):
            ses = PCB.replace(".kicad_pcb", f".{attempt}.ses")
            if os.path.exists(ses):
                os.remove(ses)
            out = subprocess.run([java(), "-jar", FREEROUTING, "-de", dsn, "-do", ses, "-mp", "200",
                                  "--gui.enabled=false"], check=True, timeout=1800, capture_output=True, text=True).stdout
            open_nets = set(re.findall(r"Net '([^']+)' \(\d+ unrouted", out))
            if open_nets or not os.path.exists(ses):
                print(f"{snap} attempt {attempt}: unrouted {sorted(open_nets)}", flush=True)
                continue
            with open(ses) as f:
                text = f.read()
            score = 4 * text.count("(via ") + len(re.findall(r"\(path B\.Cu", text))
            print(f"{snap} attempt {attempt}: {text.count('(via ')} vias, score {score}", flush=True)
            if best is None or score < best[0]:
                best = (score, ses)
            if score <= 6:
                break
        if best:
            break
    if best is None:
        raise SystemExit("Freerouting left connections unrouted")
    if not pcbnew.ImportSpecctraSES(board, best[1]):
        raise SystemExit("SES import failed")
    for f in glob.glob(PCB.replace(".kicad_pcb", ".*.ses")):
        os.remove(f)
    for t in board.GetTracks():  # Freerouting necks some traces to 0.15 mm, below the board minimum
        if t.Type() == pcbnew.PCB_TRACE_T and t.GetWidth() < MM(0.2):
            t.SetWidth(MM(0.2))
    pcbnew.SaveBoard(PCB, board)
    print("pad exits straightened:", straighten_exits(board))
    pcbnew.SaveBoard(PCB, board)
    print("routed:", sum(1 for _ in board.GetTracks()), "tracks/vias")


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


def place_refs(board):
    """Put each reference designator next to its part where it overlaps no pad, silkscreen or board
    edge: above, below, left or right of its pads and outline, in that order."""
    x0, y0, x1, y1 = BOARD

    def box(item, grow=0.0):
        b = item.GetBoundingBox()
        return (pcbnew.ToMM(b.GetLeft()) - grow, pcbnew.ToMM(b.GetTop()) - grow,
                pcbnew.ToMM(b.GetRight()) + grow, pcbnew.ToMM(b.GetBottom()) + grow)

    def hits(a, b):
        return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

    blocked = [box(d, 0.1) for d in board.GetDrawings()
               if isinstance(d, pcbnew.PCB_TEXT) and d.GetLayer() == pcbnew.F_SilkS]
    for fp in board.GetFootprints():
        blocked += [box(p, 0.1) for p in fp.Pads()]
        blocked += [box(g, 0.05) for g in fp.GraphicalItems() if g.GetLayer() == pcbnew.F_SilkS]
    for fp in sorted(board.GetFootprints(), key=lambda f: f.GetReference()):
        ref = fp.Reference()
        if fp.GetReference() in ("U1", "J1", "J2") or not ref.IsVisible():
            continue
        own = [box(p) for p in fp.Pads()] + [box(g) for g in fp.GraphicalItems() if g.GetLayer() == pcbnew.F_SilkS]
        bl, bt = min(o[0] for o in own), min(o[1] for o in own)
        br, bb = max(o[2] for o in own), max(o[3] for o in own)
        cx, cy = (bl + br) / 2, (bt + bb) / 2
        ref.SetTextAngleDegrees(0)
        w, h = (lambda b: ((b[2] - b[0]) / 2 + 0.15, (b[3] - b[1]) / 2 + 0.15))(box(ref))
        for x, y, a in ((cx, bt - h, 0), (cx, bb + h, 0), (bl - h, cy, 90), (br + h, cy, 90),
                        (bl - w, cy, 0), (br + w, cy, 0)):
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
    for z in list(board.Zones()):
        if not z.GetIsRuleArea():
            board.Remove(z)
    for d in list(board.GetDrawings()):
        if isinstance(d, pcbnew.PCB_TEXT):
            board.Remove(d)

    # No copper pour: GND is routed as traces like every other net. All text is on the top, except
    # the board name, which is on both sides.
    # Pin labels left of each connector's pads, connector name at the outer end (J1 top, J2 bottom).
    for ref, title, side in (("J1", "CAR", -1), ("J2", "WHEEL", 1)):
        fp = board.FindFootprintByReference(ref)
        fp.Reference().SetVisible(False)
        pads = [p for p in fp.Pads() if p.GetNumber().isdigit()]
        x = min(pcbnew.ToMM(p.GetBoundingBox().GetLeft()) for p in pads) - 0.3
        ys = []
        for pad in pads:
            ys.append(pcbnew.ToMM(pad.GetPosition().y))
            silk(board, PARTS[ref][3].get(int(pad.GetNumber()), "NC").split("_")[0], x, ys[-1], right=True)
        silk(board, title, x, (min(ys) - 1.5) if side < 0 else (max(ys) + 1.5), right=True)
    # Under the module, between the socket rows.
    ux, uy = PARTS["U1"][5][:2]
    silk(board, "ID LIN light adapter rev A", ux, uy + 1.0, angle=90)
    silk(board, "ID LIN light adapter rev A", ux, uy + 1.0, angle=90, back=True)
    place_refs(board)
    net_labels(board)

    pcbnew.SaveBoard(PCB, board)
    print("finished")


if __name__ == "__main__":
    {"place": place, "route": route, "finish": finish, "labels": labels}[sys.argv[1]]()
