"""Generate adapter-v4.kicad_sch and the project symbol library from netlist.py."""
import copy
import os
import uuid

from netlist import MODULE_PINS, PARTS, PWR_FLAGS, TEXT_NOTES
from sexpr import Sym, dump, find, find1, parse

KICAD_SYM = os.environ.get("KICAD_SYM", r"C:\Users\Windows\AppData\Local\Programs\KiCad\10.0\share\kicad\symbols")
OUT = os.path.join(os.path.dirname(__file__), "..")
PROJECT = "adapter-v4"
MODULE = "ESP32-S3-Zero"
# Project symbols made from a KiCad library symbol:
# name -> (library symbol, {pin: new name}, description, footprint, {pin: new electrical type}).
DERIVED = {"TCAN3413": ("Interface_CAN_LIN:TJA1051TK-3", {"8": "STB"},
                        "3.3 V CAN FD transceiver with standby pin, VSON-8 (TI TCAN3413DRB)",
                        "adapter:VSON-8-1EP_3x3mm_P0.65mm_EP1.65x2.4mm_Pin1Corner", {}),
           "GAQY412RS": ("Relay_SolidState:CPC1117N", {},
                         "Normally closed solid-state relay, 60 V 250 mA 2 ohm, SOP-4 (SUPSiC GAQY412RS)",
                         "Package_SO:SO-4_4.4x3.9mm_P2.54mm", {}),
           # Two controllers share SDO and the interrupt line: SDO is tri-state, INT set to open drain.
           "MCP2518FD": ("Interface_CAN_LIN:MCP2518FD-xQBB", {},
                         "CAN FD controller with SPI, VDFN-14 (Microchip MCP2518FD-x/QBB)",
                         "Package_DFN_QFN:DFN-14-1EP_3x4.5mm_P0.65mm_EP1.65x4.25mm",
                         {"4": "open_collector", "12": "tri_state"})}
ROOT_UUID = str(uuid.uuid5(uuid.NAMESPACE_URL, "id3-lin-adapter-v4-root"))


def uid(*parts):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "id3-lin-adapter-v4/" + "/".join(map(str, parts))))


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
    if lib == "adapter" and name in DERIVED:
        sym = derived_symbol(name)
    elif lib == "adapter":
        sym = copy.deepcopy(module_symbol())
    else:
        if lib not in _libs:
            with open(os.path.join(KICAD_SYM, lib + ".kicad_sym"), encoding="utf8") as f:
                _libs[lib] = {s[1]: s for s in find(parse(f.read()), "symbol")}
        sym = flatten(_libs[lib], name)
    sym[1] = lib_id
    return sym


def derived_symbol(name):
    base_id, pin_names, descr, footprint, pin_types = DERIVED[name]
    sym = lib_symbol(base_id)
    base = base_id.split(":")[1]
    sym[1] = name
    for unit in find(sym, "symbol"):
        unit[1] = name + unit[1][len(base):]
        for p in find(unit, "pin"):
            num = find1(p, "number")[1]
            if num in pin_names:
                find1(p, "name")[1] = pin_names[num]
            if num in pin_types:
                p[1] = S(pin_types[num])
    for p in find(sym, "property"):
        if p[1] == "Value":
            p[2] = name
        elif p[1] == "Description":
            p[2] = descr
        elif p[1] == "Footprint":
            p[2] = footprint
        elif p[1] in ("Datasheet", "ki_keywords"):
            p[2] = ""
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
        # Angle and justification as in the library: KiCad turns both along with the symbol.
        angle = float(lat[3]) if lat and len(lat) > 3 else 0
        just = find1(find1(lp, "effects") or [], "justify") if lp else None
        ox, oy = rot(lx, ly, r)
        hidden = key in ("Footprint", "Datasheet") or ref.startswith("#")
        out.append([S("property"), key, val, [S("at"), round(x + ox, 2), round(y + oy, 2), angle],
                    font(hide=hidden, justify=just[1:] if just else None)])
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
           [S("title_block"), [S("title"), "ID.3/ID.4 MQB button LIN light-frame adapter, ESP32 with CAN FD"],
            [S("rev"), "D"], [S("comment"), 1, "Generated by hardware-v4/tools/gen_sch.py from netlist.py"]],
           [S("lib_symbols")] + list(lib_syms.values())] + items + [
           [S("sheet_instances"), [S("path"), "/", [S("page"), "1"]]], [S("embedded_fonts"), S("no")]]
    with open(os.path.join(OUT, PROJECT + ".kicad_sch"), "w", encoding="utf8", newline="\n") as f:
        f.write(dump(sch) + "\n")

    lib = [S("kicad_symbol_lib"), [S("version"), 20241209], [S("generator"), "gen_sch_py"],
           [S("generator_version"), "1.0"], module_symbol()] + [derived_symbol(n) for n in DERIVED]
    with open(os.path.join(OUT, "lib", "adapter.kicad_sym"), "w", encoding="utf8", newline="\n") as f:
        f.write(dump(lib) + "\n")


if __name__ == "__main__":
    main()
