# LIN captures

Raw LIN traces posted in the [vwidtalk.com thread](https://www.vwidtalk.com/threads/i-have-real-steering-wheel-buttons.18466/),
kept as downloaded. waldo22's `capture2.txt` (page 10) stays in the repository root, where the
main README links to it.

| File | From | Bus | Format |
|---|---|---|---|
| [`steeringwheelbuttonslintrace.ltrc.txt`](steeringwheelbuttonslintrace.ltrc.txt) | JohnnyForElectric, page 7 | Steering wheel LIN, buttons wired straight to J533 on the bench (no J1158). 3,296 frames, 30 s, ends with the `0x3C` go-to-sleep. | PEAK PLIN-View trace: frame number, timestamp in µs, direction, ID, length, data, checksum, checksum type, error code (`SR` = no slave response). |
| [`assist-button-press.csv.txt`](assist-button-press.csv.txt) | JohnnyForElectric, page 7 | Not the steering wheel: the LIN with the light switch and multimedia. Line 164 is an Assist button press (the poster's note). | PEAK PLIN-View CSV, same columns. |
