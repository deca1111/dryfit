# Sounds

The recordings the parts play in the simulation (`js/sounds.js` names them, `js/sound-box.js`
plays them). WAV, mono, 44.1 kHz, 16 bits: a few cuts of real switches and buzzers.

All of them are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain).
The licence was read on the page of each one on 2026-12-28. The Freesound ones were cut from
the preview the site plays (Ogg, high quality).

| File | Cut from | At | Author |
| --- | --- | --- | --- |
| `button-press` | [button click](https://freesound.org/s/622060/), a key of a mechanical keyboard, down then up | 0.19 s, 0.45 s | rydra_wong |
| `push-press` | [Chunky Plastic Button being Pressed](https://freesound.org/s/456505/), down then up | 0.18 s, 0.78 s | Jeff.Sergeant |
| `switch-on`, `switch-off` | [Switch on a power strip](https://bigsoundbank.com/s0027.html) | 2.30 s, 5.16 s | Joseph Sardin, BigSoundBank |
| `toggle-on`, `toggle-off` | [Heavy metal light switch, flipping](https://freesound.org/s/188194/) | 2.99 s, 4.24 s | SpliceSound |
| `key-on` | [Switch Klunk 1](https://freesound.org/s/556633/), a rotary selector | 0.15 s | cookies+policy |
| `key-off` | [Switch Klunk 2](https://freesound.org/s/556634/), a rotary selector | 0.14 s | cookies+policy |
| `estop-on` | [Switch.Big.Power](https://freesound.org/s/139970/), a 50 A breaker | 1.38 s | jessepash |
| `estop-off` | [switch big breaker metal click on, off](https://freesound.org/s/451933/) | 1.62 s | kyles |
| `knob-step` | [switch](https://freesound.org/s/693942/), the rotary switch of a multimeter | 0.21 s | samchitto |
| `buzzer` (loops) | [Smoke Detector Alarm](https://freesound.org/s/882929/), a piezo at 3136 Hz | 0.10 to 0.40 s | Qvantor |
| `buzz` (loops) | [KS-20419L1 telephone buzzer](https://freesound.org/s/763483/), a coil and its blade on 60 Hz | 2.62 to 2.94 s | tt_runscript |
| `motor` (loops) | [motor-noises-small-variable-speed](https://freesound.org/s/680074/), a small DC motor | 7.50 to 9.08 s | DamonHD |

What was done to them: cut, what is under 45 Hz removed, faded at both ends, brought to a level
that suits the part, the time between down and up shortened to 170 ms, silence put before the
stroke so that it falls when the control lands (`at` in `js/sounds.js`). The loops have their end
blended into their start, and an even level.

The relay has no file: it is computed.

To add one: a recording whose licence lets anyone pass it on (CC0 is the simplest), short,
cut the same way, with its line in this table.
