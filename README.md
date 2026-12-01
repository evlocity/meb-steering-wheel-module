# ID.3 / ID.4 physical-button backlight adapter (LIN sniffer + light-frame rewriter)

A small board spliced into the **LIN wire** between the car (clock spring) and the
retrofitted MQB physical button set (J453, e.g. `3G0 959 442 S/AF`). It is
transparent for all LIN traffic except one frame: the **`0x0D` light frame**, which
it rewrites into the format the MQB buttons expect. Because it only rewrites frames
the car actually sends, the backlight is on exactly while LIN traffic flows and
goes dark when the bus sleeps. Optionally it also changes the buttons' two press frames,
to remap buttons.

The firmware is built from **modules**: the light-frame rewrite is the first one, a
**button remap** (the car gets another button than the one pressed) is the second, and
more can be added. Besides normal operation it has a **passive** operation mode (bypass
closed, the adapter only listens and logs over USB) for the first bring-up in the car,
and a **carsim** operation mode in which the board plays the car, so the buttons can be
tested on the bench without a LIN tester.

Source: [vwidtalk.com thread "I have real steering wheel buttons"](https://www.vwidtalk.com/threads/i-have-real-steering-wheel-buttons.18466/), pages 1–13, plus waldo22's raw capture [`2026-03-19-waldo22-capture2.txt`](captures/2026-03-19-waldo22-capture2.txt) (p10).

More documentation:

* [`docs/how-it-works.md`](docs/how-it-works.md): a beginner's guide to the board, with what
  every component does.
* [`docs/ordering.md`](docs/ordering.md): the JLCPCB order, where every other part comes
  from, what is still needed, and test equipment.
* [`docs/design-log.md`](docs/design-log.md): how rev A, the smaller rev B board and the ESP32
  boards rev C and rev D got here, with the reason for each design decision, the alternatives
  that were dropped, and tooling notes.
* [`docs/feature-ideas.md`](docs/feature-ideas.md): features to add later (wheel temperature,
  long-press remaps, …), partly from comparing with waldo22's MQB-to-MEB translator.

---

## 1. What the thread established

| Fact | Source (author, page) |
|---|---|
| MQB buttons (3G0/571/30D) talk **LIN only**; ID capacitive buttons (1EA 959 442 H/J) use LIN + CAN. CAN pins must be disconnected on the MQB set or the horn sounds. | waldo22 p1/p4, Valor p6 |
| Button MCU: NXP S912ZVL64F0MLF (S12Z, built-in LIN phy), flash/EEPROM secured. LEDs on PT0/PT1 (PWM). Firmware not dumpable so far. | Valor p4, p10 |
| 6-pin main connector T6ah (ID.4): `GND, KL30a, LIN, CAN-H, CAN-L, SIG`. Atlas T6aq has CAN pins unconnected. | Vol-4er p5 |
| **LIN master is the gateway J533 (ICAS1)**, LIN2 T40a/33, 1 kΩ master pull-up. J527 / clock spring is a straight pass-through (0.5 Ω T12n/2 ↔ T17y/6). | Vol-4er p11, waldo22 p11 |
| J453 NAD = `0x0A`, J1158 (hands-on detection) NAD = `0x30` on the same bus. In `2026-03-19-waldo22-capture2.txt`, NAD `0x30` identifies itself as `HOD1ZONE`. | Vol-4er p11 |
| J1158 gets LIN and KL30 from J453's 3-pin `GND, LIN, KL30` connector (T3br on ID.4), so it sits behind the button module. | Vol-4er p5 |
| Frame `0x0D` = light/keep-alive (master → buttons). Buttons `0x0E` (PID `0x8E`) and `0x0F` (PID `0xCF`) = button presses (buttons → master). `0x11` = J1158 hands-on sensor. `0x3A` heated wheel. `0x3C` shuts the bus down. Full list under "Frame reference" below. | waldo22 p8/p10, Valor p7, JohnnyForElectric p7 |
| Both MQB adapter projects run the wheel LIN at **19200 baud** and send `0x0D` as 4 bytes. | adamforbes92 / v-ivanyshyn code (p7, p10) |
| **What the ID sends in `0x0D`:** `0B 7F 0B 3F`, `00 7E 00 3F`, `64 7F 64 3F`, `64 7F E4 3F` (bench: `7E 1E 7E 3F`). | waldo22 p8/p10, JohnnyForElectric p7 |
| **What the MQB buttons need:** `XX F9 FF 3F` with `XX` = brightness `0x00…0x64` (confirmed on a bench). Adapters for PQ cars use `XX F9 FF FF`. | Thijs Hof p11, adamforbes92 / v-ivanyshyn projects (p7) |
| **The MQB buttons dim:** the LEDs are on PWM pins, and on a GLI the same `3G0` set follows the instrument-brightness setting and switches on with the headlights. | Valor p4, GLI p10 |
| `57N 959 442 B` (SW 0130) lights up while LIN is active and goes dark immediately when LIN chatter stops. | JohnnyForElectric p7 |
| ACC on/off is a hard-wired **SIG** line (12 V, pulled to 0.5 V on press), not LIN. | waldo22 p8 |
| Frame-level store-and-forward is risky: slave response must arrive within 140 % of nominal frame time. | djul p6 |
| The new ID.4 buttons from the April 2026 production change (`10A 959 442 A`) have MODE/CNCL like the 571 set, so no Travel Assist on/off switch. The adapter is still needed for the TA-capable 3G0 set. | JohnnyForElectric p12, r3nc9 p12 |

So the difference is byte 1 (`0x7F` vs `0xF9`) and byte 2 (copy of brightness vs
`0xFF`). Byte 0 already looks like a 0–100 (`0x00`–`0x64`) brightness.

**Brightness follows the car.** The ID does vary byte 0 (`0x00`, `0x0B` and `0x64` in
waldo22's p8 snippets), and the adapter copies it into every frame it sends, so the
buttons dim with it. Not proven yet: that the brightness *setting* in the car is what
drives byte 0. The touch wheel also has CAN and could get its brightness from there
instead. Bring-up step 3 settles it.

### What `2026-03-19-waldo22-capture2.txt` shows

4,750 frames from waldo22's car with 3G0 buttons, every button pressed in order:

* `0x0D` comes every 13th frame: `64 7F E4 3F` or `64 7F 64 3F`. Byte 0 is `0x64` throughout.
* Byte 2 bit 7 clears 5 frames after the third press of the heat button, and the
  `0x3A` byte 0 (wheel temperature, `0x56` → `0x5A`) starts falling soon after. So
  that bit is most likely "wheel heating on", not a lights flag.
* Frame lengths: `0x0E`, `0x0F`, `0x11` = 8 bytes; `0x13`, `0x3A` = 2 bytes; `0x3C`/`0x3D`
  classic checksum, everything else enhanced.
* The only diagnostics are part-number/serial reads to J1158 (NAD `0x30`). There is no
  traffic to J453 (NAD `0x0A`), no go-to-sleep and no wake-up in the capture.

Checksums in the captures are LIN 2.x **enhanced** (PID included), e.g.
`0D | 0B 7F 0B 3F | 1E`: `~(0x0D+0x0B+0x7F+0x0B+0x3F) = 0x1E`.

### Frame reference

From `2026-03-19-waldo22-capture2.txt` plus two PEAK PLIN traces by JohnnyForElectric (p7), saved in
[`captures/`](captures/README.md). One is the steering wheel LIN on a bench, with the
buttons wired straight to J533 and no J1158, and has timestamps. The other is the LIN
with the light switch (a different bus, where the same IDs mean other things).

The master sends one header every 10 ms (5 ms after the 2-byte `0x3A`), in a 13-slot
cycle of 120 ms: `0E 0F 3A 13 0E 0F 11 0E 0F 0D 0E 0F 11`. In the car, `0x3C`/`0x3D`
diagnostics take extra slots.

| ID | Sender | Bytes | Every | Content |
|---|---|---|---|---|
| `0x0D` | J533 | 4 | 120 ms | Backlight, see above. Bench: `7F 1E 7F 3F`. |
| `0x0E` | Buttons | 8 | 30 ms | Wheel keys. Byte 0 = `0x80` + counter (low nibble); bit 4 flips at every change of the key or of byte 3, then 5 more times once a second (see "Long presses" below). Byte 1 = key code, byte 3 = press stage (`01` pressed, `04`/`05`/`06` held about 1/2/3 s, `00` none), byte 4 = `A0` (bench `90`). |
| `0x0F` | Buttons | 8 | 30 ms | Cruise keys. Byte 0 = E2E CRC, byte 1 = `0x40` + counter (bench `0x10` + counter), byte 2 = key code (`0x80` = none), byte 3 = `2A`, bit 6 set while TA is pressed. |
| `0x11` | J1158 | 8 | 60 ms | Hands-on sensor. Byte 0 = E2E CRC, byte 1 = counter, then sensor values (`22 2B 32 …`). No response on the bench, so J1158 sends it, not the buttons. |
| `0x13` | Buttons | 2 | 120 ms | Status, meaning unknown: `A5 FE`/`A4 FE` in the car, `FF FE`/`FE FE` on the bench. |
| `0x3A` | ? | 2 | 120 ms | Heated wheel. Byte 0 looks like the wheel temperature (`56`–`5A`; `FE` = none on the bench), byte 1 = `F8` (bench `F6`). The captures don't show which node sends it. |
| `0x3C`/`0x3D` | J533 / J1158 | 8 | on demand | UDS over LIN to NAD `0x30`: ReadDataByIdentifier `F18C` (serial number), `F17C` (VW production code), `F197` (system name `IEEHOD1ZONE`), answered in multi-frame replies. `3C 00 FF …` = go to sleep. |

Key codes, from the order waldo22 pressed them in `2026-03-19-waldo22-capture2.txt`:

* `0x0E` byte 1: Menu right `02`, Menu left `03`, Up `04`, Down `05`, OK `07`, Vol+ `10`,
  Vol− `11`, Next `15`, Previous `16`, Voice `19`, View `23`, Heat `25`.
* `0x0F` byte 2: SET `81`, Cruise + `82`, Cruise − `84`, RES `88`, Distance `B0`.
* **Travel Assist** sets `0x0E` code `74` and `0x0F` byte 3 bit 6 in the same press. The
  0/1 button shows nothing on LIN (it's the SIG wire), so `74` is TA.

**Long presses** (an MQB button set on the bench,
[`captures/2026-11-24-evlocity-long-press-bench-test.log.txt`](captures/2026-11-24-evlocity-long-press-bench-test.log.txt)): the
buttons mark a held wheel key themselves, in `0x0E` byte 3. The code in byte 1 stays the
same the whole time.

| Held | `0x0E` byte 3 |
|---|---|
| pressed | `01` |
| ~0.8–1.0 s | `04` |
| ~2.0 s | `05` |
| ~3.0–3.2 s | `06`, and stays `06` |
| released | `00` (code `00`) |

Byte 0 bit 4 flips at each of these changes (19 of 19), then 5 more times once a second,
and then stays put: a toggle that repeats the last change for about 5 s. The cruise keys
have no stages: during a 5 s hold of Cruise +, `0x0F` byte 2 stays `82` and byte 3 stays
`2A`. Whether the ID.3 reacts to `04`–`06` is not known yet.

**E2E protection in `0x0F` and `0x11`:** byte 0 is a CRC-8 (AUTOSAR, polynomial `0x2F`,
init and final XOR `0xFF`) over bytes 1–7 followed by one secret byte, picked from a
16-entry table by the counter in byte 1's low nibble:

* `0x0F`: `6A 38 B4 27 22 EF E1 BB F8 80 84 49 C7 9E 1E 2B`
* `0x11`: `DA 6B 0E B2 78 BD 5A 81 7B D6 41 39 76 B6 D7 35`

The `0x0F` table fits all 75 different payloads in `2026-03-19-waldo22-capture2.txt` (key presses included)
and the bench trace from another car; the `0x11` table fits all 54 in `2026-03-19-waldo22-capture2.txt`.
`0x0E` has no CRC, only the counter. The adapter doesn't need the tables: the backlight
module only rewrites `0x0D`, and the buttons module changes `0x0F` without them. A CRC is
linear, so the change in bytes 1–7 gives the change in byte 0 whatever the secret byte is
(checked on every pair of `0x0F` payloads in `2026-03-19-waldo22-capture2.txt` that share a counter value).
Making up key frames from nothing would need the table.

### Why the LIN wire must be cut

LIN is wired-AND: an extra node can only turn recessive `1` bits into dominant `0`
bits. `0x7F → 0xF9` needs bit 7 to go `0 → 1`, so the car's frame cannot be
patched in place. And the master (J533) owns the schedule, so a parallel node
cannot inject its own frames without collisions. Hence: split the bus, bridge it,
rewrite one frame.

---

## 2. Architecture

```
 clock spring / J533 side                                   J453 button set side
 (LIN master, 1k pull-up)                                   (+ anything daisy-chained)

 KL30a ─────────┬──────────────────────────────────────────────────────── KL30a
 GND   ─────────┼──────────────────────────────────────────────────────── GND
 SIG   ─────────┼──────────────────────────────────────────────────────── SIG
                │
 LIN_CAR ──┬────┼──[ K1: form-B PhotoMOS, closed when unpowered ]──┬───── LIN_WHL
           │    │                                                  │
        ┌──┴──┐ │   ┌─────────────── RP2040-Zero ───────────────┐ ┌──┴──┐  1k+D to INH
        │ U2  │ │   │ core1: bit-level bidirectional repeater    │ │ U3  │  (we are master
        │TJA  │RXD──┼─►  first falling edge wins direction,      ├─►TJA  │   on this side)
        │1021 │◄────┼──  release when both sides recessive 20µs  │◄┤1021 │
        │slave│ │   │ core0: UART0 decodes car-side frames;      │ │mastr│
        └──┬──┘ │   │  on PID 0x0D: block car→wheel, send own    │ └──┬──┘
       INH │    │   │  XX F9 FF 3F + checksum on wheel side      │    │ INH
           └────┴────► EN  TPS7B8150 (12V→5V, 3µA Iq) ──► 5V ──┘    └─► 1k+D
```

### 2.1 Bridging: bit-level, not frame-level

Core 1 runs a tight loop from RAM (~100 ns per iteration at 125 MHz, about 260 ns at
the default 48 MHz, see "Processor speed" in §4; a LIN bit at 19.2 kbit/s is 52 µs):

* **IDLE**: both TXD high. The first side whose RXD goes dominant wins the
  direction (car→wheel or wheel→car), and its level is copied to the other side's
  TXD.
* **Release** back to IDLE once *both* RXD lines have been recessive for 20 µs.
  Requiring both sides filters out our own echo from the far transceiver.

Headers, master-published data, slave responses, diagnostics (`0x3C`/`0x3D`) and
wake-up pulses pass through with sub-µs latency. The car sees exactly what it sees
today, so there is nothing to trip DTCs or response timeouts. The one exception is a
button frame with a remap, which the adapter answers itself (§2.5).

### 2.2 The backlight rewrite: frame `0x0D`

Core 0 decodes the car side with UART0 (break detection, sync, PID). When the PID
is `0x0D`:

1. It sets `block`: core 1 stops mirroring car → wheel (IDLE, wheel side quiet).
2. One bit time later it sets `inject` and writes `[b, 0xF9, 0xFF, 0x3F, checksum]`
   to UART1, whose TX pin (GP8) is only read internally by core 1 and copied to the
   wheel-side TXD. The wait matters: UART0 flags the PID in the middle of its stop
   bit, so sending straight away would cut the wheel's stop bit in half and the
   buttons would drop the header as a framing error.
3. It keeps receiving the car's own 4 data bytes + checksum. When they're complete
   and valid, the car's byte 0 becomes the brightness `b` for the **next** `0x0D`
   frame (one schedule period of lag, invisible).
4. `block` is dropped after the car's checksum byte. Core 1 drops `inject` itself as
   soon as UART1 is idle, so USB logging on core 0 can't hold the bridge in inject
   mode and swallow the next break.

The wheel side sees a normal header followed by a valid response about half a bit
after the PID's stop bit, well within LIN tolerances. The car side is unaffected.

The frame ID and payload are in the backlight module,
[`firmware/src/modules/backlight.c`](firmware/src/modules/backlight.c); its brightness settings
are changed over USB (§4). The injection delay is in
[`firmware/src/config.h`](firmware/src/config.h).

### 2.3 Power and sleep (KL30a is permanent 12 V)

* The car-side transceiver's **INH** drives the **EN** of a ~3 µA-Iq LDO
  (TPS7B8150). Asleep: INH floats, LDO off, MCU unpowered. Total draw is the two
  transceivers in sleep, ~10–20 µA.
* Asleep, the bypass K1 is closed, so a LIN wake-up from either side reaches U2 →
  INH high → LDO on → MCU boots. U3's INH is therefore not needed for power-up.
* Both WAKE_N pins are tied to VBAT (local wake unused, as the TJA1021 datasheet
  recommends against EMI wake-ups).
* The adapter goes to sleep on a `0x3C` go-to-sleep command (`data[0] == 0x00`),
  or after 4 s of bus silence: it closes the bypass, then pulls both `SLP_N` low.
  That removes its own power.
* The wheel-side master pull-up (1 kΩ + diode) hangs off U3's **INH**, so it
  disappears in sleep (NXP's recommended master termination).

### 2.4 Fail-safe bypass

**K1** is a *normally-closed* (form-B) PhotoMOS across the cut. Unpowered, crashed
(watchdog reset), during boot and in the passive and carsim operation modes, it joins the two LIN halves
back together. The buttons then work exactly as they do today, just without
backlight. The firmware energises K1 (opens the bypass) only once both transceivers
are in normal mode and the bus is idle, and only then starts the bridge (running
the bridge with the bypass closed would latch the bus low).

The SIG line (ACC on/off) never goes through the adapter.

### 2.5 Relayed frames: the button remap

The buttons answer the press frames `0x0E` and `0x0F` themselves, so those can't be
replaced the way `0x0D` is: the response starts before its content is known, and `0x0F`
even starts with a CRC over the bytes that follow. Passing the response on a few bytes
late would work for `0x0E` only, and it eats into the time LIN allows a response.

So for a frame that has a remap, the adapter answers the car in the wheel's place, one
poll late:

1. At the PID, core 1 stops mirroring in both directions (`relay`), so the wheel's own
   response stays off the car side.
2. If the wheel answered the previous header for this ID, the buttons module changes
   that response (key code, Travel Assist bit, the `0x0F` CRC), and 1.5 bit times after
   the PID's stop bit the adapter sends it to the car through UART1 and the car-side
   TXD (`answer`), with a new checksum. The car sees a slave that answers promptly.
3. Meanwhile a second receiver, a PIO UART on the wheel-side RXD, takes in the wheel's
   response to this header and holds it for the next one. Mirroring resumes when that
   response is complete, at the latest 6.8 ms after the PID (LIN's limit for 8 bytes).

Every response reaches the car once, in order and with its own counter, 30 ms later than
it would have (the frames repeat every 30 ms). If the wheel didn't answer, or its checksum
was wrong, the car gets no answer to the next header, so errors still show up as missing
responses. A held response older than 150 ms is dropped. The first header after a frame
is taken goes unanswered once (there is nothing held yet); handing a frame back skips one
counter value.

Only the frames a remap involves are taken: a remap between two wheel keys leaves the
cruise frame `0x0F` on the plain bit-level bridge, and with no remap set nothing changes
at all. The module and its settings are in §4.

---

## 3. Hardware (KiCad 10)

[`hardware/`](hardware/) is a complete KiCad 10 project, generated from one netlist
file so the schematic and the PCB can't drift apart:

| File | |
|---|---|
| [`adapter.kicad_sch`](hardware/adapter.kicad_sch) | Schematic, A3. ERC: 0 violations. PDF: [`render/adapter_sch.pdf`](hardware/render/adapter_sch.pdf) |
| [`adapter.kicad_pcb`](hardware/adapter.kicad_pcb) | 53.3 × 26.4 mm (the bottom edge is level with the module), 1.6 mm, 2 layers, no copper pour: GND is routed as traces like every other net (GND and KL30 0.4 mm, the rest 0.25 mm). All parts and silkscreen are on the top (the board name is on the back too), and most traces. Net names are printed beside the traces: every bottom trace run (GND, VBAT, KL30) on the back silkscreen, and the GND traces on the top; the bottom carries the crossings (11 vias). Routing is generated, then finished by hand in KiCad. No traces run under a part's body on the top (rule areas between the pad rows). Traces run horizontal/vertical/45°, every join and via is snapped (no jogs or slivers), and branches (T-junctions) only occur on nets that connect three or more pins. No traces run between the module's pin rows (rule area): 5 V and GND go around its USB end. The car block (U2, U4) and the wheel block (U3, R1/D4) are about 7 mm apart, with K1 and D1 between them. DRC (all severities, schematic parity, tracks centred on vias): clean |
| [`fab/`](hardware/fab/) | Gerbers + drill ([`adapter-gerbers.zip`](hardware/fab/adapter-gerbers.zip)), BOM, pick-and-place CSV |
| [`render/`](hardware/render/) | `top.png`, `bottom.png`, `iso.png` and `side.png` board renders, with the RP2040-Zero (simplified model from `tools/gen_3d.py`) |
| [`case/`](hardware/case/) | 3D-printable two-part snap-fit case (OpenSCAD source, STLs, renders), see "Case" below |
| [`lib/`](hardware/lib/) | Project symbol + footprint for the RP2040-Zero |
| [`tools/netlist.py`](hardware/tools/netlist.py) | **Source of truth**: parts, pin→net map, schematic + board placement |
| [`build.ps1`](hardware/build.ps1) | Regenerates everything: symbols/footprint → schematic → ERC → place → Freerouting → tidy pad exits → DRC → fab files. `-ExportOnly` keeps the board: ERC → DRC → fab files |

The routing in `adapter.kicad_pcb` is hand-finished, so after editing the board in KiCad run
`hardware\build.ps1 -ExportOnly` to refresh the fab files. A plain `build.ps1` run re-places and
re-routes from `tools/netlist.py` and overwrites the hand routing; the part positions in
`netlist.py` match the board.

If you move traces, redo the net labels first (KiCad closed; they are the group "net labels"
on the board and are replaced as a whole), then export:

```powershell
& "$env:LOCALAPPDATA\Programs\KiCad\10.0\bin\python.exe" hardware\tools\gen_pcb.py labels
```

### Hardware v2 (rev B): the same circuit on a smaller board

[`hardware-v2/`](hardware-v2/) is a second version of the board, with the same circuit, parts
and connector pins as rev A. The module lies along the board and its lines run underneath it.
That needs other GPIOs than rev A, so the firmware knows two **hardware types**: rev A is type
A, rev B is type B, and it finds out by itself which board it is on (§4). Rev A in `hardware/`
is unchanged. Rev B has not been ordered or built yet.

| | Rev A ([`hardware/`](hardware/)) | Rev B ([`hardware-v2/`](hardware-v2/)) |
|---|---|---|
| Board | 53.3 × 26.4 mm | **48.2 × 21.0 mm**, 28 % less area |
| RP2040-Zero | Upright, USB-C at the top edge | Turned 90° to the left: it lies along the board, USB-C at the left edge |
| Module lines | Around the module, GP1–GP7 | Under the module, straight into the transceivers |
| Hardware type | A | B: other GPIOs (table under "Connector pins"), GP14 tied to GND |
| Regulator cooling | 0.4 mm traces | GND copper: 34 mm² on top, 211 mm² on the bottom, joined by 6 vias |
| Vias | 11 | 18 (6 of them for the regulator's copper) |
| Routing | Generated, then finished by hand | Written out in [`tools/routes.py`](hardware-v2/tools/routes.py) |
| Case | [`hardware/case/`](hardware/case/) | None yet: the rev A case does not fit |

![Rev B, top](hardware-v2/render/top.png)

* **Module:** GP0–GP8 are the top pin row; 5 V, GND, 3V3, GP29–GP26, GP15 and GP14 the bottom
  row. The module's edge is level with the left board edge, so the USB-C socket points off the
  board.
* **Module lines:** each of the seven lines leaves its pin towards the middle of the module
  and runs under it on the top layer, straight into U2, R5 and U3, without a via. Under the
  module the lines of the top row come out above those of the bottom row, the top row in
  reverse pin order and the bottom row in pin order. The GPIOs are picked so that this is the
  order of the transceiver pins: GP1, GP0, GP29, GP28, GP27, GP26, GP15. With rev A's GP1–GP7
  the lines would come out mirrored.
* **Module height:** the module has to stand on its header spacers, 2.5 mm above the board,
  as on rev A. **Don't solder it flat onto a rev B board:** the solder points on its
  underside would then sit on the traces. Vias and copper areas stay out from under the
  module.
* **Hardware mark:** GP14 is tied to GND on the board. That is how the firmware tells a rev B
  board from a rev A board, where GP14 is not connected.
* **Rules kept from rev A:** no top traces under any other part, GND, KL30 and the bottom
  +5 V 0.4 mm and the rest 0.25 mm, traces at 0°/45°/90°, every join on a pad, via or shared
  end point, branches only on nets with three or more pins.
* **Power:** on the bottom layer, +5 V runs from C6 along the module's top pin row to pin 1,
  and GND from pin 2 along the bottom pin row to a via at TVS1. Both stay 0.5 mm away from
  the pins' solder pads. From TVS1, GND runs on the top past C3, U3 and C5 to J2. The bottom
  also carries the VBAT column with its branches and the KL30 link to D1; each has its name
  next to it.
* **Regulator (U4):** its ground end sits in a GND copper area that reaches J1, with a larger
  area on the bottom and six vias next to it. Both are there to spread the regulator's heat,
  under the solder mask like any trace. Estimated at roughly a third less temperature rise
  than rev A, with the bottom area as the larger half of that gain
  ([design log §20](docs/design-log.md)). Not measured.
* **Size:** the board is as wide as the module plus the parts, and as tall as the parts right
  of the module need. The two connectors on the right edge need about 20.3 mm, and K1 has to
  fit between their pin labels. A lower board needs parts under the module or another
  connector arrangement.
* **Checks:** ERC 0 violations; DRC 0 violations and 0 unconnected with all severities and
  schematic parity. The BOM files are identical to rev A's.

`hardware-v2\build.ps1` regenerates everything from [`tools/netlist.py`](hardware-v2/tools/netlist.py)
(parts and positions) and `tools/routes.py` (traces, vias, copper areas): schematic, board,
silkscreen, ERC, DRC, fab files in [`fab/`](hardware-v2/fab/) and renders. It needs KiCad 10 and
Python, not Freerouting. After editing the board in KiCad, use `build.ps1 -ExportOnly`: a plain
run rebuilds the board from the two files and overwrites hand edits. The `labels` step works as
on rev A.

Before ordering rev B, check the part orientations in JLCPCB's placement viewer again (D4 and
TVS1 are turned 180° compared with rev A). A rev B board needs firmware build 8 or newer.

### Hardware v3 (rev C): ESP32, the connectors at the far end

[`hardware-v3/`](hardware-v3/) is the board for an ESP32 instead of the RP2040, so that the
adapter can later talk to a phone over Wi-Fi or Bluetooth and take firmware updates that way.
The board is a carrier of **20.4 × 29.9 mm**. The module sits on top of it, and the two
connectors stand past the module's far end on the same side, so both cables leave at the end
opposite the USB socket. Side by side the connectors need 20.4 mm, which makes the board
1.2 mm wider than the module on each side. 57 % less area than rev A and 40 % less than rev B.
Rev A and rev B are unchanged.
**There is no firmware for rev C yet** (§4), and it has not been ordered or built.

The first rev C layout, of 24 November, had the module's own outline (18.0 × 23.5 mm) and both
connectors underneath, one at each short end. On 29 November the connectors moved to the top:
first into a strip along the module's right side (24.4 × 23.5 mm), then to the far end. The
circuit and the parts are the same.

| | Rev B ([`hardware-v2/`](hardware-v2/)) | Rev C ([`hardware-v3/`](hardware-v3/)) |
|---|---|---|
| Board | 48.2 × 21.0 mm, 2 layers | **20.4 × 29.9 mm**, 4 layers (GND plane and a power layer inside) |
| Module | Waveshare RP2040-Zero, beside the parts | Waveshare **ESP32-S3-Zero**, over the parts |
| Parts | All on the top | 19 on the top (17 under the module, the two connectors past its end), 8 on the bottom |
| Connectors | On the top, side by side on the right edge | On the top, side by side at the end away from the USB socket and opening to that edge: with the USB socket pointing up, J2 on the left and J1 on the right. Same pins |
| Supply | TPS7B8150 linear regulator, 5 V | LMR16006Y step-down converter, 4.6 V, through D5 |
| Transceivers | TJA1021T/20, SO-8 | TJA1021TK/20, HVSON-8 (3 × 3 mm): the same chip |
| Height | about 10 mm with the pin tails | about 10.4 mm: K1 underneath 2.1, board 1.6, gap 2.5, module 4.2 |
| Assembly at JLCPCB | One side | Both sides. The module is still soldered by hand |

![Rev C, top](hardware-v3/render/top.png)

![Rev C, bottom](hardware-v3/render/bottom.png)

* **Module:** the [ESP32-S3-Zero](https://www.waveshare.com/wiki/ESP32-S3-Zero) has the
  RP2040-Zero's outline and pin rows, two processor cores (the firmware gives one core to the
  bit-level bridge, §2.1), Wi-Fi and Bluetooth LE with a ceramic antenna on the module, 4 MB
  flash and a USB-C socket. Looked at and dropped: the Arduino Nano ESP32 (18 × 45 mm, twice
  as long; it does bring its own 6–21 V converter) and ESP32-C3 boards (one core, and the
  ESP32-C3-Zero has its USB lines on two of the pins used here).
* **Stack:** the module stands on its two 1×9 pin headers, 2.5 mm above the board, as on rev A
  and B. The "-M" version comes with the headers soldered on. The tallest part underneath, L1,
  is 2.0 mm: **use normal headers with a 2.5 mm spacer, not low-profile ones, and don't solder
  the module flat.** Trim the pins under the board to about 2 mm.
* **Top, under the module:** both transceivers (U2, U3), the step-down converter (U4, L1, D2,
  C1, C7, R2, R3), D5, R4, C5, the master pull-up R1 + D4 and the temperature sensor (TH1, R6,
  C8).
* **Top, past the module:** J2 and J1 side by side in a strip of 6.4 mm at the end away from
  the USB socket, both opening to that board edge. Their pin pads start 0.5 mm past the
  module's end. SIG and KL30 run straight from J2 to J1 on this side: SIG from pin pad to pin
  pad, KL30 under the two connectors. GND goes from one connector to the other through the
  plane, with two vias at each.
* **Bottom:** under J1 the bypass relay K1 with R5 and C4, under J2 the supply input D1 and
  TVS1, and C2, C3 and C6 under the module. The wheel half of LIN comes down through a via
  under J2 and runs along the board's end to K1; the car half comes down beside K1. From K1
  both go up into the board between the antenna window and the module's right pin row, to
  their transceivers. VBAT takes the same way on the power layer.
* **Pin names:** `WHEEL` and `CAR` on the top, in the 1.2 mm beside the module, each just
  above its connector. The pins of both are listed on the bottom. The two pin rows mirror each
  other: from the gap between the connectors outwards SIG, KL30, LIN, GND. J2's pin 1, at its
  outer end past GND, is not connected (`NC` in the list).
* **Supply:** a linear regulator would have to burn about 1 W: the ESP32 draws on the order
  of 100 mA with its radio on, and 340 mA in peaks. U4 is a 60 V, 0.6 A step-down converter at 2.1 MHz, set
  to 4.6 V by R2/R3 (0.765 V × (1 + 100k / 20k)). It feeds the module's 5V pin through D5; the
  module's own regulator makes 3.3 V. U4's enable pin hangs on U2's INH with R4 as pull-down,
  exactly like the regulator's EN before: asleep, the ESP32 has no power.
* **USB with 12 V connected:** D5 keeps USB power out of U4 and off the 12 V side. The 5V pin
  gets about 4.2 V from the adapter, less than a USB port's 5 V, so a port that is switched on
  feeds the module and nothing flows back into it. The module wires its 5V pin straight to the
  USB socket, so a port that is switched *off* would still be fed with about 4 V: unplug USB
  before the computer goes off, or keep using the isolator.
* **Protection:** D1 is now an RB160MM-60 (60 V, 1 A), the same part as D2. TVS1 is an SMF26A
  (200 W) instead of the SMAJ26A (400 W). The larger one did not fit the first rev C layout,
  and it was not put back when the diodes moved under the connectors.
* **Antenna:** the module's antenna is at the end away from the USB socket, which is now also
  the connector end. Under the antenna it is as before: a window of 10.5 × 3.2 mm has no part
  and no copper on any of the four layers, and KiCad's rule check now rejects a track, a via
  or plane copper there. Past the antenna there is now a lot: the connectors' pins start 0.5 mm from the module's end, the
  connectors reach up to the antenna's height, the GND plane runs under them, and both cables
  leave from there. Expect less range than with the connectors on the side. How much is not
  known: it was not simulated, and there is no board to measure. The phone only has to reach
  it from under a metre; check the signal strength at bring-up.
* **Temperature:** TH1, a 10 kΩ NTC thermistor, measures the board. It sits in the gap under
  the middle of the module, far from every outside surface. Its ground pad goes into the GND
  plane through the via beside it, so it follows the board and not one part. With R6 (10k to
  the module's 3V3 pin) it makes a divider on GP2, filtered by C8: 1.65 V at 25 °C, 0.97 V at
  50 °C, 0.42 V at 85 °C. Hot gives a low voltage, where the ESP32's ADC is at its best. The
  ESP32's own sensor reads the chip itself, so the firmware gets both: the board and the
  processor. Expect about ±2 °C (an estimate from the part tolerances). Below about −20 °C the
  voltage gets too close to the 3.3 V rail for the ADC to measure.

MCU pins (hardware type C). The seven LIN and bypass lines are on the module's right pin row,
in the order of the parts they go to. None is a strapping pin or a UART0 pin, and all are
high-impedance while the ESP32 starts, so the transceivers stay asleep and the bypass closed
until the firmware runs. The temperature line is on the left row:

| Line | ESP32-S3-Zero pin |
|---|---|
| U2 TXD / SLP_N / RXD (car side) | GP13 / GP12 / GP11 |
| U3 TXD / SLP_N / RXD (wheel side) | GP10 / GP9 / GP8 |
| K1 LED through R5 (bypass) | GP7 |
| TH1 board temperature (analog) | GP2 (ADC1 channel 1) |
| 5V, GND | supply from D5, ground |
| 3V3 | out of the module, to R6 only |

GP1 and GP3–GP6 are free, all on ADC1. GP3 is a strapping pin.

No pull-up resistors on the RXD lines here either: the firmware has to switch on the ESP32's
internal ones on GP11 and GP8.

Parts that differ from rev A and B:

| Ref | Part | Notes |
|---|---|---|
| U1 | Waveshare **ESP32-S3-Zero** (or -M, with headers) | Dual-core ESP32-S3FH4R2. Needs 3.7–6 V on its 5V pin. |
| U2, U3 | NXP **TJA1021TK/20** (HVSON-8) | LCSC C2999369. |
| U4 | TI **LMR16006YDDCR** (SOT-23-6) | 4–60 V in, 0.6 A, 2.1 MHz, 1 µA when off. LCSC C290195. |
| L1 | Sunlord SWPA4020S6R8MT | 6.8 µH, saturates at 2.2 A (above U4's current limit), 4 × 4 × 2 mm. LCSC C83425. |
| D1, D2 | ROHM RB160MM-60 (SOD-123F) | Reverse polarity; U4's catch diode. LCSC C323858. |
| D5 | B5819WS (SOD-323) | U4's output to the module's 5V pin. LCSC C22624. |
| TVS1 | Vishay SMF26A (SMF) | LCSC C1973422. |
| D4 | 1N4148WS (SOD-323) | Was 1N4148W. LCSC C2128. |
| C6 | 22 µF 25 V (0805) | U4's output capacitor. LCSC C45783. |
| C7 | 100 nF 16 V (0402) | U4's bootstrap capacitor. LCSC C1525. |
| R2, R3 | 100k, 20k (0402) | Set 4.6 V. LCSC C25741, C25765. |
| R4, R5 | 100k, 330 (0402) | As before, in 0402. LCSC C25741, C25104. |
| TH1 | Murata **NCP15XH103F03RC** (0402) | 10 kΩ ±1 % NTC, B 3380 K ±1 %, −40 to +125 °C. LCSC C77131. |
| R6, C8 | 10k 1 %, 100 nF 16 V (0402) | TH1's divider resistor and filter. LCSC C25744, C1525. |

K1, R1, C1–C5, J1 and J2 are the parts of rev A. The connector pins are the same, so a harness
made for rev A or B fits.

Checks: ERC 0 violations; DRC with all severities and schematic parity 0 violations and 0
unconnected. A separate script compared every pad's net with `netlist.py` and found all tracks
at 0°/45°/90° and 27 vias of 0.6/0.3 mm.

`hardware-v3\build.ps1` regenerates everything from [`tools/netlist.py`](hardware-v3/tools/netlist.py)
(parts and positions) and [`tools/routes.py`](hardware-v3/tools/routes.py) (traces and vias), as
on rev B, and writes the fab files to [`fab/`](hardware-v3/fab/) and the renders to
[`render/`](hardware-v3/render/). `build.ps1 -ExportOnly` keeps a board edited in KiCad.

Still open for rev C:

* **Firmware.** The firmware in this repository is for the RP2040. Rev C needs a port to the
  ESP32-S3 before it does anything. The port also has to read TH1.
* **Ordering.** Quoted at JLCPCB on 29 November 2026: $158.54 for 5 assembled boards, before
  shipping and VAT. The two items are in the cart, not paid. J1, J2, K1, D1, TVS1, C4 and R5
  were checked in JLCPCB's placement viewer in their new places. Details:
  [`docs/ordering.md`](docs/ordering.md) §4.
* **Not built.** The step-down converter is new in this project. Measure its output (4.6 V)
  and U4's temperature on the first board before the module goes on.
* **Antenna range.** The connectors and both cables stand right past the module's antenna
  (see above). Check the signal strength on the first board, with both plugs in.
* No case.

### Hardware v4 (rev D): rev C with CAN FD on both sides

[`hardware-v4/`](hardware-v4/) is rev C with a CAN FD part added. The car's CAN-L and CAN-H go
through the board the way LIN does, so the adapter can listen on that bus, send on it, or
stand between the car and the wheel and change what passes. **Both connectors are 6-pin**: the
four lines of rev C, then CAN-L and CAN-H. The board is **20.0 × 32.3 mm**: 2 mm wider than
rev C and 8.8 mm longer at the wheel end, the end away from the USB-C socket. The LIN part,
the supply and the temperature sensor are rev C's. **Rev D has not been ordered or built, and
there is no firmware for it** (§4).

Rev D was drawn from the first rev C layout, the one of 24 November with both connectors
underneath (18.0 × 23.5 mm). Where this section compares with rev C, it means that layout, not
the one above with the connectors on the top.

| | Rev C ([`hardware-v3/`](hardware-v3/)) | Rev D ([`hardware-v4/`](hardware-v4/)) |
|---|---|---|
| Board | 18.0 × 23.5 mm, 4 layers | **20.0 × 32.3 mm**, 4 layers |
| Connectors | J1 4-pin, J2 5-pin | J1 and J2 **6-pin** (JST GH SM06B) |
| CAN | none | CAN FD, one channel per side: 2 controllers, 2 transceivers, 2 bypass relays |
| Parts | 17 on the top, 10 on the bottom | 30 on the top, 16 on the bottom |
| Free module pins | GP1, GP3–GP6, TX, RX | none |
| Vias | 24 | 58 |

![Rev D, seen from the wheel end](hardware-v4/render/iso.png)

![Rev D, bottom](hardware-v4/render/bottom.png)

* **How CAN goes through:** pins 5 and 6 of J1 are the car's CAN-L and CAN-H, the same two
  lines on J2 are the wheel's. K2 (CAN-L) and K3 (CAN-H) are normally closed relays between
  the two halves, the idea of K1 on LIN: with the board off, asleep, or GP1 low, car and wheel
  are one bus, with 2 Ω in each line. GP1 high opens both relays. Each half then has its own
  controller and transceiver (U5/U6 on the car side, U7/U8 on the wheel side), and what goes
  from one half to the other is up to the firmware.
* **Listening and sending without splitting:** both controllers stay connected to their half
  while the relays are closed. Either one can then sniff the joined bus or send on it.
* **Without CAN wires:** the CAN part only hangs on the module's 3V3 pin and GND. With nothing
  on pins 5 and 6 the transceivers see a quiet bus, and LIN, the supply and the bypass work as
  on rev C. The plugs are 6-way either way; two positions stay empty.
* **MQB buttons:** the thread's rule that the CAN pins must stay off an MQB button set, or the
  horn sounds (§1), holds here too. With K2 and K3 closed, J2's CAN pins are the car's bus.
  For an MQB set leave J2 pins 1 and 2 empty: J1's two CAN pins alone make the adapter a node
  on the car's bus.
* **Controllers and transceivers:** the ESP32-S3's own CAN controller does classic CAN only,
  so CAN FD needs outside controllers. U5 and U7 are Microchip MCP2518FD (CAN 2.0 and CAN FD,
  up to 8 Mbit/s), both on one SPI bus with a chip select each and one 40 MHz oscillator (Y1).
  U6 and U8 are TI TCAN3413 transceivers, which run from 3.3 V alone. Their standby pins are
  tied to GND: they always listen, and whether the board sends is up to the controllers.
* **Termination:** each half has a 120 Ω resistor behind an open solder jumper: R11/JP1 for
  the car half on the bottom, R12/JP2 for the wheel half on the top. A blob of solder across
  a jumper connects its resistor. Both are open as delivered, so a bus that has its
  termination keeps it unchanged. Once the relays split the bus, each half needs a termination
  of its own; close the jumper on a half that would be left without one.
* **Pin names:** on the bottom `CAR` and `WHEEL` are in the strip beside the pin row, each at
  its end of the board, and `SIG` and `CH` mark the first and the last line at each connector.
  On the top, on the part the module leaves free: `SIG KL30 LIN GND CL CH`, the six lines from
  left to right as seen from that side. They run straight through, so it holds for J1 and J2.
* **The two plugs are the same now.** On rev C the 4-way and the 5-way plug could not be
  swapped. Here both fit both connectors, and J2 counts the other way round (its pin 1 is
  CAN-H). A swapped pair puts every wire on a wrong line: nothing works, and the car's CAN-L
  sits on the board's supply input, which disturbs the car's bus for as long as it is plugged
  in. Mark the plugs.
* **Layout:** K2 and K3 sit on the bottom across SIG, KL30 and LIN, which run on between
  their pad rows. The car's CAN pair leaves J1 between the module's pins, runs down a 1.2 mm
  strip outside the right pin row and comes back in below the last pin; the chip select from
  TX and the interrupt line to RX use the same strip on the inner layer. The SPI lines to U5
  go down a 0.8 mm strip outside the left pin row. U6 is under the module's end; U5, U7 and
  U8 are on the top of the extension, Y1 under U5. From rev C, C6 moved to the bottom (under
  L1's output pad), and C2 and R5 to the top.
* **Supply:** the CAN part takes its 3.3 V from the module's 3V3 pin. From the parts' listed
  figures: about 170 mA when both transceivers drive a dominant bit with the relays open
  (2 × 55 mA, 2 × 20 mA for the controllers, 4 mA for Y1, 2 × 7 mA for the relay LEDs), and a
  few tens of mA on a quiet bus. With the ESP32's 340 mA radio peaks that stays under the
  module regulator's 800 mA and U4's 0.6 A. Not measured.

MCU pins (hardware type D). The right pin row is rev C's. The left row and the two UART0 pins
carry the CAN part, so no pin is free:

| Line | ESP32-S3-Zero pin |
|---|---|
| U2 TXD / SLP_N / RXD (car side LIN) | GP13 / GP12 / GP11 |
| U3 TXD / SLP_N / RXD (wheel side LIN) | GP10 / GP9 / GP8 |
| K1 LED through R5 (LIN bypass) | GP7 |
| K2 and K3 LEDs (CAN bypass): high = car and wheel CAN split | GP1 |
| TH1 board temperature (analog) | GP2 (ADC1 channel 1) |
| SPI clock / data to the controllers (SDI) / data from them (SDO) | GP3 / GP4 / GP5 |
| Chip select of U7 (wheel side), with pull-up R10 | GP6 |
| Chip select of U5 (car side) | TX (GP43) |
| Interrupt of both controllers, active low | RX (GP44) |

What the firmware has to respect on this board:

* **No console on UART0.** TX is a chip select and RX the interrupt input, so logging goes
  over USB only. The boot ROM's start-up text on TX only toggles U5's chip select while the
  clock line is idle. TX has no pull-up of ours: it is high from reset on.
* **One interrupt line for two controllers.** Set both INT pins to open drain (`IOCON.INTOD`)
  before enabling any interrupt, switch on the ESP32's pull-up on GP44, and ask both
  controllers which one it was.
* **GP1 low = bypass.** The pin is high-impedance while the ESP32 starts, so the bus is
  joined until the firmware decides otherwise. Open the relays only once both controllers
  forward frames. The two LEDs take about 15 mA together: set the pin's drive strength up.
* The controllers' CLKO and GPIO0/GPIO1 pins are not connected. As the MCP2518FD datasheet is
  remembered (check it): CLKO puts out a tenth of the clock by default, and
  `IOCON.SOF` switches it to the quiet start-of-frame signal; GPIO0 and GPIO1 start as inputs
  and are better made outputs.

Connector pins of rev D, with the car's 6-pin button connector (table under "Harness"):

| Line | J1 CAR | J2 WHEEL | Car connector |
|---|---|---|---|
| SIG | 1 | 6 | 6 |
| KL30a | 2 | 5 | 2 |
| LIN | 3 (car half) | 4 (wheel half) | 3 |
| GND | 4 | 3 | 1 |
| CAN-L | 5 (car half) | 2 (wheel half) | 4 |
| CAN-H | 6 (car half) | 1 (wheel half) | 5 |

Parts added to rev C's:

| Ref | Part | Notes |
|---|---|---|
| U5, U7 | Microchip **MCP2518FDT-E/QBB** (VDFN-14, 3 × 4.5 mm) | CAN FD controller with SPI. U5 car side, U7 wheel side. LCSC C621395. |
| U6, U8 | TI **TCAN3413DRBR** (VSON-8, 3 × 3 mm) | 3.3 V CAN FD transceiver. LCSC C22445415. |
| Y1 | YXC OT201640MJBA4SL (2.0 × 1.6 mm) | 40 MHz oscillator, ±10 ppm, into both controllers. LCSC C669085. |
| K2, K3 | SUPSiC **GAQY412RS** (SOP-4) | Normally closed, 60 V, 250 mA, 2 Ω. One per CAN line. LCSC C42463226. |
| R8, R9 | 220 Ω (0402) | Relay LEDs, about 7 mA each, the forward current in the relay's listing. LCSC C25091. |
| R10 | 100k (0402) | Pull-up on U7's chip select. LCSC C25741. |
| R11, R12 | 120 Ω (0402) | Termination, behind JP1 and JP2. LCSC C25079. |
| JP1, JP2 | Solder jumper, two pads | Open. Not a part: nothing to place. |
| C9–C13 | 100 nF 16 V (0402) | Decoupling of U5, U7, U6, U8 and Y1. LCSC C1525. |
| J1, J2 | JST **GH SM06B-GHS-TB** (1×6, LCSC C133065) | Mating plug: **GHR-06V-S** housing + SSHL-002T-P0.2 crimps, or a 6-way GH pigtail. |

Checks: ERC 0 violations; DRC with all severities and schematic parity 0 violations, 0
unconnected and 0 parity issues. A separate script compared every pad's net with `netlist.py`
(47 footprints) and found all tracks at 0°/45°/90° and 58 vias of 0.6/0.3 mm.

`hardware-v4\build.ps1` works as on rev C. Every trace is written out in
[`tools/routes.py`](hardware-v4/tools/routes.py); an autorouter was tried for the CAN part and
not kept ([design log §34](docs/design-log.md)).

Still open for rev D:

* **Firmware.** The ESP32 port that rev C needs, and on top of it a driver for two MCP2518FD
  on one SPI bus and whatever should happen with the frames.
* **Not known: what is on those two wires.** Bit rates, and whether the car uses CAN FD
  there at all, have not been measured. The MCP2518FD handles classic CAN and CAN FD.
* **Crosstalk with the relays open.** An open relay still couples its two sides through its
  capacitance, which the part's listing does not give. On the first board, look at one half
  with a scope while the other carries traffic, with both halves terminated.
* **Placement at JLCPCB.** The rotations of U5–U8, K2, K3, Y1 and the 6-pin connectors in
  `jlc_export.py` come from JLCPCB's footprint drawings. They have not been seen in the
  placement viewer: check pin 1 of each when ordering.
* **Antenna.** The board now goes on for 8.8 mm past the module's antenna, with the ground
  plane, parts and J2 on it. Check the signal strength at bring-up.
* **Termination resistors** are 0402 (1/16 W): fine for signals, but a CAN line shorted to
  12 V with its jumper closed overloads one.
* **Not quoted.** From the part prices of 24 November, about $10 more per board than rev C
  in parts, and five more part types to set up. Details: [`docs/ordering.md`](docs/ordering.md) §5.

### BOM

The parts and connector pins below are the same for rev A and rev B; rev C's and rev D's
parts are in the sections above. The MCU pins differ: see the table under "Connector pins".

| Ref | Part | Notes |
|---|---|---|
| U1 | Waveshare **RP2040-Zero** | Soldered straight onto the board (not removable) on two **1×9 male headers** (2.54 mm) on the module's side rows, pins pointing down through the board. The headers' plastic spacer holds the module 2.5 mm above the board. Trim the pins under the board to about 2 mm after soldering. A module with a 5-pin header on its short end needs those pins cut flush with their spacer, as the board has no holes for them. The USB-C faces the top edge (rev B: the left edge) and sits above the board, so a USB cable plugs in with the module in place. |
| U2, U3 | NXP **TJA1021T/20** (SO-8) | U2 car side (slave), U3 wheel side (master). |
| U4 | TI **TPS7B8150-Q1** (WSON-6 2×2) | 5 V / 150 mA, 40 V in, ~3 µA Iq, EN driven by U2's INH. |
| K1 | **CPC1117N** (SOP-4) | 60 V normally-closed OptoMOS, the fail-safe bypass. |
| D1 | SS14 (SMA) | Reverse polarity, KL30 → VBAT. |
| D4 + R1 | 1N4148W + 1 kΩ | Master termination on LIN_WHL, fed from U3 INH. |
| TVS1 | SMAJ26A | VBAT clamp. |
| R4 | 100k | EN pull-down. |
| R5 | 330 | K1 LED, ~6 mA from the bypass pin (GP4 on rev A, GP28 on rev B; set to 12 mA drive strength). |
| C1 | 10 µF 50 V (1206) | VBAT bulk. |
| C2, C3 | 100 nF | VBAT decoupling U2 (also U4's input, right next to it) / U3. |
| C4 / C5 | 220 pF / 1 nF | LIN_CAR (slave) / LIN_WHL (master) node caps. |
| C6 | 2.2 µF | 5 V output. |
| J1 | JST **GH SM04B-GHS-TB** (1×4, 1.25 mm, SMD side entry, LCSC C189895) | Car side, at the board edge. The plug has a positive latch: it clicks in and only comes out with the latch pressed. Rated 1 A per contact, 50 V, −25…+85 °C (the same ceiling as the RP2040). Mating plug: **GHR-04V-S** housing + **SSHL-002T-P0.2** crimps (26–30 AWG), or a ready-made GH pigtail (the Pixhawk/drone standard, sold pre-crimped). |
| J2 | JST **GH SM05B-GHS-TB** (1×5, LCSC C189896) | Wheel side. Mating plug: **GHR-05V-S** + SSHL-002T-P0.2. Pin 1 is not connected; the extra position stops the wheel plug from fitting J1. |

JLCPCB places everything except the module, which is soldered by hand.
LCSC part numbers, the order and where to buy the rest: [`docs/ordering.md`](docs/ordering.md).

No pull-up resistors on the transceiver RXD lines (open-drain): the firmware enables the
RP2040's internal pull-ups on both.

### Connector pins

Pin names are on the top silkscreen, left of each connector. The order mirrors between J1 and J2 so the pass-through lines nest on one layer.

| J1 CAR (clock spring side) | J2 WHEEL (J453 buttons) |
|---|---|
| 1 SIG | 1 not connected |
| 2 KL30a | 2 GND |
| 3 LIN (car) | 3 LIN (wheel) |
| 4 GND | 4 KL30a |
| | 5 SIG |

GND, KL30a and SIG pass straight through the board. Only LIN is split.

MCU pins, per hardware type:

| Line | Type A (rev A) | Type B (rev B) |
|---|---|---|
| U2 RXD (car side) | GP1 | GP1 |
| U2 SLP_N | GP2 | GP0 |
| U2 TXD | GP3 | GP29 |
| K1 LED (bypass) | GP4 | GP28 |
| U3 RXD (wheel side) | GP5 | GP27 |
| U3 SLP_N | GP6 | GP26 |
| U3 TXD | GP7 | GP15 |
| Hardware mark | GP14 not connected | GP14 to GND |

On both boards the order follows the transceiver pins, so every one of these traces fits on
the top layer: around the module on rev A, under it on rev B. The car-side RXD is on GP1 on
both, because the firmware reads it with UART0. **GP8 is the internal injection UART, so
leave it unconnected.** The other pins are unused.

If you plug in USB while the board also has 12 V on KL30, U4 and the USB host both
feed the module's 5 V pin. Waveshare's FAQ confirms that pin is wired straight to
USB VBUS with no diode, so plug USB straight in only with KL30 disconnected. To log
with 12 V connected (bench tests and the car), put a USB isolator (or a cable with
VBUS cut) between laptop and board.

Mounting: conformal coat, heat-shrink, and tape the board (or the case below) to the
harness inside the wheel cavity, **away from the airbag deployment path and the clock spring**.

### Case

[`hardware/case/`](hardware/case/) has a two-part snap-fit case for the rev A board with the
RP2040-Zero soldered on (rev B has no case yet): **57.5 × 30.6 × 16.6 mm** outside (base 11.5 mm, lid 5.1 mm
plus its inner lip and tabs). Both halves are printed in opaque black.

* **Base:** the board rests on a 0.8 mm ledge, 3 mm above the floor, so the module's header
  pins clear it once trimmed to about 2 mm. J1 and J2 plug in through two notches in the
  right-hand wall, open at the top, so the plugs go in with the lid off.
* **Lid:** a lip inside the base wall carries a 0.35 mm snap ridge that clicks into a groove
  in the base. Six tabs press the board edge down where the edge is free of parts.
* **USB-C:** the cable plugs in through a 12.5 × 6.5 mm window, half in the base wall and
  half in the lid, so logging and firmware updates work with the case closed.
* **Opening:** pry at the slots on the two short ends with a fingernail or a small screwdriver.
* **Printing:** `adapter_case_base.stl` floor down, `adapter_case_lid.stl` is already upside
  down (roof on the bed). No supports needed. Use **black PETG or ASA**, not a transparent
  filament: a car parked in the sun gets hot enough to soften PLA.
* **Fit:** the clearances (`gap`, `lip_gap`, `ridge`) depend on the printer; change them in
  [`adapter_case.scad`](hardware/case/adapter_case.scad) if the lid is too tight or too loose.
  If the module sits higher or lower than the 2.5 mm header spacer, set `header_spacer`.

The part sizes come from the board and KiCad's 3D models. `part = "check_base"` and
`"check_lid"` intersect each half with a model of the board, the soldered module and the
plugs; both render empty. Export with OpenSCAD (2021.01 or newer):

```bash
openscad -o adapter_case_base.stl -D 'part="base"' adapter_case.scad
```

```bash
openscad -o adapter_case_lid.stl -D 'part="lid"' adapter_case.scad
```

### Harness (reversible)

The female J453 connector (`5WA 972 705 A`) is hard to source (waldo22, p6). waldo22
has since found the board-side connector (p12): TE **`2331710-1`**, a 6-pin header with
male pins (1.65 mm pitch, right-angle SMD; TE lists it under NanoMQS 0.50), the one on the
car side of his board
([MQB_to_MEB_button_LIN_translator](https://github.com/waldo22/MQB_to_MEB_button_LIN_translator)
README). The car's plug goes straight into it. TE's drawing of the header names the plug
that mates with it, which a cable from the board to the buttons would need: receptacle
housing **`1-2332943-1`** / **`2332945-1`**. TE marks both as restricted products, and
Mouser, Digi-Key and LCSC do not list them (29 November 2026), so that plug still comes
only with a VW harness. The 6-way NanoMQS plug that Mouser does stock (`2208338-1`, 1.8 mm
pitch) is for another header. JLCPCB does not stock the header, but can assemble it once
it is bought through their Global Sourcing or sent in
([`docs/ordering.md`](docs/ordering.md) §2). So a plug-in version of this board is possible
later for the car's plug; the cable to the buttons would still be cut from a VW harness.

For now, buy a spare airbag / MFSW harness **`14A 971 584`** (~$35) and splice the adapter
into that. That part number is listed for the 2024–25 ID.4, so check it for an ID.3 before
ordering:

* Cut the harness and splice a GH pigtail onto each half (solder + heat-shrink; the
  harness wires are thicker than GH's 26 AWG): clock-spring side to a 4-way plug for
  **J1**, button side to a 5-way plug for **J2**.
* Wire each line as in the table below. LIN is the only line the board splits; GND,
  KL30a and SIG pass straight through it. Keep the two LIN wires apart: clock-spring half to
  J1-3, button half to J2-3. If they end up the other way round, buttons work but the
  backlight doesn't; `lin swapped` (§4) fixes that in firmware on a type A board.
* **CAN-L/CAN-H** (pins 4/5): de-pin and insulate on the button side, as the thread
  already requires. Insulate the cut ends on the car side too, each on its own: they
  are still on the car's live CAN bus. On rev D the car-side ends go to J1 pins 5 and 6
  instead (two 6-way plugs, pin table in the rev D section of §3); the button side of an MQB
  set stays insulated there too.

Swapping the original harness back restores stock.

**6-pin button connector (T6ah on ID.4):**

| Pin | Signal | Wire colour | What to measure (car awake, buttons plugged in) | Adapter |
|---|---|---|---|---|
| 1 | GND (terminal 31) | brown | 0 Ω to body ground | J1-4 and J2-2 |
| 2 | KL30a, fused battery + (always on) | black | battery voltage, also with the car asleep | J1-2 and J2-4; also powers the board |
| 3 | LIN, 19200 baud | white (slightly pink) | about 12 V idle; a meter reads a bit lower while frames run | J1-3 car half, J2-3 button half |
| 4 | CAN-L | red (ID.4 harness); not fitted on Atlas/Taos harnesses | about 1.5–2.5 V while the CAN bus is awake | none: insulate |
| 5 | CAN-H | green (ID.4 harness); not fitted on Atlas/Taos harnesses | about 2.5–3.5 V while the CAN bus is awake | none: insulate |
| 6 | SIG: ACC / Travel Assist on/off switch line (3G0 buttons) | yellow | about 12 V, drops to about 0.5 V while the on/off button is pressed | J1-1 and J2-5 |

Sources: waldo22's labelled photo of an Atlas button connector
([post #80](https://www.vwidtalk.com/posts/339824/), p4; also in
`docs/vwidtalk-steering-wheel-buttons-attachments.zip` as
`post080_Connector_with_lid_open.jpg`) gives the pin numbers and the brown, black, white
and yellow wires. Pin 1 is at the end with the brown wire. The red and green CAN wires of
the ID.4 harness are from Valor ([post #69](https://www.vwidtalk.com/posts/338975/),
"4/red/CAN-L, 5/green/CAN-H") and waldo22 ([post #76](https://www.vwidtalk.com/posts/339769/)).
Signal names per pin: Vol-4er's wiring-diagram table
([post #87](https://www.vwidtalk.com/posts/341625/)). SIG behaviour: waldo22's
measurement ([post #157](https://www.vwidtalk.com/posts/343586/)).

> ⚠️ The colours of pins 1–3 and 6 come from an Atlas harness. The ID.3/ID.4 harness
> (`14A 971 584`) hasn't been photographed with its pins named, so **measure before
> cutting.** Vol-4er's table (p5) lists pins 4/5 as "CAN-H, CAN-L", the other way round
> from the photo and Valor; that doesn't matter here since both get insulated. waldo22's
> [post #84](https://www.vwidtalk.com/posts/341581/) quotes Gemini saying "pin 2"; he
> tested it, and the CAN pins are 4 and 5.

> ⚠️ J1158 (hands-on detection, needed for Travel Assist) is not on the 6-pin harness.
> It plugs into J453's 3-pin `GND, LIN, KL30` connector (T3br on ID.4), which takes
> its LIN from the button module, so it always ends up on the *wheel* side of the
> adapter. `2026-03-19-waldo22-capture2.txt` shows it on this bus as NAD `0x30` (`HOD1ZONE`). Its traffic
> (diagnostics, probably also `0x11`) goes through the bridge, and it also receives the
> rewritten `0x0D`. The bridge is transparent, so it should still work; bring-up step 4
> checks it. Only if it doesn't: cut J1158's own lead and splice its LIN wire onto the
> car-side LIN wire of the harness. That needs no extra pad on the board.

---

## 4. Firmware

[`firmware/`](firmware/): Pico SDK (C), RP2040. It runs on rev A and rev B. Rev C and rev D
have an ESP32-S3 and need a port of this firmware, which has not been written. Rev D's CAN
part needs a driver of its own on top of that (§3, rev D).

| File | Role |
|---|---|
| [`src/config.h`](firmware/src/config.h) | Fixed pins, baud rate, bus timings, carsim schedule. |
| [`src/board.c`](firmware/src/board.c) | Hardware type A or B: which one this board is, and its pins. |
| [`src/lin.h`](firmware/src/lin.h) | PID parity, classic/enhanced checksum, frame type. |
| [`src/main.c`](firmware/src/main.c) | Start-up, operation mode, processor speed, sleep, watchdog. |
| [`src/bridge.c`](firmware/src/bridge.c) | Core 1: bit-level repeater (normal), wheel-side driver (carsim). |
| [`src/bus.c`](firmware/src/bus.c) | Car-side frame decoder (UART0 IRQ), module hooks, frame rewrite, relayed frames with their wheel-side receiver (PIO), log. |
| [`src/carsim.c`](firmware/src/carsim.c) | Operation mode carsim: master schedule and the guard. |
| [`src/settings.c`](firmware/src/settings.c) | Operation mode, processor speed and module settings in flash. |
| [`src/console.c`](firmware/src/console.c) | USB commands and status. |
| [`src/led.c`](firmware/src/led.c) | The module's RGB LED: flashes at start-up, on connect and after a save. |
| [`src/module.h`](firmware/src/module.h), [`src/modules.c`](firmware/src/modules.c) | Module interface and the list of modules. |
| [`src/modules/backlight.c`](firmware/src/modules/backlight.c) | Backlight module: the `0x0D` rewrite. |
| [`src/modules/buttons.c`](firmware/src/modules/buttons.c) | Buttons module: the button remap in `0x0E` and `0x0F`, and the list of buttons. |

Build (this machine has Pico SDK 2.3.1 in `C:\Users\Windows\pico-sdk`, ARM GCC 14.2,
CMake, Ninja and a prebuilt picotool; `PICO_SDK_PATH` and `picotool_DIR` are set as
user environment variables):

```bash
cmake -S firmware -B firmware/build -G Ninja
```

```bash
cmake --build firmware/build
```

Flash `firmware/build/lin_light_bridge.uf2` by holding BOOT on the RP2040-Zero while
plugging in USB, or with the console app's **Firmware update** (below).

**Build number:** [`firmware/BUILD_NUMBER`](firmware/BUILD_NUMBER) holds one whole number.
Raise it by one for every new firmware version; the next build picks it up. The board
prints it first in `status` (`firmware: lin_light_bridge build 1`), and `picotool info`
shows it as the program version.

**Hardware type:** the same firmware runs on both boards (from build 8). At start-up it reads
GP14 with its pull-up on: low means type B (rev B ties the pin to GND), high means type A (on
rev A nothing is connected to it). It then uses that type's pins, listed in §3 and in
[`src/board.c`](firmware/src/board.c). `status` prints the result as `hardware: A` or
`hardware: B`, and the console app shows it in its header. The two pin sets share only the
car-side RXD input. Firmware that takes one board for the other therefore drives only pins
with nothing on them: the bypass stays closed and the buttons keep working, unlit. It can't
put the transceivers to sleep either, so the board would most likely stay powered (a TJA1021
holds INH high until it has been put to sleep once): don't leave it in the car like that. A
rev B board that reports `hardware: A` has a GP14 pin that isn't soldered to the board.

**LIN wires swapped (`lin swapped`, build 15):** for a harness where the car's LIN wire ended
up on J2-3 and the buttons' on J1-3, and can't be re-pinned. Everything but the backlight
rewrite and the remap still works that way round (the bridge copies both directions), but the
rewritten `0x0D` goes back to the car, collides with the car's own response, and the
buttons stay dark; the car also misses the two polls after it. `lin swapped` makes the
firmware treat J2 as the car side: the car and wheel pins change places, the car side is
read with UART1 on GP5 (U3's RXD), and the board's own frames come from UART0 TX on GP12
(free on both board types) instead of UART1 TX on GP8. `status` shows `lin: swapped (car on
J2, buttons on J1)` or `lin: normal (car on J1, buttons on J2)`. Type A only: on type B,
J2's RXD is on GP27, which no UART can read. The master pull-up (R1) then sits on the car's
side and the buttons' side has only slave pull-ups; in the car that works (design log §26). Car sim with `lin swapped` plays the car on J1, without a master pull-up:
leave it `normal` on the bench.

**LED:** the RP2040-Zero's RGB LED (a WS2812 on GP16) flashes **blue once** at every
start-up, so a restart or a watchdog reset shows, **green once** when a computer connects
(a program, such as the console app, opens the USB serial port), **yellow once** when it
disconnects again, and **green twice** after a `save` (**red five times** if the save
failed). During a firmware update from the console app the LED should stay yellow while the
board is in update mode: the app's disconnect starts the yellow flash, the board jumps into
the bootloader before it ends, and the LED holds its colour until the new firmware's blue
start-up flash. It runs on a PIO state machine, so it never holds up
the bus timing, and it is dimmed (`LED_LEVEL` in `config.h`). If the green flashes show red,
the module's LED takes RGB instead of GRB order: set `LED_SWAP_RG` to 1.

USB serial log (any terminal). There's one line per frame seen on the car side: PID,
data, checksum. A slave's response shows up here too because it is mirrored onto
the car side. For `0x0D` the line also shows what was sent to the wheel instead:

```
C 0D 0B 7F 0B 3F 1E   -> W 0B F9 FF 3F AE
```

(`1E` is the checksum from waldo22's capture. PID parity and the enhanced-checksum
code were checked against all three captured `0x0D` frames.)

A button frame the buttons module changed shows what the car got, then what the wheel
sent (here View, `23`, sent as OK, `07`):

```
C 8E 8A 07 00 01 A0 00 00 00 3E   <- W 8A 23 00 01 A0 00 00 00 22
```

Before it sleeps, the adapter prints the frames it still has buffered, then
`sleep: go-to-sleep command` (the car sent `0x3C`) or `sleep: bus idle` (no traffic for 4 s).

### Operation modes and modules

The **operation mode** sets what the board as a whole does on the bus:

| Operation mode | What the board does |
|---|---|
| `normal` | Sits in the LIN wire: bypass open, the bridge runs, modules rewrite their frames. A module that was never set up starts here. |
| `passive` | Bypass closed, transmits nothing. Modules only observe; every frame is logged. |
| `carsim` | Bench only: the board plays the car on J2, see "Carsim (bench)" below. Never saved: it lasts until power-off. |

**Processor speed.** The RP2040 runs at **48 MHz** by default, or at 125 MHz (the Pico
SDK's own speed) with `cpu 125`. At 48 MHz it draws less current, so the 5 V regulator
U4 has roughly 40 % less heat to get rid of (an estimate, see
[`docs/design-log.md`](docs/design-log.md) §17 and §18). The adapter works the same at
either speed: every delay comes from the microsecond timer, not from the clock, and the
bridge loop stays far below a bit time. Like the operation mode, the speed is fixed for a
run: `cpu` saves only the new speed to flash (the stored mode and module settings stay as
they are; other unsaved changes carry over) and restarts the board.

Each feature is a **module** that can be switched on and off and has its own settings.
What a module does depends on the operation mode: in `normal` it changes the frames it owns
(what the wheel gets from the car, or what the car gets from the wheel), in `passive` it
only watches, and in `carsim` it sends its frames the way the car would.

A module that is **off is unloaded** and does nothing: none of its code runs (no rewrite, no
watching, no carsim frames), its frames pass through unchanged, carsim drops its frames at
once, and its settings can't be changed until it is on again. Switching it on loads it
fresh, without whatever it had seen before it was switched off. There are two modules:

**`backlight`** (on by default): the button backlight, frame `0x0D`.

| Setting | Default | Meaning |
|---|---|---|
| `mode follow\|fixed` | `follow` | `follow` copies the car's brightness (byte 0, clamped to 100); `fixed` always sends `level`. |
| `min 0-100` | `0` | Lowest brightness in `follow` mode, to keep the buttons faintly lit when the car sends 0. |
| `level 0-100` | `100` | Brightness in `fixed` mode. |
| `carmode fixed\|breathing` | `breathing` | Carsim: the brightness the simulated car sends. `breathing` goes from 0 to 100 and back, 4 s for the round trip; `fixed` holds `carfixed`. Not saved (see below). |
| `carfixed 0-100` | `100` | Carsim: the brightness in `carmode fixed`. Not saved (see below). |
| `carframe id\|mqb` | `mqb` | Carsim: send `0x0D` as the ID does (`b 7F b 3F`, for a second board), or as this module rewrites it (`b F9 FF 3F`, buttons straight on J2). Not saved (see below). |
| `carflags <hex>` | `F9FF3F` | Carsim, MQB frame only: bytes 1–3 of `0x0D`, 6 hex digits. Their bits are still unmapped (§6). Not saved (see below). |
| `carwalk off\|bits\|byte1\|byte2\|byte3` | `off` | Carsim, MQB frame only, brightness `carfixed` throughout. `bits` flips each of the 24 bits of `carflags` in turn, byte 1 bit 7 first: 2 s flipped, 1 s back, 72 s in all, then it switches itself off; each step is logged as `backlight: walk 3/24: byte 1 bit 5 flipped: D9 FF 3F`. `byte1`–`byte3` run that byte through `00`–`FF` (0.12 s each, 31 s a round, the other two bytes as in `carflags`) and loop until `carwalk off`; each value is logged as `backlight: sweep byte 1 = 7F: 7F FF 3F`. `on` still means `bits`. Not saved (see below). |

The carsim settings are never saved, like the carsim mode itself: they start at their
defaults after every restart, and changing them is no unsaved change.

**`buttons`** (on by default; out of the box `previous` sends `up` and `next` sends `down`): the car gets another button than the one pressed
on the wheel. Every button is a setting, and its value is the button the car gets instead,
or `none`:

```
buttons view ok        the View button now works as OK
buttons view none      View is View again
buttons defaults       back to previous = up and next = down, nothing else remapped
```

| Button | Frame | Code | | Button | Frame | Code |
|---|---|---|---|---|---|---|
| `menu-right` | `0x0E` | `02` | | `view` | `0x0E` | `23` |
| `menu-left` | `0x0E` | `03` | | `heat` | `0x0E` | `25` |
| `up` | `0x0E` | `04` | | `radar` | `0x0E` | `0C` |
| `down` | `0x0E` | `05` | | `set` | `0x0F` | `81` |
| `ok` | `0x0E` | `07` | | `cruise-up` | `0x0F` | `82` |
| `vol-up` | `0x0E` | `10` | | `cruise-down` | `0x0F` | `84` |
| `vol-down` | `0x0E` | `11` | | `res` | `0x0F` | `88` |
| `next` | `0x0E` | `15` | | `distance` | `0x0F` | `B0` |
| `previous` | `0x0E` | `16` | | `travel-assist` | both | `74` + bit |
| `voice` | `0x0E` | `19` | | | | |

`radar` (code `0C`, from build 10) is not in `2026-03-19-waldo22-capture2.txt`: it was found on another button
set.

* Any button can be sent as any other, also across the two frames and to or from Travel
  Assist. A remap is not followed further (`view ok` plus `ok up` makes View an OK), so two
  buttons can be swapped.
* Only the key code changes (and for Travel Assist its bit, with the `0x0F` CRC adjusted).
  The counters and all other bytes stay the wheel's own, so a wheel key remapped to another
  wheel key keeps its long-press stages (byte 3). Across the frames they are lost: a wheel
  key sent as a cruise key has none (`0x0F` has no stages), and a cruise key sent as a wheel
  key always has byte 3 `01`.
* In `normal` the module takes a frame only while a remap involves it, and the adapter then
  answers the car for the wheel, one poll (30 ms) late: see §2.5. A remap across the frames
  shows up to 20 ms later still. In `carsim` the board is the car, so its log shows the
  remapped frame at once (bench test with one board). `passive` never remaps.
* A press seen in one frame stops counting in the other frame 150 ms after it was last
  reported, so a button can't stay pressed when its frame stops coming.
* The 0/1 cruise switch is the SIG wire, not LIN, so it can't be remapped.

**To find codes the car knows but no button sends** (probe mode, build 22): switch it on
once from the console, then work from the wheel in the car (`mode normal`):

* **View** sends the probe code. Press it, then hold it ~3 s, and watch the car.
* **Up** goes to the next code no button has, **Down** to the previous one. Up and Down
  don't reach the car while probe mode is on. Each press steps once, and the board prints
  the new code (`probe: on (press view to send frame 0x0E with code 06, press up/down to cycle codes)`).

The buttons mark a long press in `0x0E` byte 3 (`01`, then `04`/`05`/`06`, see "Long
presses" above). Probe mode replaces only the code and passes byte 3, so holding View sends
those stages with the probe code. In the cruise frame (`setframe cruise`) there are no stages.

```
probe on                     probe mode on, from the last code (0x0E 01 after a restart)
probe off                    View, Up and Down work as usual again
probe send 26                jump to code 26 (and switch probe mode on)
probe next | prev            step from the console instead of the wheel
probe setframe cruise        codes go in 0x0F, from 83 (setframe normal: 0x0E, from 01)
probe setsendbutton heat     another wheel key sends the code; setnextbutton and
                             setprevbutton change the step keys the same way
```

Only `0x0E` buttons can be probe keys, each with one role. Nothing here is saved: a restart
switches probe mode off and gives View, Up and Down their roles back. While probe mode is on,
other buttons and their remaps work as usual (with the default remaps, Next Track still sends
Down to the car).

About 240 `0x0E` codes, so a pass takes 30–40 minutes. Do it parked, ignition on, and once
more with READY on for codes that only matter while driving. Codes the car doesn't know are
most likely ignored, but read and clear the fault memory afterwards. A code that does
something can be added to the list as below.

**To add a button** (another button set with keys that aren't listed): press it and read
its code from the log, where the console app names it `0x0E key 1A` or `0x0F key 90`. Add a
line to the list in [`modules/buttons.c`](firmware/src/modules/buttons.c) with the next free
slot number, a name, the frame and the code. The slot is what a saved remap refers to, so
never change or reuse one; the list holds 47. The console app shows the new button without
changes, named after the firmware name (`mode-left` becomes "Mode left"). To name it
elsewhere too, add it to `buttons.keys0E`/`keys0F` (log and Button presses card) and
`modules.settingNames.buttons` (remap list) in [`en.ts`](webapp/src/i18n/en.ts).

Commands, in the same USB terminal:

| Command | |
|---|---|
| `status` | Firmware build, hardware type, operation mode, processor speed, every module with its settings, and whether they're saved. Also printed whenever a terminal connects. |
| `help` | All commands and modules. |
| `modules` | Every module: on (loaded) or off, the frame IDs it touches, and what it does. |
| `mode normal\|passive\|carsim` | Restarts in that operation mode (`mode: normal, restarting`; `mode: carsim until power-off, restarting`). Nothing is written to flash: `save` keeps the new mode, otherwise the next power-up starts in the saved one. |
| `cpu 48\|125` | Processor speed in MHz. Saves only the speed to flash and restarts at it (`cpu: 48 MHz saved, restarting`), in the same operation mode; other unsaved changes carry over. `cpu` alone prints the current speed. |
| `lin normal\|swapped` | Which connector has the car's LIN wire: `normal` J1, `swapped` J2 (see "LIN wires swapped" above; hardware A only). Saves only this to flash and restarts (`lin: swapped saved, restarting`), like `cpu`. `lin` alone prints it. |
| `trace` | Debug: waits for the next `0x0D` rewrite (operation mode normal, backlight on), records every level change on car RXD/TXD, wheel RXD/TXD, the injector's TX pin and the bypass, plus every car-side UART byte with its error flags, from 1.5 ms before to 30 ms after it, then prints them (`P <us> car_rx car_tx whl_rx whl_tx inject bypass`, `U <us> <byte> [FE] [BE] [OE]`, times from the PID). The capture runs in the main loop, so an interrupt can now and then leave a gap: run it again if the part after the PID is empty. |
| `probe on\|off`, `probe send <hex>\|next\|prev`, `probe setframe normal\|cruise`, `probe setsendbutton\|setnextbutton\|setprevbutton <button>` | Test (probe mode): View sends the probe code to the car (`0x0E`, or `0x0F` with the CRC corrected after `setframe cruise`), Up/Down step to the next/previous code no button has and don't reach the car. Only the code is replaced, so a long press stays a long press. The `set…button` commands give the three roles to other `0x0E` buttons. Never saved: a restart switches it off and resets the keys. Needs the `buttons` module on. Prints `probe: on (press view to send frame 0x0E with code 26, press up/down to cycle codes)`, also after every step from the wheel. |
| `backlight` | The module's settings and what they do. |
| `backlight on\|off` | Load or unload the module. |
| `backlight min 10` | Change a setting (only while the module is on). |
| `backlight defaults` | That module's settings back to its defaults; on/off stays. |
| `buttons view ok` | Remap a button; `buttons view none` removes it. The other module commands work the same (`buttons`, `buttons on\|off`, `buttons defaults`). |
| `save` | Keep the current settings, operation mode (not carsim) and processor speed in flash. No restart. The only command that writes flash. |
| `revert` | Undo unsaved module changes: every module back to the settings in flash. The operation mode and speed stay as they are for this run. |
| `defaults` | Every module back to its defaults, saved to flash (the stored mode and speed stay), then a restart (`defaults: saved, restarting`). |
| `restart` | Restarts the board like a power-up (`restart: from saved settings, restarting`): unsaved changes are dropped, carsim ends and the board starts in its saved mode. Nothing is written to flash. From build 23. |

Module changes apply immediately, so values like `backlight min` can be tried out live, and
only stick after `save`. The same goes for a mode or speed change: `status` shows
`settings: not saved` until `save`. A save pauses the car-side receiver for about 50 ms (the flash
erase), so a frame that passes then goes to the wheel unchanged, and a button frame goes
to the car as the wheel sent it, without its remap. Example status:

```
firmware: lin_light_bridge build 15
hardware: A
lin: normal (car on J1, buttons on J2)
mode: normal
cpu: 48 MHz
backlight: on mode=follow min=0 level=100 carmode=breathing carfixed=100 carframe=mqb carflags=F9FF3F carwalk=off
buttons: on menu-right=none menu-left=none up=none down=none ok=none vol-up=none vol-down=none next=none previous=none voice=none view=ok heat=none radar=none set=none cruise-up=none cruise-down=none res=none distance=none travel-assist=none
settings: saved
```

Settings live in the last 4 KB of the module's flash, so they survive power cycles and
firmware updates (a UF2 only rewrites the blocks it contains). The processor speed has a
record of its own there (firmware before build 3 skips it), so has the LIN swap (from build
15; older firmware skips it and runs `normal`), and each module has its own
record with a version number. If a firmware update changes a module's settings, that
module starts from its defaults. Commands also work with USB power only (no 12 V): the
board then sits in its sleep wait, which still takes commands.

A restart (mode change, waking from sleep) doesn't write flash: the board carries
its live settings, mode and speed over in a block of RAM that start-up leaves alone and a
power-off loses, and reads it back once at start-up (a crash afterwards starts from flash).
So unsaved changes survive a restart but not a power-off. Carsim is never stored: every
power-up starts in the saved `normal` or `passive` mode. Firmware before build 4 saved all
settings on every mode or speed change; before build 7 `cpu` saved nothing and `defaults`
didn't save or restart.

To add a module: write `src/modules/<name>.c` with a `module_t` (see
[`module.h`](firmware/src/module.h)), give it an unused `key`, and list it in
[`modules.c`](firmware/src/modules.c) and `CMakeLists.txt`. A module only touches the
frame IDs it lists. Its `rewrite` hook runs in the UART interrupt right after the PID,
so it has to be `__not_in_flash_func` and quick. Give it a `load` hook if it keeps state
(like the last brightness seen): it runs every time the module is switched on. After
changing `module_on[]`, call `modules_sync()`; it runs the `load` hooks and hands the
frames to the modules that are on.

`rewrite` is for frames the car fills in. For frames the wheel answers, a module lists
`relay_ids` and gets each response in its `relay` hook, to change in place before the
adapter sends it to the car (§2.5). Its `relays` hook says whether it wants a frame right
now, so a module without anything to change leaves the frame alone.

A module whose settings each pick one of its other settings, like the button remap,
describes them all with one help line: `* none|*  <description>`. `*` as the key stands
for every setting, `*` among the options for the other settings' names. The console app
then shows the settings as a list of select boxes, with the plain option (`none`) as the
empty choice.

Example `modules` output (the buttons module lists the frames it takes right now, `-`
without a remap):

```
modules: 2 of 2 loaded
  backlight  on   0x0D         MQB format
  buttons    on   0x0E         button remap
```

### Console app

[`webapp/`](webapp/) is a browser front end for all of this (React + Chakra UI v3,
Vite). It talks to the board over Web Serial, so it needs **Chrome or Edge** on a
computer, served over HTTPS or from `localhost`.

```bash
npm --prefix webapp install
```

```bash
npm --prefix webapp run build
```

Upload the contents of `webapp/dist/` to any static web host; the paths are relative, so
a subfolder works too. `npm --prefix webapp run dev` serves it locally while editing.

All of the app's own text lives in [`webapp/src/i18n/en.ts`](webapp/src/i18n/en.ts). To add a
language, copy it to e.g. `nl.ts` (typed as `Messages`, so a missing key fails the build) and
list it in `webapp/src/i18n/index.ts`; the browser's language picks it. Text the board prints
(settings descriptions, log lines) comes from the firmware and is not translated.

Open the page, click **Connect** and pick the RP2040 in the browser's list. The header
shows the board's firmware version and, from build 8, its hardware type. The page shows:

* the operation mode, with buttons to switch it (each switch asks first, since it
  restarts; **Save to flash** keeps the new mode). Carsim always gets a red danger dialog instead: it is never allowed with the
  board in the car, both "not installed in the car" and "will switch back before
  installing" have to be ticked, and the switch stays blocked while frames show another
  LIN master is active on the bus;
* **Adapter settings** below it: **Processor speed** is a 48/125 MHz dropdown (48 MHz until
  the board reports its speed) with its own **Save and restart** button, which saves only
  the speed and restarts the board (125 MHz asks first). On firmware before
  build 3 it is greyed out with a note to update. **Swap connectors** below it works the same
  way: Normal (car on J1) or Swapped (car on J2), saved on its own with a restart, and it
  always asks first. It is always shown, but greyed out on hardware B (which can't swap)
  and on firmware before build 15. **Restart board** sends `restart` after asking (the
  dialog warns when unsaved changes or carsim would be lost);
* every module as its own card with an **Active**/**Inactive** switch (green when on,
  red when off) and a reload button, and
  its settings, with controls built from the
  firmware's own `help` and `<module>` output, so a new module shows up without changing
  the app. An inactive module is greyed out and its settings are locked. The list stays
  visible, greyed out, as last seen while no board is connected. **All defaults** (asks
  to confirm) sits next to the title. Below the cards, the footer turns orange while there
  are unsaved changes, with **Reset** (undo them) and **Save to flash**;
* the **buttons** module as a list of the wheel's buttons, each with a select box for the
  button the car gets instead. Empty means no remap; a remapped row is highlighted. A pick
  applies at once, like every module setting;
* the backlight byte received from the car (or simulated in carsim) and what the wheel receives;
* the last button pressed, named from `2026-03-19-waldo22-capture2.txt`. A remapped press shows both, as
  `View → OK`: the button on the wheel, then what the car got;
* frame rates, checksum errors (including the E2E CRC of `0x0F` and `0x11`, see
  "Frame reference" in §1) and missing responses per frame ID;
* the log, with a filter, pause and **Export log**, which saves every line with date
  and time as a `.txt` file.

**Firmware update** flashes a new `.uf2` without opening the wheel. The page restarts the
board into its USB bootloader by reopening the port at 1200 baud (the Pico SDK's
built-in trigger), then saves the file onto the `RPI-RP2` drive that appears. If the
browser refuses to save onto that drive, drag the `.uf2` onto it in File Explorer
instead. The page checks the file first: RP2040 image, contains `lin_light_bridge`,
leaves the settings sector alone. It also shows the file's build number and whether it is
newer than, the same as or older than the board's (shown in the header badge), and after
the update it warns if the board comes back with a different build. The saved mode and
module settings survive the update; unsaved changes don't.

After a mode or speed change or an update, the page waits for the board and reconnects. If the
browser doesn't reconnect by itself, click **Reconnect**. **Demo** runs a simulated
board, so the page can be tried without hardware; firmware updates need a real board. The
demo presses random buttons, and ones with a remap more often, so a new remap shows within
seconds.
Close other serial terminals first:
only one program can have the port open.

### Carsim (bench)

In `mode carsim` the board is the LIN master itself. It is a temporary mode: it is never
written to flash, so after a power-off the board starts in its saved mode again and
carsim has to be picked again. The bypass stays closed and the
bridge never starts. Every 20 ms it sends one frame on J2: in turn the frames the
modules send as the car (the backlight module: `0x0D`), then header-only polls for the
buttons' press frames `0x0E` and `0x0F` (PIDs `0x8E`, `0xCF`). With the backlight module's
defaults, byte 0 breathes: from 0 up to 100 and back down in 4 s, each new value logged as
`backlight: car brightness 50`. `backlight carmode fixed` holds it at `backlight carfixed`
(0-100) instead. All frames,
button responses included, show up in the normal `C …` log. A `sleep: bus idle` line
means its own frames never reached the bus, usually because there is no 12 V on KL30.

* One board, buttons on J2: `backlight carframe mqb` (the default). The board sends what
  the adapter would send to the buttons.
* Two boards: `backlight carframe id` makes this board play the car for a second board in
  `mode normal`, which then does the rewrite.
* `backlight off` leaves `0x0D` out of the schedule.
* To find what the unknown bits of `0x0D` do (a single LED like Distance, say): buttons on
  J2, `backlight carwalk bits`, and watch the buttons while the log names each bit. For a
  value rather than a bit (a 2-bit field, an exact `7F`), `backlight carwalk byte1` (or
  `byte2`, `byte3`) loops that byte through all 256 values. When something changes, the
  logged value is a few lines back (reaction time); `carwalk off` and `backlight carflags`
  around that value pins it down.
* With a button remap set, the board takes the buttons' frames the way the car would get
  them: the log shows the remapped frame, with `<- W` and what the wheel sent after it. So
  a remap can be tried with one board; the answering described in §2.5 only runs in
  `mode normal`.

Guard against another master on the bus: after start-up the board listens for 1 s
and only sends if the bus stays quiet. Once running, any break it didn't send itself
stops it for good (until the next restart) and it prints
`carsim: stopped, another master is on the bus`. The board then just listens, with the
bypass closed. If the car's bus happens to be asleep when the board powers up, its
first frames can still wake the bus before the guard trips.

Wiring, all GH pigtails:

* 12 V from the bench supply on J1-2 (KL30a) and J1-4 (GND). Leave J1-3 unconnected:
  the closed bypass puts it on the bus.
* One board: buttons on J2.
* Two boards: the second board's buttons on its J2, and this cable from the carsim
  board's J2 to its J1. KL30a and GND reach it through the cable.

| Carsim board J2 | Tested board J1 |
|---|---|
| 2 GND | 4 GND |
| 3 LIN | 3 LIN |
| 4 KL30a | 2 KL30a |

---

## 5. Bring-up plan

All bench steps: 12 V supply, USB through the isolator (see §3), wiring as in §4
"Carsim (bench)".

1. **Bench, buttons** (one board, `mode carsim`, backlight module defaults): `status` should
   show the board's own hardware type (`hardware: A` on rev A, `hardware: B` on rev B). The buttons
   should fade up and down every 4 s as byte 0 changes (`carmode breathing`), and hold a
   level with `backlight carmode fixed` and `backlight carfixed 40`. Press every button and check
   that the `C 8E` / `C CF` lines change (`2026-03-19-waldo22-capture2.txt` lists the codes). This tests
   the wheel side, U3's master pull-up and the MQB payload. Then set a remap
   (`buttons view ok`) and press View: the line reads `C 8E … 07 …   <- W … 23 …`, and
   the console app shows `View → OK`.
2. **Bench, bridge** (two boards, or a USB-LIN tester as the car): the car board runs
   `mode carsim` with `backlight carframe id`. The tested board runs `mode passive` first:
   its log should decode `0x0D`/`0x8E`/`0xCF`. Then `mode normal`: its log shows
   `C 0D 64 7F 64 3F … -> W 64 F9 FF 3F …`, the buttons fade up and down, and
   presses from the `0x8E` polls reach the car board's log unchanged. Scope both
   halves: header delay of a few µs (two transceiver delays), and on the wheel side a
   full-length PID stop bit before the injected response starts. Then the same with a
   remap on the tested board (first between two wheel keys, then one that involves a
   cruise key): the car board's log shows the remapped button with a good checksum and
   CRC, every `0x8E`/`0xCF` poll still gets its answer (the console app's missing-response
   count stays where it was after the first poll), and on the scope the car side shows
   the adapter's answer about 1.5 bit times after the PID while the wheel's own response
   only appears on the wheel side.
3. **Car, passive** (`mode passive`, USB through an isolator, see §3): install, log a full drive
   cycle. Move the brightness setting in the car from minimum to maximum, then switch
   the headlights on and off, and note byte 0 of each `C 0D` line. If it follows the
   setting, the buttons will too. That also gives the `0x0D` period. Confirm the
   bus sleeps (`0x3C`) and measure adapter sleep current (< 50 µA target). Also log a
   cold wake-up and look for `0x3C` frames addressed to J453 (NAD `0x0A`), see §6.
4. **Car, bridge** (`mode normal`): verify every button, heated wheel, Travel Assist
   + hands-on detection, no new DTCs (scan with VCDS/OBDeleven before and after), and
   the backlight going dark after lock. Leave the button remaps empty for this step, then
   add them one at a time, a remap between two wheel keys first, and repeat the checks.
5. Tune `backlight min` (live, then `save`) if the buttons are too dim at night.

## 6. Open questions / risks

* **Baud rate** is 19200 in both MQB adapter projects, but nobody has measured it on
  an ID yet. The bridge itself doesn't depend on it; only the decoder/injector do.
  Check the sync field width in passive mode.
* **Brightness edge cases.** If the ID sends byte 0 = `0x00` while the touch wheel
  would still be lit (waldo22 saw `00 7E 00 3F`), the MQB buttons go dark: raise
  `backlight min`. Values above `0x64` (bench: `0x7E`) are clamped to full. If step 3
  shows byte 0 never moves with the setting, the brightness comes over CAN and the
  adapter would need a CAN listener to follow it (rev D has the hardware for one).
* The ID's byte 2 bit 7 (`0x64` vs `0xE4`) is most likely "wheel heating on" (see
  `2026-03-19-waldo22-capture2.txt` above). The firmware always sends `0xFF`, so the bit is always set.
  Check on the bench whether it changes anything on the MQB buttons (a heat
  indicator, say). If it does, pass the car's bit through.
* Bytes 1–3 of the MQB frame (`F9 FF 3F`) seem to be ignored: on the bench,
  `backlight carwalk on` flipped each of the 24 bits and no LED changed (Distance stayed
  lit). That rules out single-bit flags, not values: build 13's `carwalk byte1`–`byte3`
  sweeps each byte through all 256 values.
* Vol-4er (p10) suspects the car might configure the buttons over LIN diagnostics to
  keep the lights off. `2026-03-19-waldo22-capture2.txt` has no traffic to J453 at all, but it doesn't
  include a wake-up, so check that in bring-up step 3.
* If the car's next break arrives while the injected `0x0D` response is still going
  out, the wheel sees a slightly shortened break. It is still valid (slaves accept
  ≥ 11 bits) as long as the schedule gap after `0x0D` is ≥ ~2 bit times. Verify on
  the scope in step 2.
* **Button remap** (§2.5) has only run in tests on a PC so far: the module's logic for
  every pair of buttons, and the console app against the demo board. Not yet seen on a
  board: the wheel-side receiver, the adapter's answer to the car and its timing. While a
  remap involves a frame, the car talks to the adapter for that frame, 30 ms behind the
  buttons, and the first header after start-up or wake-up gets no answer once. A remap
  that involves a cruise key or Travel Assist puts the adapter in the path of the cruise
  frame `0x0F` (counter and CRC stay the wheel's own, only the key changes). A remap
  between two wheel keys leaves that frame alone, so try those first.
* Airbag work: disconnect the 12 V battery, wait, and follow the removal steps from
  the thread. The adapter must not sit in front of or be able to foul the airbag or
  clock spring. Unlatching the airbag can sound the horn until both sides are free;
  olm3ca pulled the horn relay while working (p12).
