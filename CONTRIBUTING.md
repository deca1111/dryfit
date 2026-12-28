# Contributing to dryfit

Thanks for helping. The most useful contribution is a **new part** for the
library: every part added makes dryfit useful for one more build. Bug reports
and small fixes are welcome too; for anything bigger, open an issue first so
we can agree on the approach.

The repo is in English (UI, code, comments, docs, commit messages). There is
no build step and no dependency to install: Python 3 and a recent browser.

```
python dryfit.py
```

## Add a part

(In a hurry? **New part** in the library makes a stand-in in your project: a block
of the right size with its pins. This page is for the real model, which everybody
gets.)

A part is a folder `parts/<category>/<part-name>/`:

| File | What it holds |
|---|---|
| `part.json` | name, category, tags, description, options, pins, license, references |
| `model.js` | `export function build(params, lib)` → `{ group, anchors }`: the 3D model, in mm |
| `thumb.png` | the thumbnail, drawn by the app (do not draw it yourself) |
| `behavior.js` | optional: what the part does in the simulation (see the top of `js/sim.js`) |

1. **Measure the real part.** Photos with a ruler next to it, the datasheet,
   the shop's drawing. Never model from memory: a part that is 2 mm off makes
   every fit check wrong. Note in the header of `model.js` what you measured
   it from.
2. **Copy the template**: `parts/_template/` to `parts/<category>/<part-name>/`
   (lower case, dashes). Reuse a category when one fits: `boards`,
   `displays`, `sensors`, `power`, `switches`, `prototyping`, `components`,
   `reference`.
3. **Fill `part.json`.** `id` is the folder path (`sensors/my-sensor`). The
   keys of `pins` are the names printed on the board, with a `role` (`power`,
   `ground`, `gpio`, `i2c-sda`, `i2c-scl`, `spi-sck`, `spi-mosi`, `spi-cs`,
   `switch`, `battery-`, `return` for the minus of a buzzer or a lamp, which a
   transistor may pull down, …). Model the part **as sold**: what comes loose in
   the bag (a header, a cell) is an option or another part, not drawn on by
   default.
4. **Write `model.js`.** Build it from the primitives of `parts/common.js`
   (`box`, `rbox`, `cyl`, `textPlane`, the `MAT` materials, `PITCH` =
   2.54 mm). Keep several simple meshes rather than one merged shape: each
   mesh is one collision box. The origin is the centre of the footprint, on
   the surface the part stands on (y = 0 at its bottom, y up). Return one
   anchor per pin (`anchor(x, y, z, dx, dy, dz)`: where a wire attaches and
   the direction it leaves in). An option is read from `params`
   (`build({ header = 'none' } = {})`).
   A module whose pins fit the 2.54 mm grid also gets a `footprint`, so it can
   go on a perfboard (see `boards/esp32-c3-supermini`; `displays/led-5mm` for a component
   on its own legs, `"legs": true`; `sensors/aht20-bmp280` goes on
   either way up). If an option raises its PCB, `build` returns `seatMm`, the
   height of its two faces, as that sensor does. If its pins do not fit the
   grid, `offGrid` says it in one sentence. A part made to go through the wall of an enclosure says what does (`"through": "its USB
   port"`), so Check lists an opening to make, not a problem. A component that only
   exists on a board has `"mounts": "perfboard"` and an `item` instead of pins
   (see `components/resistor`).
   A part that makes a noise says which one: `"sound": "relay"` (or `button`, `push`,
   `switch`, `toggle`, `key`, `estop`, `knob`, `motor`, `buzzer`,
   `beeper`, `siren`, `buzz`), tuned if needed: `{ "kind": "buzzer", "hz": 2300, "volume": 0.6 }`.
   That is enough to use it in the simulation, without a `behavior.js`; one that has its own
   calls `sim.sound(id, 'press')` (see `js/sounds.js`; `parts/switches/motion.js` moves it in time with it). `ink.sound('relay')` plays one.
   A new kind of sound is a recording in `sounds/`, CC0, with its line in `sounds/README.md`.
5. **Register it**: add its id to `parts/index.json`. Write its texts in English;
   their French in `lang/fr.json` is welcome but optional (a missing one shows in
   English).
6. **Check it.** Open the home screen: the part shows in the library at true
   scale, and its thumbnail is drawn and saved in its folder. Click it for its
   sheet (3D view, size, pins). Then put it in a project, and in the browser
   console:

   ```js
   await ink.add('test', 'sensors/my-sensor', { p: [0, 0, 0] })
   ink.describe('test')   // size: does it match your ruler?
   ink.library('sensors/my-sensor').pins
   ink.removePart('test')
   ```

   After changing a model, open the home screen with `?redraw` at the end of its
   address: "Redraw thumbnails" draws every thumbnail again.
7. **Open a pull request** with the photos or the datasheet you measured from
   (a link is enough), and one sentence on what the part is for.

## Change the app

- `docs/ARCHITECTURE.md` explains how dryfit is built and why.
- Keep it simple: plain ES modules, Three.js from a CDN, the Python standard
  library on the server. No build step, no framework.
- Texts of the interface are written in English in the code, through `tr()`
  (`js/i18n.js`), as whole sentences, with their French in `lang/fr.json`.
  `node --test tests/i18n.test.mjs` tells what is missing. Another language is one
  more file in `lang/` and one line in `LANGS`.
- Everything the UI does is also reachable from `window.ink`, so an AI agent
  can do it too. A new call goes in `docs/agent.md`, which `--welcome` and
  `ink.help()` print (`node --test tests/help.test.mjs`).
- `node --test tests/*.test.mjs` runs the tests; GitHub runs them too, on every pull
  request and every push to `main`.
- Before a pull request that touches the scene, the parts or the cable
  router, run the regression baseline: open
  `http://localhost:8123/workspace.html?project=tests/projects/inkstation`,
  then in the console `await ink.run('tests/baseline/check.js')` must report
  no difference. Also open `tests/projects/no-board` (a project without a
  perfboard or a simulation), check that the console stays clean, and that a
  part can still be clicked, dragged and turned in the scene.
