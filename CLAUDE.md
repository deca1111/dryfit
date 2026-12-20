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
- **Everything in the repo is in English** (UI, code, comments, docs, file
  names, commit messages), even though the conversation is in French.
  Translate French strings as the migration touches each file.
- Stay pragmatic: ship the simple version, put hard features in GitHub issues.

## What dryfit is

A local 3D workbench in the browser (Three.js r0.170, no build step, plain ES
modules) to dry-fit real hardware in an enclosure: positions, collisions,
cable routing and assembly order, driven by an AI agent through `window.ink`.
Extracted from `inkstation/sim` (history kept). It is becoming a standalone
app with its own parts library, used by hardware projects that live in their
own folders and repos: see `docs/ARCHITECTURE.md` (target design, decided
2026-12-20). Later idea: run the real ESP32 firmware against the simulated
hardware (in the spirit of Wokwi).

## Files

- `serve.py`: static server + `/api/live` (long-poll live sync between all
  open browsers, state in `.live.json`, not committed) + `/api/configs` (POST
  writes `configs/<slug>.json` and updates `configs/index.json`). Port 8123.
- `index.html`, `style.css`: the page and its side panels.
- `js/main.js` (~1700 lines): scene, cutting mat, camera, gizmo, undo, modes
  (Prototypage / Conception), parts placement, wires, perfboard layout,
  display prefs (`localStorage` key `inkstation-sim-prefs-v1`). **Still
  hard-codes the inkstation parts placement and wiring.**
- `parts/`: the parts library (migration step 1 done). One folder per part,
  `parts/<category>/<name>/` with `part.json` (metadata, pins) and `model.js`
  (`build(params, lib)` → `{group, anchors}`, anchors keyed by pin name);
  `common.js` (materials, primitives), `library.js` (loader), `index.json`
  (list of ids). The perfboard (`prototyping/perfboard`) is generic: items
  (module / header / passives / pads) and nets are passed in, its anchors are
  `<item>.<pin>`.
- `js/inkstation.js`: inkstation content not yet moved to a project
  (perfboard items, nets, net colours, board presets).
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
- `tests/baseline/`: regression baseline for the migration. `capture.js`
  loads every config of `configs/index.json` and records positions, sizes,
  collisions, fits and cables (texts reduced to their numbers);
  `check.js` compares with `baseline.json` (tolerance 0.15 mm). Run
  `await ink.run('tests/baseline/check.js')` after each migration step;
  `{update: true}` records a new baseline through `PUT /api/baseline`, only
  once every difference is understood and wanted. It replays configs through
  the live sync, so open browsers follow along; the scene is restored after.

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

## Next steps

Migration to the architecture of `docs/ARCHITECTURE.md`, following its
"Migration plan" section (steps 0 to 9, not started). Decisions already taken:
Python standard-library server kept (behind a JS storage interface), part
geometry in JavaScript only (imported 3D models are a later issue), project =
`dryfit.json` (parts + netlist) + `variants/` (layouts) + `enclosures/` +
`firmware/` stub, home screen with New / Open / Recent / Library.
