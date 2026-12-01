# Ordering and parts sourcing (rev A)

Where every part comes from, what the JLCPCB order contains, and what else is needed to
build, install and test two adapters. Prices and stock were checked on 4–8 November 2026
for delivery to the Netherlands; check them again before ordering. Design decisions are in
[design-log.md](design-log.md).

Everything here is about rev A. **Rev B** ([`hardware-v2/`](../hardware-v2/), README §3) has
not been quoted or ordered. It uses the same parts, so the parts list and LCSC numbers below
apply. The files to upload are `hardware-v2/fab/adapter-v2-gerbers.zip`,
`hardware-v2/fab/jlcpcb-bom.csv` and `hardware-v2/fab/jlcpcb-cpl.csv`. The board is
48.2 × 21.0 mm, and the placement check has to be done again: D4 and TVS1 are turned 180°
compared with rev A.

**Rev C** ([`hardware-v3/`](../hardware-v3/), the ESP32 board) is a different order: other
parts, 4 layers and parts on both sides. It is in [§4](#4-rev-c-the-esp32-board). **Rev D**
([`hardware-v4/`](../hardware-v4/), rev C with CAN FD) has not been quoted; what it changes
for the order is in [§5](#5-rev-d-the-esp32-board-with-can-fd).

## Status on 8 November 2026

| Item | Status |
|---|---|
| PCBs + assembly (JLCPCB) | New **blue** quote with the net labels, 5 assembled, $68.15, ready at Save to Cart (see §1). The black lines in the cart (also 5 assembled, $68.15) must be removed. **11 Nov: K1 is out of stock at JLCPCB, see §1** |
| Waveshare RP2040-Zero | Have |
| 9-pin female sockets | Have, not used: the module is soldered straight onto the board on its male headers |
| JST GH plug kit | Have |
| USB isolator | Have |
| Spare harness `14A 971 584` | **Still needed** |
| USB-C cable (and adapter) for the module | **Still needed** |
| Install supplies (heat-shrink, solder, conformal coating, harness tape) | **Still needed** |
| Bench: 12 V supply, logic analyser or scope | **Still needed** |
| Bench: LIN master | Not needed any more: bench-master firmware (README §4). Optional USB-LIN adapter in §3 |
| Car: multimeter, VCDS or OBDeleven | **Still needed** if not at hand |

---

## 1. PCBs and assembly: JLCPCB

### Why JLCPCB

- Every part on the BOM is in stock there, including the two that are hard to hand-solder:
  the regulator (TPS7B8150QDRVRQ1, 2 × 2 mm WSON with a pad underneath) and the bypass relay
  (CPC1117NTR). Stock on 4 Nov: TJA1021T/20 about 34,000, TPS7B8150 122, CPC1117N 827.
- **Stock on 11 Nov: CPC1117NTR (K1) is at 0, pre-order only.** TJA1021T/20 24,581,
  TPS7B8150 117, SMAJ26A 8,888, J1 34,550, J2 18,818. The quote from 8 Nov can't be built
  as it is. Options (pre-order, hand-solder K1, or an in-stock CPC1130N / CPC1135N) and the
  other points to settle before paying are in [design-log.md §17](design-log.md).
- Cheap for a few boards. The DDP shipping option ("duties paid") should mean the 21 % Dutch
  VAT is charged at checkout rather than on delivery; check that the cart shows it.
- **Alternative considered: Aisler** (Dutch company, boards made in Germany, free shipping).
  About €18.60 for 3 bare boards including VAT by their own price formula. Their assembly
  price only shows after uploading and is usually far above JLCPCB for small runs, and
  hand-soldering U4 is hard.

### The order

Current quote (uploaded 8 Nov, 19:43, project "adapter-gerbers"), stopped at Save to Cart:

| Part | Contents | Build time | Price |
|---|---|---|---|
| PCB | 5 boards, 2 layers, 53.3 × 26.4 mm, 1.6 mm, **blue**, white silkscreen, lead-free HASL, tented vias, order number removed | 24 hours (assembly orders) | $5.10 |
| Economic PCBA | **all 5 boards assembled**, top side only | 1–2 days | $63.05 |
| **Total before shipping and VAT** | | | **$68.15** |

- PCB breakdown: lead-free HASL $1.10, a $4.00 special offer. The colour costs nothing extra.
- Assembly breakdown: setup $8.24, stencil $1.55, parts $33.24, extended-part fees $18.54
  (6 × $3.09), SMT $0.57, nitrogen reflow soldering $0.91 (JLCPCB's default "Yes (for
  Economic)" in the advanced options).
- **Why 5 assembled:** Economic assembly on blue needs at least 5 boards. With blue and 2
  boards the form switches to Standard assembly (edge rails, much dearer). 2 assembled
  boards in black would be $49.13.
- Product description: "Research/Education/DIY/Entertainment → DIY (HS code 902300)".
- Confirm Parts Placement: left at No; the placement was checked in the viewer instead.

What the cart holds right now: the black version with the net labels (PCB **Y3-14025446A**
$5.10 + Economic PCBA **SMT026110862461-14025446A**, 5 assembled, $63.05 = $68.15). The
older green lines (Y2-14025446A, no net labels) are already gone. JLCPCB doesn't allow
changing the colour of a cart item ("Edit Order" greys out every other colour), so blue is a
fresh quote: save it to the cart and remove the black lines.
- Shipping: DHL Express (DDP) about $23.5, 2–4 business days. Cheaper: EuroPacket ($11.99,
  4–8 days) or Global Standard Direct Line ($6.64, 10–12 days). With DHL and 21 % VAT the
  blue order comes to roughly $111; the cart shows the exact figure. See "Cheaper for 1–2
  boards" below for the cheaper combinations.
- Minimum quantities mean a few spare parts arrive: J2 and TVS1 in 5s, the 0603 100 nF caps
  in 4s, the rest in 2s.
- The cart's merchandise total shows $0.00 until the lines are ticked.
- Older quotes (7 November, the 53.3 × 29.5 mm GH version; 8 November afternoon, green) and
  earlier "adapter-gerbers" uploads are still in the JLCPCB account's history.

### Checks done on JLCPCB's side (8 Nov uploads)

- Gerbers detected as 2 layers, 53.3 × 26.4 mm. Two layers are needed anyway: the module
  socket holes must be plated. The black preview shows the new net labels.
- All 16 BOM lines matched the intended LCSC parts, J1/J2 included.
- Placement viewer: every part on its pads, including the hand-moved R5, D4, U3, C4, C5, C6.
  Pin 1 correct on U2, U3, U4, K1, J1, J2; cathode band correct on D1, D4, TVS1. The BOM and
  placement files of the black upload are identical to the afternoon's green upload.
- Back silkscreen: the board name is there. JLCPCB's bottom view shows it seen through the
  board, which is why it looks mirrored.

### To finish the order

1. On the open quote's Quote & Order page, click **Save to Cart**.
2. In the cart, remove the two black lines and tick the two new blue ones.
3. Check shipping is **DHL Express (DDP)** to the Netherlands and that VAT is shown.
4. Pay.
5. If "Confirm Parts Placement" is on, approve the placement in the order history when
   JLCPCB asks. Earlier quotes had it on with "Do not confirm automatically" ticked, so the
   build waits for that approval.

### Re-uploading after a board change

1. In KiCad, save; then run `hardware\build.ps1 -ExportOnly` (ERC, DRC, exports; doesn't
   touch the hand routing). Upload `hardware/fab/adapter-gerbers.zip`.
2. Settings: 5 boards, 1.6 mm, **blue**, **LeadFree HASL**, no order number printed on the
   board, PCB Assembly **on**, **Economic**, top side, **5** assembled boards (the minimum
   for blue; set the colour after the gerber upload finishes, or it resets). JLCPCB's
   defaults for deburring/edge rounding ($0.10) and the 24-hour PCB build time it picks for
   assembly orders ($0) were left as they were.
3. Upload `hardware/fab/jlcpcb-bom.csv` and `hardware/fab/jlcpcb-cpl.csv`, check that every
   line matches the LCSC number below, then check pin 1 and cathodes in the placement viewer.
4. Set the product description and shipping, then Save to Cart.

JLCPCB quirks seen while doing this:

- A fresh quote defaults to **OSP**, which greys out Economic assembly (with Standard it
  adds edge rails and bills the board as 76 × 70 mm). LeadFree HASL makes Economic
  available again.
- Signing in reloads the quote and switches PCB Assembly off (quantity back to the default).
- Changing any option resets shipping from "DHL Express (DDP)" to plain "DHL Express", and
  can clear the product description. Set those two last.
- A logged-out session redirects to passport.jlcpcb.com or a Google account picker at the
  BOM step; sign in yourself there.
- The shipping estimate defaulted to the United States; set the Netherlands.
- The assembly "I agree to the Terms and Conditions" box came pre-ticked.

### Board colour

JLCPCB offers green, purple, red, yellow, blue, white and black solder mask. The silkscreen
is white on every colour except white, which gets black silkscreen. Checked on the quote
page on 8 Nov for this board (2 layers, 53.3 × 26.4 mm, 5 pcs, LeadFree HASL):

- **Black costs the same as green** ($5.20 for 5 bare boards). The PCB build time goes from
  2 to 3 days, and the 24-hour express option disappears.
- **Economic assembly** limits the colours per thickness (JLCPCB
  [capabilities](https://jlcpcb.com/capabilities/pcb-assembly-capabilities)). For 2 layers
  at 1.6 mm: green (HASL or ENIG, 2–50 boards), **black (HASL, 2–50 boards)**, blue/purple
  (HASL, 5–30 boards), red/white (leaded HASL only, 5–30 boards). Yellow isn't offered with
  Economic assembly. So black works with 2 assembled boards; blue or purple need 5. Blue
  was chosen in the end, with 5 assembled boards ($68.15 instead of $49.13 for black with 2).
- On black, the copper traces are hard to see, which makes probing and checking for faults
  harder. The net labels on the silkscreen help with that.

### Cheaper for 1–2 boards (checked 8 Nov 2026)

JLCPCB Economic assembly needs at least 2 boards, and 2 cost barely more than 1 would: the
fixed fees (setup $8.24, stencil $1.55, extended parts 6 × $3.09) are about $28 of the
total. Delivered to NL incl. 21 % VAT (VAT on goods plus shipping):

| JLCPCB option | Before shipping | Shipping | Delivered, about |
|---|---|---|---|
| Blue, 5 assembled, DHL Express (DDP) | $68.15 | $23.50 | $111 |
| Green or black, 2 assembled, DHL Express (DDP) | $49.13 | $23.50 | $88 |
| Green or black, 2 assembled, EuroPacket | $49.13 | $11.99 | $74 |
| Green or black, 2 assembled, Global Standard Direct Line | $49.13 | $6.64 | $67 |

The cheap fix is staying at JLCPCB in green or black with 2 assembled and slower shipping;
blue is what forces 5 boards. Leaving J1, J2 and TVS1 off the assembly (easy to hand-solder)
would save another 3 × $3.09 in extended-part fees plus their parts, but those three then
have to come from somewhere else.

Other services looked at:

| Service | Pricing found | Verdict |
|---|---|---|
| Aisler (NL, made in DE, free shipping, no customs) | €7.50 "part variance fee" per unique part (2022 announcement, no job fee), so €120 for these 16 BOM lines before boards (min 3), stencil, parts, placement and VAT | Far dearer, about €200 incl. VAT |
| PCBWay | Advertises "$29 for 20pcs PCBA"; parts, board and shipping extra; the real price comes after an engineer reviews the BOM (account needed) | Unlikely to beat JLCPCB once parts and DHL are added; not quoted |
| NextPCB | No minimum; "Free for 10pcs" turnkey assembly promo; free stencil; parts from their HQ Online store; online quote from Gerber + CPL + BOM upload | The only one that might come close; not quoted (needs the files uploaded) |
| Seeed Fusion | Assembly from 1 piece; the calculator shows no prices without login | Not quoted |

### Assembled parts (LCSC)

| Ref | Part | LCSC | JLCPCB class |
|---|---|---|---|
| C1 | 10 µF 50 V 1206 X5R, CL31A106KBHNNNE | C13585 | Basic |
| C2, C3 | 100 nF 0603 X7R, CC0603KRX7R9BB104 | C14663 | Basic |
| C4 | 220 pF 0603 X7R, CL10B221KB8NNNC | C1603 | Basic |
| C5 | 1 nF 0603, CL10B102KB8NNNC | C1588 | Basic |
| C6 | 2.2 µF 0603, CL10A225KO8NNNC | C23630 | Basic |
| D1 | SS14 | C2480 | Basic |
| D4 | 1N4148W | C81598 | Basic |
| R1 | 1 kΩ 0603 | C21190 | Basic |
| R4 | 100 kΩ 0603 | C25803 | Basic |
| R5 | 330 Ω 0603 | C23138 | Basic |
| U2, U3 | TJA1021T/20 | C128810 | Extended |
| U4 | TPS7B8150QDRVRQ1 | C2876221 | Extended |
| K1 | CPC1117NTR | C150424 | Extended |
| TVS1 | SMAJ26A-13-F | C134975 | Extended |
| J1 | JST SM04B-GHS-TB(LF)(SN) | C189895 | Extended |
| J2 | JST SM05B-GHS-TB(LF)(SN) | C189896 | Extended |

Not assembled: U1 (the module is hand-soldered on its male headers). These numbers live in
[`hardware/tools/jlc_export.py`](../hardware/tools/jlc_export.py), which also applies the
placement rotation offsets (+270° for SOIC-8 and SOP-4).

### Quote history

| Date | Board | Assembled | Total before shipping | Note |
|---|---|---|---|---|
| 4 Nov | 56 × 30 mm, two-sided, 5-pin J1 | 5 | $57.67 | First quote. Rotation fixes for U2/U3/K1 (90° off) and D2 (180° off) found in the viewer |
| 4 Nov | same | 2 | $41.14 | Parts cost $12.32 instead of $28.51 |
| 4 Nov | 56 × 30 mm, 4-pin J1 | 2 | $41.14 | Fresh quote after the J1158 pad was removed |
| 4 Nov | 66 × 42 mm, single-sided, Micro-Fit | 2 | $40.54 | 14 BOM lines; OSP default had to be changed to HASL (+$1.20) |
| 7 Nov | 53.3 × 29.5 mm, JST GH | 2 | — | Stopped at placements; confirmed GH and U4 need no rotation offset |
| 8 Nov | 53.3 × 26.4 mm, hand-routed, back text, green | 2 | $48.27 | In the cart; superseded (no net labels) |
| 8 Nov | same, plus net labels, black | 2 | $49.13 | +$0.86 nitrogen reflow; saved to the cart, where it shows 5 assembled ($68.15) |
| 8 Nov | same, **blue** | 5 | **$68.15** | Ready at Save to Cart; blue needs 5 assembled for Economic |

---

## 2. Parts to buy elsewhere

Quantities are for the two assembled boards.

### Module: Waveshare RP2040-Zero

The board needs the **Waveshare RP2040-Zero**, not a Raspberry Pi Zero (a Pi Zero doesn't
fit). Both versions are at TinyTronics in Eindhoven:

- [RP2040-Zero with soldered headers](https://www.tinytronics.nl/en/development-boards/microcontroller-boards/others/waveshare-rp2040-zero-with-soldered-headers)
  (WS-20335), €5.50. No soldering on the module itself. Waveshare may also fit a 5-pin
  header on the short end; the board has no holes for those pins, so cut them flush with
  their plastic spacer before soldering the module on.
- [RP2040-Zero](https://www.tinytronics.nl/en/development-boards/microcontroller-boards/others/waveshare-rp2040-zero)
  (WS-20187), €5.00, bare: needs two 1×9 male headers (2.54 mm) soldered to its side rows,
  pins pointing down.
- Also on [LCSC (C5350143)](https://www.lcsc.com/product-detail/C5350143.html) and
  [Amazon.nl (B09KZPCNPL)](https://www.amazon.nl/dp/B09KZPCNPL), €10.99, both without
  headers.
- A third module (about €5) is only needed for the two-board bench test (one board in
  `mode bench2` plays the car).

### Module mounting

The module is soldered straight onto the board on its two 1×9 male headers (standard
2.54 mm headers with a 2.5 mm plastic spacer), so it sits 2.5 mm above the board and
can't be unplugged. Trim the pins under the board to about 2 mm, which is what the case
allows for. No sockets needed; the female sockets on hand stay unused.

### Plugs for J1 (4-pin) and J2 (5-pin): JST GH

Bought: **[elechawk GH1.25 connectors and pre-crimped silicone cables kit](https://www.amazon.nl/dp/B07PBHN7TM)**
(B07PBHN7TM), €17.99, 4.6★ (282 reviews). "Pre-shrunk" in the listing means the wires come
with contacts already crimped, so no crimp tool is needed.

- Contents: GH 1.25 housings from 2 to 10 pins (including 20× 4-pin and 20× 5-pin),
  180 silicone wires of 15 cm in 6 colours with a GH contact crimped on both ends,
  heat-shrink and tweezers.
- Use: cut a wire in half to get two wires with one bare end. J1: 4 wires in a 4-pin housing.
  J2: 4 wires in a 5-pin housing in positions 2–5 (position 1 is not connected). Two
  adapters need 16 wire ends, i.e. 8 wires.
- Solder the bare ends to the harness wires (thicker than GH's 26–30 AWG) and heat-shrink
  each joint. The kit is made for Pixhawk flight controllers, which use genuine JST GH
  sockets like J1/J2, so the plugs latch. Wire gauge isn't stated (usually 28 AWG, fine for
  these signals and the button module's supply).

Alternatives:

- LCSC: [GH 4-pin cable, 20 cm, one bare end (C19184193)](https://www.lcsc.com/product-detail/C19184193.html),
  packs of 5 for $0.79. The 5-pin version (C19184194) was out of stock; workaround: a
  genuine [GHR-05V-S housing (C160419)](https://www.lcsc.com/product-detail/C160419.html)
  (packs of 20, $0.85) with the contacts moved over from a spare 4-pin cable into positions
  2–5 (lift each latch with a needle). Try the fit before finishing the harness, since the
  cable is a JST-compatible copy.
- With a fine crimp tool: [GHR-04V-S (C160418)](https://www.lcsc.com/product-detail/C160418.html)
  and GHR-05V-S housings with [SSHL-002T-P0.2 contacts (C189897)](https://www.lcsc.com/product-detail/C189897.html),
  packs of 100 for $1.28.
- AliExpress has 4- and 5-pin GH cables with one bare end: cheap but slow.

Avoid:

- The "Shutao 1.25mm plug set": despite "compatible with JST GH" in the title, it uses
  MX/PicoBlade-style 1.25 mm contacts, a different system without the GH latch.
- Crimp-it-yourself kits such as [B0FGC1W6GL](https://www.amazon.nl/dp/B0FGC1W6GL) (€10.55)
  or the CQRobot sets, unless you have a fine crimp tool.

### Spare harness `14A 971 584`

About $35 from a VW dealer or VW parts shop. The adapter is spliced into this harness, not
into the car's own wiring, so swapping the original back restores stock (README §3,
"Harness"). The number is listed for the 2024–25 ID.4: **check it fits the ID.3 before
ordering.** The J453 female connector itself (`5WA 972 705 A`) is hard to source. What a
board that the car's plug goes straight into would need is in the next section.

### Connectors for a plug-in board (checked 29 November 2026, nothing ordered)

A board that the car's plug goes straight into would carry TE **`2331710-1`**: a 6-pin
header with male pins, 1.65 mm pitch, right-angle SMD (README §3, "Harness"). The cable
from the board to the buttons would need the plug that mates with that header.

- **The header is not in stock at JLCPCB or LCSC.** LCSC has no listing. JLCPCB's parts
  library has one entry, **C9900018968**, under `9-2331710-1`, TE's pilot-series number for
  the same header: a consigned part (one that a customer sends in), stock 0, marked for
  SMT assembly, Economic and Standard.
- **JLCPCB can assemble it once it is in their warehouse.** That goes one of two ways:
  - *Global Sourcing Parts:* JLCPCB buys it from a distributor and keeps it for the
    assembly order. About 9–20 business days, no cancelling once paid, and a $20
    inspection fee for each connector type. After payment JLCPCB reviews the part and
    refunds it if it can't be assembled. **Not checked: whether Global Sourcing offers this
    part.** That search needs the sign-in (Parts Manager → Order Parts → Global Sourcing
    Parts).
  - *Consignment:* buy it and ship it to JLCPCB's Hong Kong warehouse after registering it
    with them. Handling fee 2 % of the declared value, at least $10 per shipment; import
    duty and 13 % VAT are paid as a deposit and refunded once the parts are used in an
    order.
- **Where the header is for sale:** Mouser has 317 in stock at €5.00 each (€3.99 from 430,
  €2.83 from 860). Digi-Key does not stock it: minimum 1,290 pieces, 18 weeks. TE's page
  also shows stock at TTI ($3.19, minimum not checked). TE's drawing says tape and reel;
  how Mouser packs single pieces was not checked. For parts that are not on tape, JLCPCB
  charges a manual-handling fee of at most $0.078 each (parts with more than 5 pins).
- **For a few boards it can also be soldered on by hand:** buy it at Mouser and leave it
  out of JLCPCB's BOM. It has six SMD pins at 1.65 mm and two solder brackets. Not tried.
- **The plug is not for sale.** TE's drawing of the header (2331710, rev A2) names the
  mating receptacle housing: **`1-2332943-1`** / **`2332945-1`**. TE marks both "Restricted
  product", with no documents and no distributors, and Mouser, Digi-Key, LCSC and JLCPCB
  list neither. So the plug still has to be cut from a VW harness. Its crimp contacts were
  not looked up.
- **JLCPCB does not send loose parts along.** Parts bought through JLCPCB stay in its
  parts library for assembly orders and are not shipped out on their own.
- **Not the mate:** TE `2208338-1`, the 6-way NanoMQS plug that Mouser does stock, has a
  1.8 mm pitch, and TE's page for it shows header `2208636-1`. TE's site files `2331710-1`
  under NanoMQS 0.50, but its drawing calls the housing PicoMQS, and TE's public PicoMQS
  plugs have a 1.27 mm pitch. Neither should be assumed to fit.

### USB isolator

Needed for USB logging whenever the board also has 12 V (bench tests and the car), because
the module's 5 V pin is wired straight to USB VBUS (README §3).

Recommended: **[DSD TECH SH-G01A](https://www.amazon.nl/dp/B093LKN3YH)** (B093LKN3YH),
€19.99, 3.7★ (229 reviews).

- ADuM3160, USB full speed (12 Mbps) and low speed. The RP2040 is full speed, so serial
  logging and firmware updates work through it; 480 Mbps isolators cost twice as much for
  no benefit here. The low-rating reviews are mostly from USB-audio users who need 480 Mbps.
- 2.5 kV signal and 1.5 kV power isolation; isolated 5 V output up to 400 mA; closed case.
- Its isolated 5 V meeting U4's 5 V on the module's 5 V pin is harmless: neither source
  sinks current.

Alternatives looked at:

| Isolator | Price | Notes |
|---|---|---|
| [DSD TECH SH-G01B](https://www.amazon.nl/dp/B0CBJYGBL3) | €37.99, 4.3★ (105) | ADuM3165, 480 Mbps. Only worth it to isolate other USB devices too |
| DSD TECH SH-G01L (B0CSYNSZ3K) | €42.99, 4.4★ (323) | 480 Mbps |
| Hailege ADuM3160 + B0505S board | €15.63, 4.2★ (25) | Same chip, bare board (no case) |
| [Ulegqin ADuM3160 (B0G2LT19G3)](https://www.amazon.nl/dp/B0G2LT19G3) | €11.99, 3.0★ (6) | Same chip, clear plastic case, sold by XIANGJU Trading. Not recommended: 3 of the 4 visible reviews report dead or quickly broken units, and the listing contradicts itself (claims 5 kV and 480 Mbps in the bullets, 2500 V and no high speed in the description; the ADuM3160 can't do 480 Mbps) |
| Laroal ADuM3160 board | €10.99, 3.7★ (57) | Same chip |
| Binghe ADuM3160 module | €15.99, 3.5★ (87) | Same chip |
| Other bare ADuM3160 boards (B0DT9MLG31 €10.99, B07Z21RKMN €12.99, HiLetgo B081SZDWY4 €7.08) | €7–13 | No case, less suited to use in a car |

### USB cable

The isolator's output is usually USB-A, so a **USB-A to USB-C cable** for the module. If the
laptop only has USB-C, also a **USB-C to USB-A adapter** on the laptop side. Check the
isolator's actual plugs.

### Install supplies

- Heat-shrink: small for the harness splices, large to cover the whole board.
- Solder.
- Conformal coating (spray or pen).
- Cloth harness tape (Tesa type) to fix the board to the harness, away from the airbag
  deployment path and the clock spring.
- Optional: the 3D-printed case from `hardware/case/` (10.1 cm³, at most about 13 g of black PETG or
  ASA; PLA softens in a hot car).

---

## 3. Test equipment

### Bench (bring-up steps 1–2)

- **12 V supply:** a bench supply or any 12 V adapter that can deliver about 1 A, on J1-2
  (KL30a) and J1-4 (GND).
- **LIN master:** not needed. In `mode bench1`/`bench2` the board itself is the master
  (one board for the buttons, two boards for the full bridge; README §4).
- **Logic analyser or oscilloscope** for the timing checks in step 2 (header delay of a few
  µs, a full-length PID stop bit before the injected response). An 8-channel 24 MHz USB
  logic analyser is enough, e.g. [B0G4CQJDDC](https://www.amazon.nl/dp/B0G4CQJDDC) (€11.98,
  4.5★) or [B09BTT94PC](https://www.amazon.nl/dp/B09BTT94PC) (€11.99, 4.1★).
- **The MQB button modules** themselves.

### Optional: a USB-LIN adapter

Only if a real LIN tool is wanted besides the bench-master firmware (for example to test
against a master with different timing). Requirements: master mode, 19200 baud, enhanced
(LIN 2.x) checksum, and a 1 kΩ master pull-up (the board's car side is a plain slave).

| Adapter | Price | Notes |
|---|---|---|
| [Fischl USBlini EB](https://fischl.de/usblini/) at [TinyTronics](https://www.tinytronics.nl/en/communication-and-signals/serial/usb/fischl.de-usblini-eb-usb-to-lin-interface) | €32.00, 10+ in stock (Eindhoven) | Best fit. Master and slave, 1200–20000 baud, 1 kΩ master pull-up on a jumper, open-source Python library (pyUSBlini) and GUI, 100 ksps logic capture (too coarse for the µs timing checks). Micro-USB; LIN side needs 6–30 V. Windows needs the WinUSB driver via Zadig. Also on Amazon.de (€29.90, ships to NL); not sold on Amazon.nl |
| [ucandevices LUC](https://lectronz.com/products/usb-lin-converter) (Lectronz) | €22.00, 30 in stock | Ships from Poland in about a week. LIN 2.1 master (up to 15 scheduled frames), slave and monitor; optically isolated; termination switched in software; virtual COM port without drivers; needs 4.5–28 V on the LIN side |
| "LINTest-MI" clones on Amazon.nl ([B0H8LNVQHP](https://www.amazon.nl/dp/B0H8LNVQHP) €19.99 + €3.79, 21–26 Nov; [B0DS2J8PGX](https://www.amazon.nl/dp/B0DS2J8PGX) €16.22 + €4.99; several more listings at €17–20) | about €20–24 | One no-name device under many titles, shipped from China by marketplace sellers, no reviews. Claims master/slave, 4800–20000 baud, LIN 1.x/2.x, a 12 V output up to 0.5 A, and up to 16 stored frames sent without a PC. Seller's own Windows software, no Python library |
| PEAK PLIN-USB | much more | Professional; has a Python library (python-plin) and an on-board scheduler |

A "LIN-Bus to TTL" TJA1021 module (Amazon.nl, €17.84, 2.5★) is only a transceiver and would
need a USB-UART plus software that generates LIN breaks; not worth it.

### Car (bring-up steps 3–4)

- **Multimeter**, to check the harness pins before cutting. README §3 ("Harness") has the
  pinout, the wire colours and what each pin should measure.
- **VCDS or OBDeleven**, to scan for fault codes before and after installing.
- The USB isolator and cable from §2 for logging.

---

## 4. Rev C (the ESP32 board)

[`hardware-v3/`](../hardware-v3/) (README §3) **changed on 29 November 2026: both connectors
are now on the top, past the module's end away from the USB socket, and the board is
20.4 × 29.9 mm. This layout was quoted the same day and is in the cart, not paid.** The two
older quotes below are the first layout with the connectors underneath; their cart items are
gone. Nothing was ordered or paid when this file was last updated on 29 November. There is
no firmware for the board yet.

### Quote of 29 November 2026, connectors at the far end

A new quote from the files of 29 November (commit `d4b8544`), same options as the quote of
24 November below. **In the cart, not paid:** PCB **Y6-14025446A** ($18.10) and Standard PCBA
**SMT026112963439-14025446A** ($140.44). The cart was empty before: the two items of
24 November were no longer in it. Checkout was not started.

| Part | Contents | Price |
|---|---|---|
| PCB | 5 boards, 4 layers, 1.6 mm, blue, lead-free HASL, mark removed, 3-day build | $18.10 |
| Standard PCBA | all 5 assembled, both sides, edge rails added by JLCPCB, 3-4 days | $140.44 |
| **Total before shipping and VAT** | | **$158.54** |

- $1.18 less than on 24 November, all of it in the parts: $35.96 for the 22 items (it was
  $37.14). Setup $51.50, stencil $16.54, feeders loading $34.10, SMT $1.39, Confirm Parts
  Placement $0.45 and packaging $0.50 as before. PCB: special offer $8.00, lead-free HASL
  $5.10, blue $5.00.
- Set by hand on the form: blue, LeadFree HASL, PCB Assembly on, Both Sides, Confirm Parts
  Placement Yes with "Do not confirm automatically", and the product description
  "Reserch\Education\DIY\Entertainment → DIY Hobby Circuit Board - HS Code 902300". Left as
  the form gave them: Remove Mark, via covering Plugged, Standard assembly, 5 assembled, edge
  rails added by JLCPCB (billed as 70.4 × 71.9 mm), no depanelling, and the pre-ticked
  assembly terms box.
- Shipping estimate on the form: DHL Express $23.21. Weight 479 g.
- Checks: gerbers read as 4 layers, 29.9 × 20.4 mm. All 22 BOM lines matched their LCSC
  numbers and were confirmed. Placement viewer, both sides:
  - J1 and J2 sit on their pads at the end away from the USB socket, bodies towards the board
    edge, pin 1 on the left seen from the top. `jlc_export.py` needed no change: the JST GH
    parts need no angle offset on the top side either.
  - K1's pin 1 is at the mark of its outline. The cathodes of D1 and TVS1 are at the closed
    end of their outlines. C4 and R5 sit on their pads.
  - U2, U3, U4, D2, D4 and D5 have the same lines in the placement file as on 24 November.
    The pin 1 dots of U2, U3 and U4 are at the marks of their outlines.
  - The inner layers were not looked at in JLCPCB's gerber viewer.
- Left to do: tick both lines in the cart, check shipping (DHL Express (DDP), Netherlands)
  and VAT, coupon, pay. Then approve the parts placement in the order history when JLCPCB
  asks: the build waits for it.

### Quote of 24 November 2026, first layout, board with the sensor (TH1, R6, C8)

A new quote from the files of 24 November 00:05, same options as the quote of 23 November
below, product description "DIY - HS Code 902300". **In the cart, not paid:** PCB
**Y5-14025446A** ($18.10) and Standard PCBA **SMT026112366811-14025446A** ($141.62). The
older project of 23 November, also named "adapter-v3-gerbers", holds the board without the
sensor and is not in the cart.

Checkout, stopped at the shipping step with DHL Express (DDP) selected (delivery address:
the account's default):

| | DHL Express (DDP) | DHL Express (IOSS) |
|---|---|---|
| Merchandise | $159.72 | $159.72 |
| Shipping | $25.12 | $24.94 |
| Customs duties & taxes | $45.55 | $38.78 |
| Duty & tax disbursement fee | $8.27 | none |
| **Grand total** | **$238.66** | **$223.44** |

With IOSS only the VAT is prepaid: per JLCPCB's note, EU customs duty and the Union
Handling Fee are then collected from the recipient on delivery, plus carrier fees. The cart
showed a $10.00 coupon, which the checkout applies in the payment step, so the amount to pay
should come out $10 lower. What was left to do then: Continue to Submit Order, coupon, pay.
These two items are the first layout. On 29 November they were no longer in the cart.

| Part | Contents | Price |
|---|---|---|
| PCB | 5 boards, 4 layers, 1.6 mm, blue, lead-free HASL, mark removed, 3-day build | $18.10 |
| Standard PCBA | all 5 assembled, both sides, edge rails added by JLCPCB, 3-4 days | $141.62 |
| **Total before shipping and VAT** | | **$159.72** |

- $4.06 more than the board without the sensor ($155.66): parts $37.14 (22 items, +$0.35),
  feeders loading $34.10 (+$3.10 for two more part types), SMT $1.39 (+$0.16), and $0.45
  for Confirm Parts Placement, which this quote has on (Yes, "Do not confirm
  automatically"). Setup $51.50, stencil $16.54 and packaging $0.50 as before.
- Checks: gerbers read as 4 layers, 23.5 x 18 mm. All 22 BOM lines matched their LCSC
  numbers and were confirmed, no shortage, no substitutes. Placement viewer, both sides: R6,
  C8 and TH1 sit on their pads; pin 1 of U2, U3, U4 and K1, the cathodes of D1, D2, D4, D5
  and TVS1, and J1 and J2 are as in the check below. The inner layers were not looked at
  again (only the top layer changed).

### Quote of 23 November 2026 (project "adapter-v3-gerbers"), board without the sensor

Stopped on the quote form before Save to Cart. Still to do: walk Next to Quote & Order, set
the product description (DIY) and shipping (DHL Express (DDP), Netherlands), Save to Cart, pay.

| Part | Contents | Price |
|---|---|---|
| PCB | 5 boards, 4 layers, 1.6 mm, blue, lead-free HASL, mark removed, 3-day build | $18.10 |
| Standard PCBA | all 5 assembled, both sides, edge rails added by JLCPCB, 3–4 days | $137.56 |
| **Total before shipping and VAT** | | **$155.66** |

- PCB: special offer $8.00, lead-free HASL $5.10, blue $5.00. Green would be $13.10, green
  with leaded HASL $8.00. Without assembly the bare 18 × 23.5 mm board was $8.10 in blue.
- Assembly: setup $51.50, stencil $16.54, parts $36.79, feeders loading $31.00, SMT $1.23,
  packaging $0.50. Faster assembly (2–3 days) would add $49.63.
- **2 assembled instead of 5: $136.86**, so three more assembled boards cost $18.80. 5 is the
  smallest PCB quantity (custom quantities only in thousands).
- Forced by the form: Economic assembly is greyed out; via covering is "Plugged" ("Tented is
  upgraded to Plugged for free"); with Standard assembly the board is billed as 70 × 71.5 mm
  with edge rails. "Depanel boards & edge rail before delivery" is left at No ($1.40 + $0.30
  per board, one day more, if wanted): the boards arrive in their rails.
- Left at JLCPCB's defaults: stackup not specified (JLC04161H-7628), no impedance control,
  0.3 mm minimum via, flying-probe test, no layer sequence given.
- **Confirm Parts Placement: set to Yes with "Do not confirm automatically"**, so the build
  waits for approval in the order history. Rev A had it off; this is the user's choice.
- The assembly terms box ("I agree to the Terms and Conditions of JLCPCB assembly Service")
  comes pre-ticked.
- Shipping estimate on the form: DHL Express $23.40. VAT not seen yet (cart).

Checks done on JLCPCB's side:

- Gerbers read as 4 layers, 23.5 × 18 mm. In the gerber viewer Inner1 is the GND plane (with
  the cut-out under the antenna) and Inner2 the layer with the few tracks.
- All 20 BOM lines matched the LCSC numbers below, all in stock, no substitutes.
- **Placement viewer, both sides.** U4 (SOT-23-6) was 90° off: `JLC_ROT_OFFSET` for
  `SOT-23-6` changed from 180 to 270 in `jlc_export.py`, CPL regenerated (U4 90 → 180) and
  uploaded again. After that: pin 1 right on U2, U3, U4 and K1; cathodes right on D1, D2, D4,
  D5 and TVS1; J1 and J2 open toward their short edges with pin 1 at the right end; the ten
  bottom parts are on the bottom. JLCPCB shows the bottom as seen from below.
- The viewer hung on "Processing files…" once; reloading the page fixed it. In its 3D mode a
  drag turns the board, so use the zoom and arrow buttons.

### What to upload

- `hardware-v3/fab/adapter-v3-gerbers.zip`: four copper layers (`F_Cu`, `In1_Cu`, `In2_Cu`,
  `B_Cu`), paste, mask and silkscreen for both sides, the outline and the drill files.
- `hardware-v3/fab/jlcpcb-bom.csv` and `hardware-v3/fab/jlcpcb-cpl.csv`.

### What differs from the rev A order

- **PCB:** 4 layers, 20.4 × 29.9 mm, 1.6 mm (the first layout: 18.0 × 23.5 mm). The stackup
  in the board file is JLCPCB's standard 4-layer build (JLC04161H-7628). Smallest track and
  gap 0.2 mm, vias 0.3 mm hole in a 0.6 mm pad, copper 0.5 mm from the edge.
- **Assembly on both sides:** 19 parts on the top, 8 on the bottom (the first layout: 17 and
  10). Economic assembly did one side only when rev A was quoted, so expect Standard assembly
  here.
- **Small board:** if the form asks for a panel or edge rails for assembly, let JLCPCB make
  the panel.
- **Placement viewer:** the layout of 29 November was checked that day, the first layout on
  23 November (see the quotes above). After any change, look at pin 1 of U2, U3, U4 and K1,
  the cathode of D1, D2, D4, D5 and TVS1, and J1 and J2: both open toward the board's end
  away from the USB socket, with every pin on its pad.
  Wrong ones are fixed in `JLC_ROT_OFFSET` in `hardware-v3/tools/jlc_export.py`, not in
  JLCPCB's viewer.

### Assembled parts (LCSC), rev C

22 BOM lines: 12 basic, 10 extended (a set-up fee each).

| Ref | Part | LCSC | Stock 23 Nov |
|---|---|---|---|
| U2, U3 | TJA1021TK/20/C,118 (HVSON-8) | C2999369 | 5,440 |
| U4 | LMR16006YDDCR | C290195 | 18,513 |
| L1 | Sunlord SWPA4020S6R8MT, 6.8 µH | C83425 | 4,541 |
| K1 | CPC1117NTR | C150424 | 2,036 (it was at 0 on 11 Nov) |
| D1, D2 | ROHM RB160MM-60TR | C323858 | 47,843 |
| D5 | B5819WS (SOD-323) | C22624 | 616,251 |
| TVS1 | Vishay SMF26A-E3-08 | C1973422 | 34,844 |
| J1, J2 | SM04B-GHS-TB, SM05B-GHS-TB | C189895, C189896 | as for rev A |
| TH1 | Murata NCP15XH103F03RC, 10 kΩ NTC 0402 | C77131 | 299,384 |
| D4 | 1N4148WS | C2128 | basic |
| C6 | CL21A226MAQNNNE, 22 µF 25 V 0805 | C45783 | basic |
| C7, C8 | CL05B104KO5NNNC, 100 nF 16 V 0402 | C1525 | basic |
| R6 | 0402WGF1002TCE, 10k | C25744 | basic |
| R2, R4 | 0402WGF1003TCE, 100k | C25741 | basic |
| R3 | 0402WGF2002TCE, 20k | C25765 | basic |
| R5 | 0402WGF3300TCE, 330 | C25104 | basic |
| R1, C1–C5 | the parts of rev A | C21190, C13585, C14663, C1603, C1588 | basic |

### Module and mounting

- **Waveshare ESP32-S3-Zero** ([wiki](https://www.waveshare.com/wiki/ESP32-S3-Zero)), not the
  RP2040-Zero. The **ESP32-S3-Zero-M** comes with both 1×9 headers soldered on; the plain one
  needs two 1×9 male headers (2.54 mm) with the usual 2.5 mm plastic spacer.
- Solder the module in from the top, pins down through the carrier, after JLCPCB's parts are
  on. On the bottom C4 sits 1.2 mm and R5 1.5 mm from the solder pad of the last pin of the
  right row: use a fine tip there.
- Trim the pins under the board to about 2 mm. K1 next to them is 2.1 mm tall.

## 5. Rev D (the ESP32 board with CAN FD)

[`hardware-v4/`](../hardware-v4/) (README §3) has **not been quoted or ordered**. It replaces
rev C's board, and the rev C quote of §4 is still in the cart: order one or the other. Rev D
was drawn from the first rev C layout (18.0 × 23.5 mm, connectors underneath); "rev C" in this
section means that layout and its quote.

### What to upload

- `hardware-v4/fab/adapter-v4-gerbers.zip`: the same set of layers as rev C, for a board of
  20.0 × 32.3 mm.
- `hardware-v4/fab/jlcpcb-bom.csv` and `hardware-v4/fab/jlcpcb-cpl.csv`.

### What differs from the rev C order

- **PCB:** 20.0 × 32.3 mm instead of 18.0 × 23.5 mm. The same 4-layer build and the same
  smallest track, gap and via.
- **Assembly:** 29 parts on the top and 15 on the bottom. JP1 and JP2 are solder jumpers,
  two bare pads each: they are in neither file and stay open.
- **BOM:** 27 lines, 14 basic and 13 extended (rev C: 22, 12 and 10).
- **Placement viewer:** besides rev C's list, look at pin 1 of U5 and U7 (MCP2518FD), U6 and
  U8 (TCAN3413), K2 and K3, and Y1, and at J1 and J2: both open toward their short edge, with
  all six pins on their pads. The rotations of these parts in `jlc_export.py` come from
  JLCPCB's footprint drawings and have not been seen in the viewer.
- **Price, estimated, not quoted:** the new parts come to about $50 for five boards at the
  prices below, and five more BOM lines to about $8 of feeder loading at the rate of the
  rev C quote. That makes roughly $220 for five assembled boards before shipping and VAT,
  against $159.72 for rev C. The larger board and the extra solder joints are not in that.

### Assembled parts (LCSC), added to rev C's

| Ref | Part | LCSC | Stock 24 Nov | Price 24 Nov |
|---|---|---|---|---|
| U5, U7 | Microchip MCP2518FDT-E/QBB (VDFN-14) | C621395 | 6,044 | $2.70, $2.27 from 10 |
| U6, U8 | TI TCAN3413DRBR (VSON-8) | C22445415 | 11,683 | $1.57, $1.42 from 10 |
| Y1 | YXC OT201640MJBA4SL, 40 MHz oscillator | C669085 | 2,584 | $0.67 |
| K2, K3 | SUPSiC GAQY412RS (SOP-4) | C42463226 | 880 (790 to order) | $1.23, $1.03 from 10 |
| J1, J2 | JST SM06B-GHS-TB(LF)(SN) | C133065 | 17,305 | $0.31 |
| R8, R9 | 0402WGF2200TCE, 220 Ω | C25091 | basic | |
| R11, R12 | 0402WGF1200TCE, 120 Ω | C25079 | basic | |
| R10 | 0402WGF1003TCE, 100k | C25741 | basic | |
| C9–C13 | CL05B104KO5NNNC, 100 nF 16 V 0402 | C1525 | basic | |

All five extended parts are new to this project. J1 and J2 are the same part now, in place of
the SM04B and SM05B of rev C. The relay has the smallest stock of the five.

### Plugs

- Two **6-way** JST GH plugs: **GHR-06V-S** housings with SSHL-002T-P0.2 crimps, or ready-made
  6-way GH pigtails. Rev A to C use a 4-way and a 5-way plug.
- Both plugs fit both connectors. Mark them `CAR` and `WHEEL` (README §3, rev D).
- With only the four lines of rev C in use, positions 5 and 6 of the car plug and 1 and 2 of
  the wheel plug stay empty.
