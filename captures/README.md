# LIN captures

Raw LIN traces posted in the [vwidtalk.com thread](https://www.vwidtalk.com/threads/i-have-real-steering-wheel-buttons.18466/),
kept as downloaded, and own recordings. Files are named `<recording date>-<user>-<what>`; for
the PEAK traces the date is the trace's own start time (`$STARTTIME`), for waldo22's capture
the date of the forum post.

| File | From | Bus | Format |
|---|---|---|---|
| [`2026-03-19-waldo22-capture2.txt`](2026-03-19-waldo22-capture2.txt) | waldo22, page 10 ([post](https://www.vwidtalk.com/posts/344711/), 19 Mar 2026) | Steering wheel LIN in the car, recorded with his LIN slave sniffer. Each button pressed about 3 times in a fixed order (listed at the top of the file and in the main README). | One frame per line: PID, data, checksum, then `00 55` (the next break and sync). |
| [`2026-03-19-waldo22-capture2-post.txt`](2026-03-19-waldo22-capture2-post.txt) | waldo22, same post | The forum post that came with the capture: the press order and how to find the frames. | Plain text. |
| [`2026-02-22-johnnyforelectric-steeringwheelbuttonslintrace.ltrc.txt`](2026-02-22-johnnyforelectric-steeringwheelbuttonslintrace.ltrc.txt) | JohnnyForElectric, page 7 | Steering wheel LIN, buttons wired straight to J533 on the bench (no J1158). 3,296 frames, 30 s, ends with the `0x3C` go-to-sleep. | PEAK PLIN-View trace: frame number, timestamp in µs, direction, ID, length, data, checksum, checksum type, error code (`SR` = no slave response). |
| [`2024-06-22-johnnyforelectric-assist-button-press.csv.txt`](2024-06-22-johnnyforelectric-assist-button-press.csv.txt) | JohnnyForElectric, page 7 | Not the steering wheel: the LIN with the light switch and multimedia. Line 164 is an Assist button press (the poster's note). | PEAK PLIN-View CSV, same columns. |
| [`2026-11-24-evlocity-long-press-bench-test.log.txt`](2026-11-24-evlocity-long-press-bench-test.log.txt) | evlocity, own bench (firmware build 22) | An MQB button set on the board in `mode carsim`, polled every 60 ms. Long holds: View tap at 77.7 s, View 3 s at 83.4 s, OK 5 s at 88.9 s, Vol+ 5.7 s at 98.2 s, Cruise + 5.3 s at 106.0 s, View tap at 115.4 s. 180 s in all. This set answers `0x0E` with bytes 5–7 `FF 30 0C`. | The board's console log (`C <PID> <data> <checksum>`, `backlight: …` lines), each line prefixed with seconds since the recording started. The PC got the log in bursts, so times are ±0.2 s. |
