# dryfit — context for Claude

## The person and how to work with them

- Léo, engineer, first electronics project was inkstation. Answer **in French**,
  concise, engineer level. Diagrams are welcome. He does the hands-on work
  (soldering, printing); you design, check and explain.
- He often watches the scene live in his Chrome while you work, and gives
  directions. After a change to the code (not to a design script), tell him to
  reload the page.
- Git: commit straight on `main`, push without asking. Ask before rewriting
  history, deleting, merging or changing the repo visibility. Public repo:
  never commit personal data.

## What dryfit is

A local 3D workbench in the browser (Three.js r0.170, no build step, plain ES
modules) to dry-fit real hardware in an enclosure: positions, collisions,
cable routing and assembly order, driven by an AI agent through `window.ink`.
Extracted from `inkstation/sim` (history kept). Later idea: run the real
ESP32 firmware against the simulated hardware (in the spirit of Wokwi).

## Files

- `serve.py`: static server + `/api/live` (long-poll live sync between all
  open browsers, state in `.live.json`, not committed) + `/api/configs` (POST
  writes `configs/<slug>.json` and updates `configs/index.json`). Port 8123.
- `index.html`, `style.css`: the page and its side panels.
- `js/main.js` (~1700 lines): scene, cutting mat, camera, gizmo, undo, modes
  (Prototypage / Conception), parts placement, wires, perfboard layout,
  display prefs (`localStorage` key `inkstation-sim-prefs-v1`). **Still
  hard-codes the inkstation parts and wiring.**
- `js/parts.js`: part models at real size with their anchors (ESP32-C3 Super
  Mini, WeAct 2.9" e-paper, AHT20+BMP280, TP4056, 18650 holder, switch,
  button, perfboard, mug for scale).
- `js/shapes.js`: design volumes (box, cylinder, extrude with wall).
- `js/agent.js`: the `window.ink` API (state/describe/set/move/turn, shape,
  collisions (OBB SAT), fits, measure, view, section, run, save, board, block,
  route, cables). Cable router: 2.5 mm voxel grid inside the thickest-walled
  volume, A* on 26 neighbours, then string pulling.
- `js/live.js`: client side of the live sync.
- `js/epaper.js`, `js/sim.js`, `js/info.js`: inkstation-specific simulation
  (e-paper refresh, deep-sleep cycle, battery) and info panel.
- `designs/*.js`: parametric enclosure scripts, run with `ink.run(path, args)`.
  `cube-compact.js` is the current inkstation proposal (v3).
- `configs/*.json`: saved scenes, format
  `{format:'inkstation-sim', version:1, name, board, layout:{id:{p,r}}, shapes}`.

## Conventions

- 1 unit = 1 mm, Y up, the mat top at y = 0. In designs, x = width,
  z+ = front. Shapes: `p` = base centre (y from 0 up), `r` in degrees (XYZ).
  Extrudes use `r: [0, -90, 0]` with a profile in `[z, y]`.
- Verify geometry numerically (`ink.state()`, `ink.describe(id)`,
  `ink.collisions()`, `ink.fits()`, `ink.cables()`) rather than trusting a
  perspective screenshot.
- Running a design script replaces the shared live scene: save first if the
  current scene matters.
- Model parts from the real module (photos with a ruler), not from memory.

## Next steps (agreed direction, not started)

1. Split the engine from the inkstation content: a generic engine, a parts
   library (`parts/`), and **per-project folders that live in each hardware
   project's own repo** (parts used, wiring/netlist, project-specific
   simulation modules, `designs/`, `configs/`). `serve.py` takes the project
   folder as an argument, e.g. `python serve.py ../inkstation/sim-projet`.
2. Move the inkstation content out: e-paper and deep-sleep simulation, its
   parts list and wiring, its designs and configs become the inkstation
   project folder; then `inkstation/sim` can be replaced by that folder.
3. Rename the user-facing strings and storage keys from inkstation to dryfit
   (keep reading the old `localStorage` keys once).
4. Later, as needs come: STL import for parts, mass and centre of gravity,
   solids of revolution (tubes, nose cones) for rockets, firmware simulation.
