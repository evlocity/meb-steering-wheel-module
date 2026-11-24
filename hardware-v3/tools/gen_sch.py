"""Generate adapter-v3.kicad_sch and the project symbol library from netlist.py."""
import copy
import os
import uuid

from netlist import MODULE_PINS, PARTS, PWR_FLAGS, TEXT_NOTES
from sexpr import Sym, dump, find, find1, parse

KICAD_SYM = os.environ.get("KICAD_SYM", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\symbols")
OUT = os.path.join(os.path.dirname(__file__), "..")
PROJECT = "adapter-v3"
MODULE = "ESP32-S3-Zero"
ROOT_UUID = str(uuid.uuid5(uuid.NAMESPACE_URL, "id3-lin-adapter-v3-root"))


def uid(*parts):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "id3-lin-adapter-v3/" + "/".join(map(str, parts))))


def S(x):
    return Sym(x)


def font(hide=False, justify=None):
    e = [S("effects"), [S("font"), [S("size"), 1.27, 1.27]]]
    if justify:
        e.append([S("justify")] + [S(j) for j in justify])
    if hide:
        e.append([S("hide"), S("yes")])
    return e


def module_symbol():
    pins = []
    for num, (name, etype) in MODULE_PINS.items():
        left = num <= 9
        idx = (num - 1) if left else (num - 10)
        x = -15.24 if left else 15.24
        y = 10.16 - 2.54 * idx
        pins.append([S("pin"), S(etype), S("line"), [S("at"), x, y, 0 if left else 180], [S("length"), 2.54],
                     [S("name"), name, font()], [S("number"), str(num), font()]])
    return [S("symbol"), MODULE,
            [S("pin_names"), [S("offset"), 1.016]],
            [S("exclude_from_sim"), S("no")], [S("in_bom"), S("yes")], [S("on_board"), S("yes")],
            [S("property"), "Reference", "U", [S("at"), 0, 13.97, 0], font()],
            [S("property"), "Value", MODULE, [S("at"), 0, -13.97, 0], font()],
            [S("property"), "Footprint", "adapter:" + MODULE, [S("at"), 0, 0, 0], font(hide=True)],
            [S("property"), "Datasheet", "https://www.waveshare.com/wiki/ESP32-S3-Zero", [S("at"), 0, 0, 0], font(hide=True)],
            [S("property"), "Description", "Waveshare ESP32-S3-Zero module, the 16 side pins that sit on the carrier",
             [S("at"), 0, 0, 0], font(hide=True)],
            [S("symbol"), MODULE + "_0_1",
             [S("rectangle"), [S("start"), -12.7, 12.7], [S("end"), 12.7, -12.7],
              [S("stroke"), [S("width"), 0.254], [S("type"), S("default")]], [S("fill"), [S("type"), S("background")]]]],
            [S("symbol"), MODULE + "_1_1"] + pins]


_libs = {}


def lib_symbol(lib_id):
    lib, name = lib_id.split(":")
    if lib == "adapter":
        sym = copy.deepcopy(module_symbol())
    else:
        if lib not in _libs:
            with open(os.path.join(KICAD_SYM, lib + ".kicad_sym"), encoding="utf8") as f:
                _libs[lib] = {s[1]: s for s in find(parse(f.read()), "symbol")}
        sym = flatten(_libs[lib], name)
    sym[1] = lib_id
    return sym


def flatten(syms, name):
    """Resolve (extends ...) into a standalone symbol, as KiCad does for the schematic cache."""
    s = copy.deepcopy(syms[name])
    ext = find1(s, "extends")
    if not ext:
        return s
    base = flatten(syms, ext[1])
    child_props = {p[1]: p for p in find(s, "property")}
    out = [S("symbol"), name]
    for item in base[2:]:
        if isinstance(item, list) and item and item[0] == "property" and item[1] in child_props:
            out.append(child_props.pop(item[1]))
        elif isinstance(item, list) and item and item[0] == "symbol":
            unit = copy.deepcopy(item)
            unit[1] = name + unit[1][len(base[1]):]
            out.append(unit)
        else:
            out.append(item)
    out.extend(child_props.values())
    return out


def pins_of(sym):
    res = {}
    for unit in find(sym, "symbol"):
        for p in find(unit, "pin"):
            at = find1(p, "at")
            res[find1(p, "number")[1]] = (float(at[1]), float(at[2]), int(float(at[3])) if len(at) > 3 else 0)
    return res


def rot(px, py, r):
    """Library coords (y up) rotated by r degrees CCW, returned in schematic coords (y down)."""
    r %= 360
    x, y = {0: (px, py), 90: (-py, px), 180: (-px, -py), 270: (py, -px)}[r]
    return x, -y


def label_angle(pin_angle, r):
    # Pin angle points from the connection point into the body; the label goes the other way.
    a = (pin_angle + r + 180) % 360
    return {0: 0, 90: 90, 180: 180, 270: 270}[a]


def instance(ref, lib_id, value, footprint, at, sym):
    x, y, r = at
    props = {p[1]: p for p in find(sym, "property")}
    out = [S("symbol"), [S("lib_id"), lib_id], [S("at"), x, y, r], [S("unit"), 1],
           [S("exclude_from_sim"), S("no")], [S("in_bom"), S("no" if ref.startswith("#") else "yes")],
           [S("on_board"), S("no" if ref.startswith("#") else "yes")], [S("dnp"), S("no")], [S("uuid"), uid("sym", ref)]]
    for key, val in (("Reference", ref), ("Value", value), ("Footprint", footprint), ("Datasheet", "")):
        lp = props.get(key)
        lat = find1(lp, "at") if lp else None
        lx, ly = (float(lat[1]), float(lat[2])) if lat else (0.0, 0.0)
        ox, oy = rot(lx, ly, r)
        hidden = key in ("Footprint", "Datasheet") or ref.startswith("#")
        out.append([S("property"), key, val, [S("at"), round(x + ox, 2), round(y + oy, 2), 0], font(hide=hidden)])
    for num in pins_of(sym):
        out.append([S("pin"), num, [S("uuid"), uid("pin", ref, num)]])
    out.append([S("instances"), [S("project"), PROJECT,
                                 [S("path"), "/" + ROOT_UUID, [S("reference"), ref], [S("unit"), 1]]]])
    return out


def main():
    lib_syms, items = {}, []

    def place(ref, lib_id, value, footprint, pinnets, at, mark_nc=True):
        if lib_id not in lib_syms:
            lib_syms[lib_id] = lib_symbol(lib_id)
        sym = lib_syms[lib_id]
        items.append(instance(ref, lib_id, value, footprint, at, sym))
        x, y, r = at
        for num, (px, py, pa) in pins_of(sym).items():
            dx, dy = rot(px, py, r)
            pt = [S("at"), round(x + dx, 2), round(y + dy, 2)]
            net = pinnets.get(int(num)) if num.isdigit() else None
            if net:
                la = label_angle(pa, r)
                just = ["right"] if la in (180, 270) else ["left"]
                items.append([S("label"), net, pt + [la], font(justify=just), [S("uuid"), uid("lbl", ref, num)]])
            elif mark_nc:
                items.append([S("no_connect"), pt, [S("uuid"), uid("nc", ref, num)]])

    for ref, (lib_id, value, fp, pinnets, sch, _pcb) in PARTS.items():
        place(ref, lib_id, value, fp, pinnets, sch)
    for ref, (net, (x, y)) in PWR_FLAGS.items():
        place(ref, "power:PWR_FLAG", "PWR_FLAG", "", {1: net}, (x, y, 0))
    for (x, y), text in TEXT_NOTES:
        items.append([S("text"), text, [S("exclude_from_sim"), S("no")], [S("at"), x, y, 0],
                      font(justify=["left", "bottom"]), [S("uuid"), uid("txt", text)]])

    sch = [S("kicad_sch"), [S("version"), 20250114], [S("generator"), "gen_sch_py"], [S("generator_version"), "1.0"],
           [S("uuid"), ROOT_UUID], [S("paper"), "A3"],
           [S("title_block"), [S("title"), "ID.3/ID.4 MQB button LIN light-frame adapter, ESP32"],
            [S("rev"), "C"], [S("comment"), 1, "Generated by hardware-v3/tools/gen_sch.py from netlist.py"]],
           [S("lib_symbols")] + list(lib_syms.values())] + items + [
           [S("sheet_instances"), [S("path"), "/", [S("page"), "1"]]], [S("embedded_fonts"), S("no")]]
    with open(os.path.join(OUT, PROJECT + ".kicad_sch"), "w", encoding="utf8", newline="\n") as f:
        f.write(dump(sch) + "\n")

    lib = [S("kicad_symbol_lib"), [S("version"), 20241209], [S("generator"), "gen_sch_py"],
           [S("generator_version"), "1.0"], module_symbol()]
    with open(os.path.join(OUT, "lib", "adapter.kicad_sym"), "w", encoding="utf8", newline="\n") as f:
        f.write(dump(lib) + "\n")


if __name__ == "__main__":
    main()
