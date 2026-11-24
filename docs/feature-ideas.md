# Feature ideas

Features to add later. Most come from comparing this project with
[waldo22/MQB_to_MEB_button_LIN_translator](https://github.com/waldo22/MQB_to_MEB_button_LIN_translator)
(commit `719bb57`, a fork of adamforbes92's MQB Steering Wheel Controller), which does the
same retrofit on an ESP32 board. File references to that project are relative to its
`PlatformIO/` folder.

## 1. Wheel temperature and heating display

They poll `0x3A` (2 bytes) about once a second and show the two bytes as raw hex on the
dashboard (`getTemperatureState()` in `src/LIN.cpp`, `incomingTempData` in `src/API.cpp`).
Nothing is decoded.

What we can do better with data the console already receives (no firmware change):

* `0x3A` byte 0 = wheel temperature: `0x56`–`0x5A` in the car (`2026-03-19-waldo22-capture2.txt`, e.g.
  `BA 56 F8`), `FE` = none on the bench. Byte 1 = `F8` (bench `F6`). The scale is unknown,
  so show the raw value and its trend, not °C, until a reading against a thermometer gives
  the scale.
* `0x0D` byte 2 bit 7 is most likely "wheel heating on": it clears 5 frames after the
  third heat press in `2026-03-19-waldo22-capture2.txt`, and `0x3A` byte 0 starts falling soon after
  (README §1, "What `2026-03-19-waldo22-capture2.txt` shows").
* Show a small "Heated wheel" tile in the webapp: heating on/off and the temperature byte.
  The demo board already sends `0x3A` `56 F8` (`webapp/src/console/demo.ts`); give it a
  heating bit and a slowly changing temperature too.

## 2. Short-press and long-press remaps

One wheel button gets two actions: one for a tap, one for a hold. They read a "press
stage" from `0x0E` byte 3 and compare it with a threshold (`pressStageMatches()`,
`FLAG_PRESS_SHORT` / `FLAG_PRESS_LONG` in `src/LIN.cpp`).

Byte 3 does change on a hold, so the stage can come from the buttons themselves: `01` on
press, `04` after about 1 s, `05` after 2 s, `06` after 3 s (an MQB set on the bench,
[README §1 "Long presses"](../README.md)). Cruise keys (`0x0F`) have no stages, so a hold
action on those would have to be timed in the buttons module.

The hard part is the tap: the car must not get the tap code until the button is released
before the hold time, so a remapped tap reaches the car late and as a short synthetic press.

## 3. Latch (toggle) buttons

One press turns a code on, the next press turns it off; while on, the car gets the code in
every frame (`FLAG_LATCH`, `sendLatchedButtonOutputs()` in `src/LIN.cpp`). Niche. Check
first whether holding a code for a long time makes the car log a stuck-key fault.

## 4. Settings export and import

They save the whole configuration, button map included, as a JSON file and restore it from
one. We only have Save to flash. The console app could write the `<module>` settings it
already reads to a file and replay them as console commands.

## Not taken over

* Learn mode (press a button to capture its code): we use a named list from the captures;
  only useful for an unknown wheel.
* Configurable LIN IDs and PQ/MQB protocol switches: for other cars.
* Wi-Fi phone UI and OTA updates: the RP2040 has no radio, the console app uses Web Serial.
* Scroll wheels, paddles (`0x0E` byte 6), horn (byte 7): the 3G0 set doesn't report them.
* CAN output, OpenHaldex, Charisma, resistive radio output, high-side MOSFET: left over
  from the original project, the hardware is not on their board either.

## Their design, for reference

Their board splits the LIN wire into two buses: it is the master on the wheel side (sends
`0x0D`, polls `0x0E`/`0x0F`/`0x3A` every 100 ms) and answers the car's `0x0E` header itself
on the car side. From reading the code (not tested), that loses things our pass-through
bridge keeps:

* the car's `0x0F` header is never answered, so the cruise keys and the Travel Assist bit
  don't reach the car, and the `0x0F` E2E CRC isn't handled;
* `getAccButtonState()` reads the `0x0F` key from byte 1, which is the counter (`0x40`+n),
  and merges it into the `0x0E` answer while no `0x0E` key is pressed;
* `0x11` (J1158 hands-on detection) and the `0x3C`/`0x3D` diagnostics aren't relayed;
* no sleep: the wheel keeps getting `0x0D` with the last brightness after the car goes quiet.

Their default remaps are useful data points for ours (`src/globals.cpp`): Previous
`0x16 → 0x04`, Next `0x15 → 0x05`, cruise mode `0x0C → 0x74` (Travel Assist). Their `0x0D`
activation default is `FF 00 00` in bytes 1–3; ours is the bench-confirmed `F9 FF 3F`.
