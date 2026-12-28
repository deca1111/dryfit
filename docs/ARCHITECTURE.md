# dryfit architecture

This document describes where dryfit is going: a standalone app with its own
parts library, used by many hardware projects that live elsewhere on disk. It
was the reference for the migration away from the inkstation prototype; the
[migration plan](#migration-plan) at the end is done (2026-12-21), the code
matches it except where noted (`app/` was kept at the root).

## Principles

- **Ship first.** Keep what works, pick the simple option, leave the hard
  features for later as issues. A good tool that exists beats a perfect one
  that does not.
- **One app, one library, many projects.** Like any desktop software (a CAD
  tool, an IDE): the app and its parts library live in one place, the dryfit
  clone. A project is a folder the user puts anywhere, usually inside the repo
  of the hardware it describes. A project only *references* library parts; it
  never ships its own copy of a part.
- **No build step.** Plain ES modules, Three.js from a CDN, a Python server
  that uses the standard library only.
- **English everywhere** in the repo: UI, code, comments, docs, file names,
  commit messages. The interface is translated from there: the English sentence
  is the key (`js/i18n.js`), `lang/fr.json` holds the French. No sentences built by
  concatenation.
- **Agent friendly.** Everything the UI does is also reachable from
  `window.ink`, so an AI agent can drive the scene while a human watches.

## The user journey

Someone finds dryfit on GitHub. They know git and a terminal; the README must
be enough.

```
git clone https://github.com/deca1111/dryfit
cd dryfit
python dryfit.py            # opens the browser on http://localhost:8123
python dryfit.py path/to/my-project    # same, straight into a project
```

The browser opens on the **home screen**:

```
┌ HOME ────────────────────────────────────────────────┐
│  dryfit                                              │
│  [+ New project]   [Open…]   [Library]               │
│                                                      │
│  Recent                      Examples                │
│  ▸ inkstation   D:/…         ▸ demo weather station  │
│  ▸ rocket-v2    D:/…                                 │
└──────────────────────────────────────────────────────┘
```

- **New project**: name + location, creates the project folder skeleton, then
  opens the workspace on an empty scene.
- **Open…**: native folder picker (Python `tkinter`, standard library).
- **Recent**: projects opened before.
- **Examples**: small projects shipped with dryfit, to see what it does.
- **Library**: browse every part with its thumbnail, open a part sheet (3D
  view, size, pinout, references) without opening a project.

Inside a project, the **workspace**:

```
 ┌ dryfit  inkstation ⌄ / compact cube ⌄ [Save] ↺ ┐ ┌ Blueprint › Bench › Build ● ┐ ┌ Check ③ [▶ Run] ┐ ┌ ✦ Claude ● ? ┐
 ┌ Scene  28   [+ Add] A ┐ ┌ Parts library ┐                     ┌ Inspector ─────────┐
 │  Perfboard            │ │ (drawer, open │                     │ the selection: its │
 │    ESP32-C3 …         │ │  with A)      │     3D scene        │ options, its       │
 │  Switch …             │ │ parts at      │    (the desk)       │ simulation, About ›│
 │  Volumes  21        › │ │ 1 cm = 20 px  │                     └────────────────────┘
 ├ Cables  9           › ┤ ├ Volumes ──────┤
 └───────────────────────┘ └───────────────┘ ↶ ↷ View ⌄ Show ⌄ Section Measure ┌ Log ─── ⌄ ┐
```

The interface floats over the desk in a few glass panels, with gaps around
them so the desk shows. Buttons are keycaps (they sink when pressed); a
toggle that is on stays down with its LED lit.

- **Top**: the project menu (home, new, open, save a copy, recent), the
  variants menu (the project's variants, browser backups, .json files) and
  Save (red when there is something to save) with, once the scene is edited,
  a button that goes back to the saved version; in the middle the three places
  of a build (Blueprint, Bench, Perfboard: a small picture of each, in colour for
  the one you are in), then what tries the build: **Check**, with the number of
  things to look at on it (or a green light), and **Run**; on the right the live
  sync and help (also the `?` key). The clock, pause and speed of the simulation
  come on the right only while it runs, so Stop is where Run was.
- **Opening a project** shows the scene of the last visit, under the name of
  the variant it comes from (an amber dot: changes that are not saved). The
  first time, or when the scene has no known name, it is the project's
  `defaultVariant` (a file of `variants/`, without `.json`), else its first
  variant; an unnamed scene is kept in the browser backups first.
- **Building** (the default, the bench is off): a click selects, with the
  3D handle; the perfboard blocks, volumes. The left panel is one list of what
  can be picked, moved and grouped: the parts (board items under the board),
  the groups, the volumes (a dashed swatch and their size; under one line that
  folds). The cables cannot be: they follow the connections, so they are one
  folded line below (what to buy, what fails). **Add** (or `A`) opens the parts
  library, a drawer of cutting mat at the scale of the thumbnails: drag a part
  onto the mat. The volumes and the enclosure scripts are at its bottom. The blueprint (`W`) lies on the desk behind the mat: the connections
  are drawn, made and removed there. The perfboard has a bench of its own (`B`)
  (`docs/CONSTRUCTION.md`).
- **Running** (Run, only when the project has a simulation): the bench is
  powered, a green glow runs around the screen (amber when paused) and the
  room dims a little; the clock and the firmware run, a click on a switch or
  a button uses it, the left panel shows the live readouts of the parts.
  Stop goes back to building.
- **Inspector** (right, only as tall as its content): the selection, else an
  overview of the build with its steps, from the parts to the build guide (`G`). For a part: its options (how the real part is made
  or mounted, saved with the variant), its simulation (the behaviour's
  controls and readouts, usable in both modes: the mug's drink, the USB
  cable), Turn / Remove, and its details folded under *About this part*. The
  selection is marked in the scene with corner brackets drawn over
  everything; a selected volume also lights its edges. Several things can be
  selected at once and made a group; a group, or the perfboard, opens alone on
  screen (`docs/CONSTRUCTION.md`).
- **The desk**: the mat (40 × 30 cm, up to 120 × 90: click it and pull its
  sides; `mat` in `dryfit.json`) lies on a wider desk; parts can be dragged off it,
  except past its back edge, where the clock, the dimmer and the blueprint are. A bedside alarm clock behind the mat shows the simulated
  time (the real time without a simulation). It and the reference objects
  are *Objects on the desk* in the Show menu.
- **Log**: its own island at the bottom right, folded to its last line.
- **Toolbar** (over the scene), only how you look at it: undo / redo, **View**
  (where you look from; `V`: 3D), **Show** (names, cables, objects, X-ray of the
  perfboard), Section, Measure.
- **What a button looks like**: red is the one main action; an LED is on or off;
  one of several (tools, themes, handles) is the light one; a bin removes, a
  cross closes. Esc closes one thing at a time, the last one opened first.

## Concepts

| Concept | What it is | Where it lives |
|---|---|---|
| **Part** | a real module at real size: model, pins, anchors, optional behaviour | `dryfit/parts/` |
| **Project** | *what* is on the bench: the parts used (bill of materials) and their logical connections (netlist) | `<project>/dryfit.json` |
| **Variant** | a whole save: its own parts and connections, and *how* they are arranged: part positions, perfboard layout, physical realisation of each connection (Dupont, soldered wire, ribbon), enclosure, saved views | `<project>/variants/*.json` |
| **Enclosure script** | a parametric script that builds design volumes with `ink.shape()` | `<project>/enclosures/*.js` |
| **Part behaviour** | the physics of a module, true in every project (a cell discharges, a charger charges, an e-paper shows what it is sent, a sensor reads its surroundings) | `dryfit/parts/<part>/behavior.js` |
| **Firmware stub** | what *this* build does (wake every 10 min, measure, refresh the screen), until real firmware emulation replaces it | `<project>/firmware/` |

A variant carries its circuit (the parts, what is on the perfboard, the
connections), so that trying another board or adding a sensor in one leaves the
others as they were. Loading it puts its circuit in `dryfit.json`, which is the
circuit on the bench. The price: a connection corrected in one variant is not
corrected in the others. Variants saved before this have no circuit (all the
inkstation layouts: v1, desk, bevelled cube, compact cube); they are arranged with
the parts of the project, and get theirs the next time they are saved.

## Repository layout

```
dryfit/
├─ dryfit.py               server + launcher (was serve.py)
├─ app/                    index.html, style.css, js/ (engine, ink API, router, live sync, storage)
├─ parts/                  the library
│  ├─ index.json           the list of part ids
│  ├─ library.js           loads every part: lib.build(id, params), lib.meta(id)
│  ├─ common.js            shared materials and helpers (MAT, box, cyl, textPlane, PITCH…)
│  ├─ _template/           starting point for a new part
│  ├─ boards/esp32-c3-supermini/
│  ├─ sensors/aht20-bmp280/
│  ├─ displays/weact-epaper-2in9/
│  ├─ power/tp4056-usb-c/, power/18650-holder/, power/18650-cell/
│  ├─ switches/kcd11-rocker/, switches/pbs110-push-button/
│  ├─ prototyping/perfboard/
│  ├─ components/          pin header, solder pads, resistor, capacitor: they go on a perfboard
│  └─ reference/mug/
├─ examples/               demo projects
├─ docs/                   ARCHITECTURE.md, agent.md (guide for an AI agent coming from another repo)
├─ CONTRIBUTING.md         how to add a part
└─ user/                   recent projects, preferences, live-sync state (git-ignored)
```

## A project on disk

```
my-project/                anywhere on disk
├─ dryfit.json             marks the folder as a dryfit project
├─ variants/
│  ├─ desk.json
│  └─ compact.json
├─ enclosures/
│  └─ compact-cube.js
├─ firmware/
│  └─ stub.js              optional
└─ exports/                STL, screenshots (later)
```

`dryfit.json` (see `tests/projects/inkstation/dryfit.json`, shortened here):

```json
{
  "format": "dryfit-project",
  "version": 1,
  "name": "inkstation",
  "parts": {
    "board": {
      "part": "prototyping/perfboard", "label": "Perfboard", "home": { "p": [0, 6, 10], "r": [0, 0, 0] },
      "items": {
        "esp":    { "kind": "module", "part": "boards/esp32-c3-supermini", "label": "ESP32-C3" },
        "sensor": { "kind": "header", "pins": ["SCL", "GND", "SDA", "VDD"], "dir": "z", "silkscreen": { "text": "SENSOR" } },
        "power":  { "kind": "pads", "pins": { "VIN": [0, 0], "GND": [0, 2] }, "silkscreen": { "VIN": "BAT+", "GND": "GND" } }
      },
      "nets": [
        { "net": "i2c", "name": "I²C SDA", "pins": ["sensor.SDA", "esp.GPIO20"] },
        { "net": "gnd", "name": "Ground", "pins": ["power.GND", "esp.GND", "sensor.GND"] }
      ],
      "netColors": { "gnd": "#2b2d31", "i2c": "#2ecc71" },
      "presets": { "prototype": { "name": "…", "board": { "cols": 27, "rows": 19, "items": { "esp": { "at": [2, 4], "mount": "socket" } } } } }
    },
    "screen": { "part": "displays/weact-epaper-2in9", "label": "E-paper screen", "home": { "p": [0, 0, -72], "r": [0, 0, 0] } },
    "sensor": { "part": "sensors/aht20-bmp280", "label": "AHT20 + BMP280 sensor", "home": { "p": [95, 0, 22], "r": [0, -90, 0] } }
  },
  "wires": [
    { "from": ["board", "sensor.SDA"], "to": ["sensor", "SDA"], "kind": "dupont", "color": "#2f80ed", "label": "Dupont F-F · sensor SDA → GPIO20" },
    { "id": "usb", "from": ["tp", "USB"], "to": null, "kind": "usb", "color": "#2a2a2c" }
  ],
  "defaultVariant": "cube-compact-v3-claude"
}
```

- `parts`: one entry per part instance: the library part, its label and its
  home position (`p` in mm, `r` in degrees). The perfboard also carries what
  is mounted on it (`items`), its underside wiring (`nets`, as `<item>.<pin>`)
  and a few ready-made layouts (`presets`).
- `library` (optional): the stand-ins of the project, by part id,
  `{ "own/mpu6050": { "name", "size": [W, D, H], "pins": […], "pins2": […], "grid" } }`
  (`js/standin-plan.js`); `description`: what the build is, in a sentence.
- `wires`: the cables between parts, ends as `[part, anchor]`; `kind` is the
  default realisation (the board items' `conn` option of the variant can turn
  a Dupont cable into a soldered wire). An `id` lets the simulation find a wire.
- `sheet` (optional): where the blocks lie on the blueprint,
  `{ "blocks": { "<part or board item>": { "at": [x, y], "turn"? } } }` in mm on the A4
  page (`turn`: quarter turns of a symbol); without it the sheet lays itself out.
  `labels`: the connections drawn as names instead of lines, `{ "<name>": [pins] }`.
- A connection made pin to pin (the sheet, `ink.connect`) is written as what it
  takes to build it: a wire, a pin of a connector in `items`, a net. The
  connectors dryfit made that way carry `"auto": true, "for": "<part>"`, get
  the nearest free holes in the variants saved before them, and go with their
  last wire.
- The perfboard is the part that carries `items` (zero or one per project).
  Reference objects (library category `reference`, such as the mug) are left
  out of the measures.
- `info` (on a part or a board item): what the info panel says about it in
  this project (`title`, `sub`, `rows`, `tip`); without it, its library entry.
- Parts and wires are added with `ink.add()`, `ink.connect()` / `ink.wire()` (and
  removed with `ink.removePart()`, `ink.disconnect()` / `ink.unwire()`), or in
  the interface; dryfit.py writes the file.

A variant (`variants/<name>.json`) is one version of the build:

```json
{
  "format": "dryfit-variant", "version": 1, "name": "Compact cube v3 (Claude)", "savedAt": "2026-12-19",
  "board":  { "cols": 24, "rows": 10, "mm": [70, 30], "standoff": { "len": 4, "side": "under" },
              "items": { "esp": { "at": [0, 2], "mount": "solder" }, "sensor": { "at": [23, 3], "conn": "solder" } } },
  "parts":  { "screen": { "p": [0, 26.6, 5.5], "r": [60, 0, 0], "mount": "screws" } },
  "shapes": [ { "type": "extrude", "name": "Shell", "wall": 2.5, "profile": [[26.5, 0], "…"], "p": [0, 0, 0], "r": [0, -90, 0] } ],
  "groups": [ { "id": "lid", "name": "Lid", "members": ["screen", "button", "shape4"] } ],
  "circuit": { "parts": { "…": {} }, "wires": [ "…" ] }
}
```

`circuit` holds `parts`, `wires`, `sheet` and the stand-ins they use (`library`), as
in `dryfit.json`. Loading the variant replaces those of the project, in one step of
undo; the name, the description and the other stand-ins of the project stay.
Opening a project never does: it takes a variant whose circuit is the one of
`dryfit.json`, or none.

`groups` (only when there are some) names sets of parts, volumes and other
groups, picked, moved and opened together; each member keeps its own pose.

`board` is the perfboard layout (size in holes, optional real size, standoffs,
where each item sits, how it is turned (`rot`, quarter turns) and mounted:
`mount` socket / socket-low / solder / flush for a module, `conn` dupont /
solder / angle / jst for a header; `runs`, the wires drawn by hand underneath;
`pcb: true` when it is a made circuit board: only the holes it needs, tracks
instead of wires, and no wiring step in the build guide). `parts` holds each
part's position and its options (keys a part's model declares in its
`options`, such as the screen's `mount`). Old `inkstation-sim` configs are
migrated on load (`js/project.js`).

## A part

```
parts/sensors/aht20-bmp280/
├─ part.json       metadata
├─ model.js        geometry
├─ behavior.js     optional
├─ thumb.png       generated, never drawn by hand
└─ refs/           photos with a ruler, datasheet: the modelling reference
```

`part.json`:

```json
{
  "id": "sensors/aht20-bmp280",
  "name": "AHT20 + BMP280 module",
  "category": "sensors",
  "tags": ["temperature", "humidity", "pressure", "i2c"],
  "pins": {
    "SCL": { "role": "i2c-scl" },
    "GND": { "role": "ground" },
    "SDA": { "role": "i2c-sda" },
    "VDD": { "role": "power-in" }
  },
  "params": {},
  "license": "MIT",
  "references": ["refs/top.jpg", "https://…/datasheet.pdf"]
}
```

`model.js` exports one function, and takes its helpers from `parts/common.js`:

```js
import { MAT, PITCH, box, cyl, anchor, textPlane } from '../../common.js';
export function build(params, lib) {   // lib: the library, for parts made of other parts
  return { group, anchors };            // anchors keyed by pin name: { SDA: {p, d, housing}, … }
}
```

A module that can sit on a perfboard declares a `footprint` in its
`part.json` (pin rows on the 2.54 mm grid, size in holes, body position);
see `boards/esp32-c3-supermini`. `faces` lists the ways up it can go on
(`sensors/aht20-bmp280`: chips on top or underneath). `legs: true` is a component
soldered on its own legs, with no header under it (`displays/led-5mm`,
`components/74hc595-dip16`), `note` says how in the build guide; `ownHeader: true` a module whose model has its header
already (`components/level-shifter-4ch`). `symbol` (`led`, `diode`, `npn`, `pnp`) draws the part as its
schematic symbol on the blueprint, instead of a box; its pins then have the names of the symbol (A and K, or B, C and E). `body.seatMm` is the height of the two faces of its
PCB in the model; when an option moves the PCB (a header it stands on), `build`
returns the real `seatMm` (`sensors/aht20-bmp280`). `offGrid` says why a module
with pads off the grid cannot (the TP4056). `through` names what goes through the
wall of an enclosure (a rocker, a USB port): Check then lists an opening to make.
The perfboard itself is a parametric part:
the layout and the mounted items (module, header, passives, pads) come from
the project, and its anchors are named `<item>.<pin>`. A component that only
exists on a board has `"mounts": "perfboard"` and the `item` it becomes there
(`components/`).

- **Options** are the choices a real module leaves you, declared in
  `part.json` (`"options": {"header": {"values": [...], "default", "labels"}}`):
  the sensor's header (none, on one face or the other), the cell in a holder
  (empty or one of a few real cells), the screen's mount. The project sets a
  part's choice (`"options"` in `dryfit.json`), a variant can override it, and
  the part's sheet edits it. A model applies an option live (a function in
  the `options` it returns) or when it is built: the part is then rebuilt, so
  collisions, sizes and anchors always match what is shown. A module sold
  bare is modelled bare: what you add yourself (a header, a cell) is an
  option or another part.
- **Geometry is JavaScript only, for now.** Parts are built from primitives
  (boxes, cylinders, rounded boxes, text planes). Parametric parts (a
  perfboard of N × M holes, a header of N pins) use `params`.
- **Collisions come from the primitives**: one oriented box per mesh, tested
  with the separating axis theorem. Because each primitive is a box or close
  to one, the collision body matches what you see, with no extra data. Keep
  modelling a part as several primitives, not one merged mesh.
- **Anchors are keyed by pin name**, so the netlist and the cable router
  speak the same language as the datasheet.
- **Thumbnails** are rendered by the app (same camera, light and background
  for every part) with a "regenerate thumbnails" action, and committed.
- **Model from the real module** (photos with a ruler, datasheet), never from
  memory. The photos go in `refs/`.

Adding a part, for now: copy `parts/_template/`, fill `part.json`, write
`model.js`, check the size with `ink.describe()`, regenerate the thumbnails,
open a pull request. `CONTRIBUTING.md` will walk through it.

## Behaviours and simulation

- A part's `behavior.js` (declared by `"behavior": true` in its `part.json`)
  exports `create(ctx)`: an object driven by the simulation clock, with its
  state, the current it draws, its physics (`update`), what it warms
  (`heat`), its LEDs and animations (`frame`), and what the simulation panel
  shows (`readouts`) and lets the user act on (`controls`). The interface is
  at the top of `js/sim.js`. A part with options builds its behaviour from
  them: the holder is the cell it holds, or nothing when empty.
- The engine (`js/sim.js`) has the clock, a room (temperature, pressure,
  water vapour) and, for now, one power model: one battery, chargers on the
  battery side, every other part behind the switches. It integrates each
  part's current between events. Reading the netlist instead is a later step.
- A part's sound is data too: `"sound"` in its `part.json` or in a stand-in names a kind
  (`js/sounds.js`: button, switch, toggle, key, estop, relay, buzzer…), its pitch and its volume. The
  behaviour says when; a part with a sound and no `behavior.js` gets a small one. The
  sounds are short recordings (`sounds/`, all CC0, their sources in its `README.md`), played
  with Web Audio by `js/sound-box.js`; only the relay is computed.
- A project's `firmware/stub.js` (one file, no imports) plays the firmware:
  it drives the parts through their behaviours (wake the ESP, read the sensor,
  draw on the e-paper). It is a stand-in; the long-term goal is to run the
  real firmware (e.g. ESP32-C3 under Espressif's QEMU) against the simulated
  parts, at which point the stub goes away.
- The simulation panel is built from the stub and the behaviours; the time
  bar (simulated clock, speed) belongs to the engine. Both are hidden when the
  project has no behaviour to run. Agents use `ink.sim()`.

## Server and storage

- `dryfit.py` (Python standard library only) serves the app and the library,
  reads and writes project folders, keeps the list of recent projects in
  `user/`, opens the native folder picker (step 5), and runs the live sync
  (`user/live.json`, scenes tagged with their project).
- The browser code reaches project files only through a small **storage
  interface**, `js/storage.js` (`readProject`, `writeProject`, `listVariants`,
  `readVariant`, `writeVariant`, `readText`, `recent`, `openProject`,
  `createProject`, `saveProjectAs`). It talks to `dryfit.py`, or reads a
  project below the site read-only when served by a plain static server. A static-site backend
  (online demo with the File System Access API) or a desktop shell (Electron,
  Tauri) could be added later without touching the rest.

## For AI agents

A session working in another repo (say, a rocket) needs only:

1. the path of the dryfit clone;
2. `python <dryfit>/dryfit.py --welcome --project <project folder>`: what dryfit can
   do, how the project stands, what to do next (the `AGENTS.md` of a project leads
   there; the text is `docs/agent.md`);
3. the `window.ink` API: `ink.add(part, opts)`, `ink.move`, `ink.collisions()`,
   `ink.fits()`, `ink.cables()`, `ink.run(script, args)`…

A missing part is added to the dryfit library (and committed there), never to
the project.

## Not now

Tracked as issues, not part of the migration:

- importing existing 3D models (STEP, GLB, STL) and their collision bodies (#1);
- keep-out zones (room for a USB plug, button travel, ribbon bend radius) (#2);
- a part editor in the UI (#3);
- test scenarios (environment and events over time) (#4);
- running the real firmware (#5);
- a desktop package (Electron or Tauri) and an online demo (#6).

## Migration plan

Each step leaves the app working. Step 0 records a numerical baseline that
every later step is checked against.

0. **Baseline.** Record `ink.state()`, `ink.cables()`, `ink.collisions()` and
   `ink.fits()` for a few saved configs.
1. **Library.** One folder per part with `part.json` + `model.js`; anchors
   renamed by pin; the perfboard becomes a generic parametric part whose
   mounted items (module on headers, N-pin connector, pads, reserved area)
   come from the variant.
2. **Project format.** `dryfit.json` + variants; migration of the old
   `inkstation-sim` configs. *Done:* the scene's parts and wires are built
   from `projects/inkstation/dryfit.json`, configs are variants, part options
   (the screen's mount) replaced the board's `screenMount`. Still fixed: the
   project path, the perfboard's id (`board`) and the simulation's ids.
3. **Content-free engine.** *Done:* the perfboard's id, its items' options
   panel and its presets come from the project; a cable's realisation comes
   from the variant (the `conn` of the board item it plugs into); harnesses are
   grouped by pair of parts; the inkstation simulation runs only when the
   project asks for it; `ink.add` / `ink.removePart` / `ink.wire` /
   `ink.unwire` edit `dryfit.json`; `?project=<folder>` opens another project
   below the server root (`tests/projects/no-board` has no perfboard and no
   simulation). Modules get anchors from their footprint. Still inkstation:
   the help panel text and the info texts of `js/info.js`.
4. **Projects anywhere.** *Done:* `python dryfit.py [folder] [--port]` (was
   serve.py) opens the browser on a project anywhere on disk, or creates one
   in a new or empty folder; `?project=` takes an absolute path. The page
   reaches the project's files only through `js/storage.js` (`api/file`,
   `api/project`, `api/configs`); Projet panel: Open / New / Save as (a copy
   with its variants, enclosures and the scene on screen) / recent projects
   (`user/recent.json`). `ink.run('enclosures/x.js')` looks in the project
   first, then in the app. The server answers only requests addressed to
   localhost and takes writes only as JSON from its own pages (no DNS
   rebinding, no cross-site writes). Served by a plain static server, the app
   opens a project below its folder read-only. Still: folder paths are typed
   (native picker with the home screen, step 5); one live-sync state shared by
   all projects, each page ignoring the scenes of other projects.
5. **Home screen and library browser.** *Done:* `index.html` is the home
   screen (the workspace moved to `workspace.html`; old `/?project=` links
   are forwarded): New project (name + location), Open (native folder picker,
   `POST /api/pick`, tkinter in a separate process; typed path when there is
   no tkinter), Recent, Examples (the folders of `examples/` since step 9), and the parts
   library laid on a cutting mat at true scale (1 square = 1 cm = 30 px).
   A part's sheet shows a 3D view you can turn, its size, pins, tags and
   references. Thumbnails (`js/thumbs.js`): one camera, light and scale
   (6 px/mm) for every part, so they keep their relative sizes; a missing
   `thumb.png` is drawn and saved (`PUT /api/thumb`), "Redraw thumbnails"
   (home screen with `?redraw`) redraws them all. In the workspace: a project menu in the header (Home,
   New, Open, Save a copy, Recent), a simpler Variants panel (the project's
   variants, the current one highlighted; browser backups folded away; the
   old "write into a folder of the browser" mode removed; undo / redo moved to
   the toolbar), a Library drawer to add a part to the scene (placed on a free
   spot of the mat), and "Remove from project" on a selected part.
6. **Behaviours.** Part physics into `behavior.js`; the inkstation wake cycle
   into a firmware stub. *Done:* cell, holder, TP4056, sensor, ESP32,
   e-paper, switch, button and mug behaviours; the engine and its power
   model; `projects/inkstation/firmware/stub.js` (wake cycle, "battery empty"
   shutdown, e-paper drawing); the simulation panel built from them;
   `ink.sim()`; the info texts in `dryfit.json`. Checked against the old
   simulation side by side without noise: same refreshes, charge within
   0.005 %, temperatures within 0.002 °C over 30 simulated hours.
7. **English and workspace UI.** Every UI string, comment and storage key
   in English (old `inkstation-sim-*` keys read once and renamed
   `dryfit-*`), and the workspace redesigned. *Done:* the layout of "The user
   journey" (top bar with project and variant menus; left: Project tree and
   Library tabs; right: Properties, an overview when nothing is selected, the
   log folded under it), Build / Simulate modes (Build first; Simulate only
   for a project with a simulation), the old design panel's sections moved
   into the tree and the properties (the perfboard settings show when the
   board is selected), display toggles in the toolbar, help as an overlay
   (`?`), visible keyboard focus, `ink.cables()` keys in English (`length`,
   `buy`, `cut`, `room`, `problems`). Still in French: the inkstation
   project's own content (volume names in its variants and enclosure
   scripts, the e-paper drawing like the real device), which moves out in
   step 8.
8. **Move inkstation out.** Its project folder goes to the inkstation repo
   (`hardware/dryfit/`), its README points to dryfit, `inkstation/sim` is
   removed there. *Done:* moved, `sim/` removed (its history is in dryfit);
   dryfit keeps a frozen copy in `tests/projects/inkstation/` for the
   baseline, and has no default project any more (`python dryfit.py` opens the
   home screen). The browser state of the old default project (bare
   `dryfit-*` keys) goes to the first project named inkstation opened.
9. **Public release.** README, `docs/agent.md`, `CONTRIBUTING.md`, an example
   project. *Done:* the README rewritten for someone who finds the repo (with
   a screenshot, `docs/images/workspace.png`), `docs/agent.md` (start dryfit,
   drive `window.ink`, enclosure scripts, ways of working),
   `CONTRIBUTING.md` (add a part, from `parts/_template/`; the checks before a
   pull request), `examples/weather-station/` (the inkstation in English,
   with two variants: the parts on the mat and the compact cube), and the
   "Not now" list opened as issues #2 to #7. The repo was already public.
