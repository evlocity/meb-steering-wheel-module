# How the board works (beginner's guide)

A plain-language tour of the adapter board and every part on it. The full technical
version is in the [README](../README.md) §2–§3; the reasons behind each choice are in
[design-log.md](design-log.md).

This guide describes rev A and rev B, the boards with the RP2040. Rev C (`hardware-v3/`) works
the same way with a few other parts: an ESP32-S3-Zero module as the brain, a step-down
converter (U4 with L1) instead of the 5 V regulator, and smaller packages on both sides of a
board a little larger than the module, with the two connectors past its far end. It also has a temperature
sensor (TH1) under the middle of the module. Its parts are listed in the README, §3. Rev D (`hardware-v4/`) is rev C with a second
bus added: the car's two CAN wires go through the board as well, with a controller and a
transceiver on each side and two more bypass relays (README §3).

## The problem

The steering-wheel buttons talk to the car over **one wire, called LIN**. Several times a
second the car sends the buttons a "lights" message (frame `0x0D`). The MQB buttons
fitted to this ID.3 expect that message in a slightly different format, so they ignore
it and their backlight stays dark.

This board sits in the middle of that wire. It passes every message through untouched,
**except the lights message**, which it rewrites into the format the MQB buttons
understand:

| | Byte 0 | Byte 1 | Byte 2 | Byte 3 |
|---|---|---|---|---|
| The ID.3 sends | brightness (e.g. `64` = 100 %) | `7F` | copy of brightness | `3F` |
| The MQB buttons want | brightness | `F9` | `FF` | `3F` |

The board copies the car's brightness into byte 0, so the buttons still dim along with the car.

## A few words first

| Word | Meaning |
|---|---|
| **LIN** | A slow (19,200 bits per second) one-wire bus. The wire rests at about 12 V, which counts as a `1` and is called *recessive*. Any device can pull it down to 0 V, a `0`, called *dominant*. Nothing can push it up: a resistor pulls it back to 12 V when everyone lets go. |
| **Master / slave** | On LIN one device, the **master** (the car's gateway), decides who talks when. **Slaves** (the buttons) only answer when asked. |
| **Frame** | One LIN message: a header from the master (a long `0` called the *break*, a sync byte, the frame ID), then 2–8 data bytes and a checksum. |
| **KL30** | The car's permanent 12 V, straight from the battery and live even when the car is off. |
| **GND** | Ground, 0 V. |
| **Transceiver** | A chip that translates between the 12 V LIN wire and the 3.3 V logic pins of a microcontroller. |
| **Regulator (LDO)** | Turns the 12 V into a steady lower voltage, 5 V here. |
| **Decoupling capacitor** | A small capacitor right next to a chip. It supplies quick bursts of current and soaks up noise. |

## Why the wire has to be cut

Because a device on LIN can only pull the wire *down*, you can't fix a message by
clipping a box onto the wire. Changing `7F` into `F9` means turning some `0` bits into
`1` bits, and nobody can force a `1`. So the LIN wire is cut, and the board sits
between the two halves:

- **Car half (J1):** the board behaves like a button set (a slave).
- **Wheel half (J2):** the board behaves like the car (the master).

KL30, GND and the SIG wire (the ACC button, a separate 12 V wire) are not cut. They run
straight across the board from J1 to J2.

## Block diagram

```
 CAR (J1)                                  WHEEL (J2)
 KL30, GND, SIG ════ straight through ════ KL30, GND, SIG

 LIN_CAR ──┬────── K1 bypass switch ──────┬── LIN_WHL
           │   (closed when unpowered)    │
         [U2]                           [U3]
     car transceiver              wheel transceiver
           │ RXD/TXD           RXD/TXD │       │ INH
           └──────► [ U1 RP2040 ] ◄────┘       └─► R1 + D4
           │ INH          ▲ 5 V              (wheel pull-up)
           └──► [U4] 12 V → 5 V

 KL30 ─► D1 ─► VBAT (12 V for U2, U3, U4), guarded by TVS1, C1, C2, C3
```

## What happens, step by step

1. **Car asleep.** The bus is quiet. Both transceivers sleep, the regulator is off and
   the microcontroller has no power. The board draws about 10–20 µA. K1 is *closed*, so
   the two LIN halves are joined as if the wire were never cut.
2. **Car wakes up.** The car sends a wake-up pulse on LIN. U2 notices it and sets its
   **INH** pin to about 12 V. INH drives the regulator's **EN** (enable) pin, so U4
   switches on, makes 5 V, and the RP2040 boots.
3. **Taking over.** The firmware wakes both transceivers (SLP pins high) and waits until
   the bus is quiet. Then it turns on K1's LED, which *opens* K1 and splits the bus.
   From now on the RP2040 connects the two halves.
4. **Normal running.**
   - One processor core copies every bit from one side to the other within a fraction
     of a microsecond. A LIN bit lasts 52 µs, so nobody notices the board is there.
   - The other core reads each frame's ID. When it sees `0x0D`, it stops copying car →
     wheel for that frame and sends its own lights data plus checksum to the wheel.
5. **Car goes to sleep.** The car sends a "go to sleep" command, or the bus is silent
   for 4 s. The firmware closes K1 (LED off) and puts both transceivers to sleep. U2's
   INH lets go, R4 pulls EN low, the regulator switches off, and the board is off until
   the next wake-up.

**Fail-safe:** whenever the board isn't running properly (no power, booting, crashed and
reset by the watchdog, or in the *passive* mode), K1 is closed. The buttons are then
wired straight to the car and work exactly as before, just without backlight.

## Every component

### Connectors

| Ref | Part | What it does |
|---|---|---|
| **J1** | JST GH, 4 pins | The **car** side: SIG, KL30, LIN (car), GND. A small latching plug that clicks in. |
| **J2** | JST GH, 5 pins | The **wheel** side: (pin 1 not used), GND, LIN (wheel), KL30, SIG. The extra position means the two plugs can't be swapped by mistake. |

### Power in and protection

| Ref | Part | What it does |
|---|---|---|
| **D1** | SS14 Schottky diode | Lets current flow only one way, from KL30 into the board. If 12 V and GND were ever swapped, it blocks and nothing gets damaged. Schottky means it only loses about 0.4 V. Its output is called **VBAT**. |
| **TVS1** | SMAJ26A TVS diode | A surge guard. Below about 26 V it does nothing. Car wiring sees short spikes of tens of volts, and when one comes along the TVS conducts and absorbs it, so the chips (rated 40 V) survive. |
| **C1** | 10 µF, 50 V capacitor | The board's small "water tank" on VBAT. It smooths dips and ripples on the 12 V. |
| **C2** | 100 nF capacitor | Decoupling for U2 and the regulator U4, right next to them. |
| **C3** | 100 nF capacitor | Decoupling for U3. |

### The 5 V supply

| Ref | Part | What it does |
|---|---|---|
| **U4** | TPS7B8150-Q1 regulator | Turns VBAT (12 V) into 5 V for the RP2040 module. Made for cars: it survives 40 V and uses only 3 µA itself. It only runs while its **EN** pin is high. |
| **R4** | 100 kΩ resistor | Holds EN low (off) while U2's INH is floating, so the regulator is reliably off when the bus sleeps. |
| **C6** | 2.2 µF capacitor | The regulator's output capacitor. U4 needs it to stay stable, and it gives the RP2040 a clean 5 V. |

### The two LIN transceivers

| Ref | Part | What it does |
|---|---|---|
| **U2** | TJA1021 (car side) | Connects the RP2040 to the car's half of the LIN wire. It reports the wire's level on **RXD** and pulls the wire low when the RP2040 sets **TXD** low. Its **SLP** pin puts it to sleep, and its **INH** pin switches the regulator on when the bus wakes up. On this side the board is a slave, and the chip's own built-in pull-up is enough. |
| **U3** | TJA1021 (wheel side) | The same chip for the wheel's half. On this side the board is the master, so it also powers the master pull-up below. |
| **C4** | 220 pF capacitor | Sits on LIN_CAR. The standard LIN capacitor for a slave: it softens sharp edges and filters radio interference. |
| **C5** | 1 nF capacitor | Sits on LIN_WHL. The standard, larger capacitor for a master. |
| **R1** | 1 kΩ resistor | The **master pull-up**: the resistor that pulls the wheel-side wire back up to 12 V after every `0`. On the car side, the car's gateway already has one. |
| **D4** | 1N4148W diode | In series with R1. Stops current flowing backwards from the LIN wire into the board, for example when the board is unpowered. R1 and D4 are fed from U3's INH, so the pull-up disappears when the board sleeps. |

Both transceivers' WAKE pins are tied to VBAT. That feature (waking up from a local
switch) isn't used.

### The fail-safe bypass

| Ref | Part | What it does |
|---|---|---|
| **K1** | CPC1117N OptoMOS (solid-state relay) | A switch between LIN_CAR and LIN_WHL, with no moving parts. Inside, an LED shines on a light-sensitive switch. It is **normally closed**: with the LED off (board unpowered or not running), the two LIN halves are connected. When the firmware lights the LED, the switch opens and the board takes over. Rated 60 V. |
| **R5** | 330 Ω resistor | Limits the current from the RP2040's bypass pin into K1's LED to about 6 mA. |

### The brain

| Ref | Part | What it does |
|---|---|---|
| **U1** | Waveshare RP2040-Zero module | A small plug-in board with the RP2040 microcontroller (two processor cores), its own 3.3 V regulator, flash memory and a USB-C port. It is soldered onto the board on two 9-pin headers, gets 5 V from U4, and runs the firmware. USB-C is for logging and firmware updates. Only plug USB in directly with KL30 disconnected, or use the USB isolator. |

RP2040 pins used. The smaller rev B board (`hardware-v2/`) uses other pins than rev A, because
its lines run under the module. The firmware checks GP14 at start-up to see which board it is
on:

| Rev A | Rev B | Connected to |
|---|---|---|
| GP1 / GP2 / GP3 | GP1 / GP0 / GP29 | U2 RXD / SLP / TXD (car side) |
| GP4 | GP28 | K1's LED through R5 (bypass) |
| GP5 / GP6 / GP7 | GP27 / GP26 / GP15 | U3 RXD / SLP / TXD (wheel side) |
| GP8 | GP8 | Nothing. The firmware uses it internally to build the replacement lights message. |
| GP14 | GP14 | Rev A: nothing. Rev B: GND, which tells the firmware it is a rev B board. |

The RXD lines need a pull-up resistor. The RP2040 has those built in, and the firmware
switches them on, so there are none on the board.

## Firmware modes, in one line each

- **normal:** bridge plus lights rewrite, as described above. If you set up a button remap
  (the car gets another button than the one you press), the board also answers the car's
  two "which button is pressed?" questions itself: it passes on what the buttons answered
  the time before, 30 ms earlier, with the button swapped.
- **passive:** K1 stays closed; the board only listens and logs over USB (first test in the car).
- **carsim:** the board plays the car on the wheel side, so you can test the buttons on the
  bench with just a 12 V supply.

Details: [README §4](../README.md#4-firmware).
