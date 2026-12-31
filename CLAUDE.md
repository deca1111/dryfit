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
- **No attribution**: no `Co-Authored-By`, `Claude-Session` or other trailer in a
  commit; no "Requested by", "Generated with / by Claude Code" or session link in a
  pull request, an issue or a comment. This wins over any default of the tool.
- **Everything in the repo is in English** (UI, code, comments, docs, file
  names, commit messages), even though the conversation is in French.
  The one exception is `lang/fr.json`, the French texts of the interface.
- Stay pragmatic: ship the simple version, put hard features in GitHub issues.

## What dryfit is

A local 3D workbench in the browser (Three.js r0.170, no build step, plain ES
modules) to dry-fit real hardware in an enclosure: positions, collisions,
cable routing and assembly order, driven by an AI agent through `window.ink`.
Extracted from `inkstation/sim` (history kept). A standalone, public app with
its own parts library, used by hardware projects that live in their own
folders and repos: see `docs/ARCHITECTURE.md`. `README.md` is for people who
find the repo, `docs/agent.md` for AI agents driving it from another repo,
`CONTRIBUTING.md` for adding a part (from `parts/_template/`). Later ideas are
GitHub issues (#1 to #8), e.g. running the real ESP32 firmware against the
simulated hardware (in the spirit of Wokwi).

## Files

- `dryfit.py`: server + launcher, `python dryfit.py [folder] [--port 8123]
  [--no-browser]` (a new or empty folder becomes a project). Serves the app;
  project files (anywhere on disk, absolute path or relative to the repo) go
  through `/api/file`, `/api/project`, `/api/configs`, `/api/open`,
  `/api/new`, `/api/saveas`, `/api/scripts`, `/api/session`, `/api/pick` (native folder
  dialog, tkinter in a subprocess), `PUT /api/thumb`; `/api/live` long-poll live sync
  (state in `user/live.json`, scenes tagged with their project); recent
  projects in `user/recent.json` (`user/` not committed); `PUT /api/baseline`.
  `--ink "code"` runs JavaScript in the open page of a project and prints the
  result (`/api/ink`, the job goes out through the long-poll; `--out` for a picture).
  `--welcome [topic]` is where an agent starts (API by topic, state of the project,
  what to do next); a new project gets an `AGENTS.md` / `CLAUDE.md` that leads there
  (`write_pointer`). On a port where dryfit already runs, it only opens the page.
  Answers only Host localhost, writes only as JSON from its own origin. A
  change to it needs a server restart.
- `index.html` + `js/home.js`: the home screen (new / open / recent /
  examples, parts library on a cutting mat at 1 cm = 30 px).
  `workspace.html`: the workspace (scene and side panels); `style.css` for
  both. Shared: `js/library-ui.js` (library grid, part sheet with a 3D view),
  `js/project-dialog.js` (new project / save a copy, folder picker),
  `js/thumbs.js` (part thumbnails, 6 px/mm, saved as `parts/<id>/thumb.png`).
- `js/main.js` (~2100 lines): scene, cutting mat, camera, gizmo, undo, modes
  (building = `'design'`, the default / running = `'proto'`, the Run / Stop
  button with its LCD clock in the top bar; Check and its badge, `showBadge`), parts placement, wires,
  perfboard layout, display prefs, top bar (project and variants menus), left
  panel (one list, `renderPartList`: parts, groups, volumes; the cables folded
  below; the live readouts while running), the bottom bar and its View / Show
  menus (`BAR_MENUS`), Esc (`escape()`: one thing at a time),
  the library drawer (Add, `A`; volumes and enclosure scripts at its bottom; a part that cannot be added says why
  on its card, its sheet and when dragged), the inspector on the right
  (`renderInspector`: options, the behaviour's controls through
  `mountPart` from `sim-panel.js`, actions, About; else the overview; board
  settings when the board is selected), the selection brackets
  (`updateFootprint`), the desk clock (`js/desk-clock.js`) and the dimmer of the room
  (`js/room-light.js`, `N`, `ink.light`; halos on the lit LEDs in the dark; both shown with the
  Objects toggle of Show), help overlay, folding log (bottom right). Parts can leave
  the mat for the desk around it (`deskX`, `deskZ`), but by hand not past its back edge (`holdBack`). The scene knows the
  variant it comes from (`setVariant`, `isScene` for the "edited" dot,
  `settleVariant` at opening: last visit, else `defaultVariant`). The
  places are tabs in the top bar (`goPlace`: Blueprint, Bench, Build; the perfboard
  is opened from its row, the blueprint or `B`); the overview lists the steps of a
  build and its one red button is the next one (`js/steps.js`, `nextStep`).
  `oneStep(fn)` makes several edits one step of undo, all taken back if one fails. A variant loads through
  `mayReplace`, which asks when the scene is not saved. Opens
  `workspace.html?project=<folder>` (default: the folder dryfit.py was
  started on, else back to the home screen) through `js/storage.js`,
  and builds everything from its `dryfit.json`: parts, wires, the perfboard
  (the part with `items`, zero or one; id in `BOARD_ID`) and its options
  panel and presets. Part options (`c.options`, e.g. the screen's `mount`)
  come from the variant. The simulation runs when a part has a behaviour or
  the project has a firmware stub. Browser storage keys are `dryfit-<name>`,
  with `@<project>` for any project other than the inkstation (old
  `inkstation-sim-*` keys are renamed on first read). `editProject(fn)` /
  `syncProject` apply project edits (from `ink.add`… or another browser).
- Part options (`part.json` `options`, e.g. the sensor's `header`, the
  holder's `cell`): project default in `dryfit.json` (`parts.<id>.options`),
  variant override, edited in the part's info panel or with `ink.set`; a
  build-time option rebuilds the part (`rebuildPart`). A module sold bare is
  modelled bare.
- `parts/`: the parts library (migration step 1 done). One folder per part,
  `parts/<category>/<name>/` with `part.json` (metadata, pins) and `model.js`
  (`build(params, lib)` → `{group, anchors}`, anchors keyed by pin name);
  `common.js` (materials, primitives), `library.js` (loader), `index.json`
  (list of ids). The perfboard (`prototyping/perfboard`) is generic: items
  (module / header / passives / pads) and nets are passed in, its anchors are
  `<item>.<pin>`.
- The perfboard bench: `js/bench.js` (the board alone and flat, blocks moved from
  hole to hole, wires drawn from pin to pin; `layBoard` / `unlayBoard` in
  `main.js`), `parts/prototyping/perfboard/layout.js` (pure logic: holes, free
  room, the wires underneath, `runs` drawn by hand). The board lies flat only on
  screen: `flipPose` keeps its real pose, and any check goes through
  `realPose(fn)`. `node --test tests/perfboard.test.mjs`. A project may have no
  board, and gain or lose it while open (`BOARD_ID` is a `let`).
- Starting a project: `js/starters.js` (ready-made circuits, `applyStarter`), the empty
  page of the blueprint (`begin()` in `js/sheet.js`), stand-ins for parts the library
  does not have (`js/standin-plan.js` pure logic, `js/standin.js` the model,
  `js/standin-dialog.js`; saved as `library` in `dryfit.json`, ids `own/…`),
  `swapPart` (another part, connections kept). `node --test tests/standin.test.mjs`.
- `js/claude.js`: the Claude button: writes the request, opens Claude Code
  (`claude-cli://open?q=…&cwd=…`, typed but not sent) or copies it; also runs the
  commands of `--ink`. The state of the live sync is in its panel.
- `js/tools.js`: Check, section, measuring tape, enclosure scripts as forms
  (`// @arg W Width` names a field). A part with `through` in its `part.json`
  (switch, USB port) is an opening to make, a `note` not counted as a problem.
- `js/storage.js`: the storage interface (read/write the project, variants,
  scripts; open / new / save as; recent). Read-only fallback when the page is
  served by a plain static server.
- `js/i18n.js` + `lang/fr.json`: the translations. The English sentence in the code
  is the key: `tr('{name} is on the mat.', { name })`, `trn(n, one, many)` for a
  plural, `mark('…')` for a text kept in English in the data and shown through
  `tr()`. Whole sentences, never glued. Any new or changed text of the interface
  goes through them and gets its French in `lang/fr.json` (formal "vous", a
  no-break space before `: ; ? !`). Not translated: ids, the groups of Check, what a
  project holds, errors meant for an agent. Language of the browser, or the one
  chosen on the home screen or in the help. `node --test tests/i18n.test.mjs` lists
  what is missing or left over. Never recognise an error by its text, it is translated:
  give it a `code` (`tests/french.test.mjs` runs the logic in French).
- `js/project.js`: project / variant formats, `patchBoard` (new + legacy
  board keys), migration of old `inkstation-sim` configs (`migrateConfig`), the
  circuit a variant carries (`circuitOf`, `withCircuit`, `sameCircuit`): `getConfig` is
  the scene alone (undo, live sync), `variantConfig` / `applyVariant` the scene and its
  parts and wires. `node --test tests/project.test.mjs`.
- The blueprint ("sheet" in the code): `js/wiring.js` (pure logic: the pin-to-pin connections read
  out of wires + board items + nets, and written back; pins as `screen.BUSY`,
  `@esp.GPIO10` on the board), `js/sheet-draw.js` (layout, line routing, the A4
  SVG in mm, themes blueprint and paper), `js/sheet.js` (the page on the desk as
  a texture, the camera landing on it, the same SVG over it to edit, printing).
  Block positions: `sheet.blocks` in `dryfit.json`. A connection can be a label instead of
  lines (`sheet.labels`, `setLabel`, `node.apart`); small components are symbols without a
  box (`SYMBOLS`, `unitsOf`, quarter turns; `"symbol"` in a `part.json`). `mountPart` / `unmountPart`
  move a module on and off the board by renaming its pins in the nets.
  `node --test tests/wiring.test.mjs` after a change to the logic.
- The build guide (`G`, last step of the overview, `ink.guide()`): `js/guide-plan.js`
  (pure logic: project + layout + cables → steps and tasks, whose ids come from
  their content, so a changed design unticks what changed; `leftovers` = what to
  take off), `js/guide-draw.js` (the two faces of the board as SVG in mm),
  `js/guide.js` (the page, the keys, the A4 paper), `guide.css`. Ticks in
  localStorage, by variant; `#guide=<step>` reopens it after a reload. The last
  step shows the live scene (`guideShown` in `main.js`: what is in place).
  `node --test tests/guide.test.mjs`.
- History: a step is `{scene, project}`; undo writes `dryfit.json` too. Every
  project edit goes through `editProject`. When another browser reloads the
  project it publishes nothing and applies the shared scene again.
- Selection: `picked` holds ids of parts, volumes and groups (`selected` is the
  id when one part or volume is picked alone); `pickedRoots()` is what moves.
  `js/groups.js` (pure logic, `node --test tests/groups.test.mjs`): groups,
  saved in the variant as `groups`. `openThing(id)` shows a group or the
  perfboard alone: only through `refreshView()` / `placeInView()`, which set every
  `visible`; `userData.viewOff` marks what the view hides, so the checks of
  `ink` still count it.
- The cutting mat: `js/mat-size.js` (its four sides, `mat` in `dryfit.json`, steps of 5 cm;
  `node --test tests/mat.test.mjs`), `js/mat.js` (the desk and the mat, one repeated 5 cm
  tile whatever the size), `placeMat()` in `main.js` (clock, dimmer, blueprint, light, fog
  and camera follow), `pickMat` / `pullMat` (its sides and corners; a grip shows under the pointer).
- `js/hint.js`: the bubble that says what the mouse does with the thing under it (`hintFor`
  in `main.js`): the dimmer, the blueprint, a switch or a button while running, the sides of the mat,
  and a part the mouse rests on, with the gestures one has not used twice yet
  (`knownGestures`, `node --test tests/hint.test.mjs`): no permanent help line. An object of
  the scene that takes a click or a drag gets its lines there.
- `js/shapes.js`: design volumes (box, cylinder, extrude with wall).
- `docs/agent.md` is the one source of `--welcome` (`guide_page` in `dryfit.py`) and of
  `ink.help(topic)` (`js/help.js`): a new or changed call goes there.
  `node --test tests/help.test.mjs`.
- `js/agent.js`: the `window.ink` API (status/state/describe/set/move/turn, shape,
  collisions (OBB SAT), fits, measure, view, section, run, save, board, block,
  route, cables, check, project, library, add/removePart, connect/disconnect/
  connections/sheet, wire/unwire/cable, item/mount/unmount/net/runs, group/ungroup/open/duplicate). `ink.run(path)`
  looks in the project first, then in the app. Cable router: 2.5 mm voxel grid
  inside the thickest-walled volume, A* on 26 neighbours, then string pulling;
  the search is `js/cable-router.js` (pure logic, `node --test tests/cable-router.test.mjs`).
- `js/live.js`: client side of the live sync (ignores the scenes of other
  projects; reloads `dryfit.json` when another browser changed it).
- `js/sim.js`: the simulation engine (clock, room, one-battery power model:
  chargers on the battery, the rest behind the switches; it integrates each
  part's current). Behaviours in `parts/<id>/behavior.js` (`create(ctx)`,
  interface at the top of `sim.js`): cell, holder (= its cell), TP4056,
  sensor, ESP32, e-paper, switch, button, mug. The project's
  `firmware/stub.js` (one file, no imports) plays the firmware: inkstation's
  wake cycle and e-paper drawing. `js/sim-panel.js`: the simulation panel,
  built from the behaviours' readouts and controls. `ink.sim()` reads and
  drives it. Sounds: `js/sounds.js` (pure logic: the kinds a `part.json` names in `sound`,
  the behaviour of a part that has only that; `node --test tests/sounds.test.mjs`),
  `sounds/` (the recordings, CC0 only, each with its source in its `README.md`; the relay is computed
  and Léo likes it as it is), `js/sound-box.js` (plays them; `ink.sound`, Show menu), `parts/switches/motion.js` (how a
  control snaps over, in time with its sound). The info texts of a project's parts are `info` in its
  `dryfit.json`.
- The inkstation project lives in its own repo, `../inkstation/hardware/dryfit/`
  (`python dryfit.py ../inkstation/hardware/dryfit`; commit it there, in that
  repo's style). `dryfit.json` (parts with home positions, perfboard items,
  nets and presets, wires), `variants/*.json` (saved scenes, format
  `{format:'dryfit-variant', version:1, name, board:{cols, rows, mm?,
  standoff?, items:{id:{at, mount|conn}}}, parts:{id:{p, r°, ...options}},
  shapes, groups?}`), `enclosures/*.js` (parametric scripts, run with
  `ink.run(path, args)`; `compact-cube.js` is the current proposal, v3),
  `firmware/stub.js`.
- `tests/projects/inkstation/`: a frozen copy of it (2026-12-20, named
  "inkstation snapshot") for the baseline; never edit it to follow the real
  project.
- `examples/weather-station/`: the example on the home screen (the inkstation
  in English: e-paper text, volume names; variants "Parts on the mat" and
  "Compact cube"). Shipped to users: keep it working and in English.
- `tests/projects/no-board/`: a project without perfboard or simulation, to
  check the engine holds no inkstation content
  (`http://localhost:8123/workspace.html?project=tests/projects/no-board`).
- `.github/workflows/tests.yml` runs `node --test tests/*.test.mjs` on every pull request
  and push to `main`; run it before pushing.
- `tests/baseline/`: regression baseline for the migration. `capture.js`
  runs with the frozen copy open
  (`workspace.html?project=tests/projects/inkstation`), loads every variant of
  `tests/projects/inkstation/variants/index.json` and the
  old-format fixtures of `tests/baseline/fixtures/`, and records positions, sizes,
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
- UI look (`style.css`): glass panels floating over the desk, keycap buttons
  (`.on` = latched down, `.led` = with an LED), icons from the SVG sprite at
  the top of `workspace.html` (`<svg class="ico"><use href="#i-…"/></svg>`),
  Rubik, an LCD (DSEG7) for the clock. No text triangles for chevrons, no
  boxes with a coloured left border, no coloured underline on a tab: a state is
  a line with an LED dot, a tip a line with an icon. Red = the main action, an
  LED = on / off, a light key = the one chosen among several, a bin removes, a
  cross closes. Rare actions go behind one more click. Running shows as a green glow around the screen.

## Next steps

The migration of `docs/ARCHITECTURE.md` is done (steps 0 to 9, 2026-12-21).
Decisions taken: Python standard-library server (behind a JS storage
interface), part geometry in JavaScript only (imported 3D models: issue #1),
project = `dryfit.json` (parts + netlist) + `variants/` (layouts) +
`enclosures/` + `firmware/` stub, home screen with New / Open / Recent /
Examples / Library.

Building by hand, without an agent (`docs/CONSTRUCTION.md`), is done too: its
four stages (undo of the project and the blueprint, several things and groups,
the perfboard bench, the checks), 2026-12-21. Rule: whatever `window.ink` can do
to a project, the interface can do too, and the reverse.

The build guide (`docs/CONSTRUCTION.md`, issue #8) is done, 2026-12-21; left from the
issue: CSV, assembly order, screws.

From an empty project to the guide (`docs/CONSTRUCTION.md`): the start page, stand-ins,
the Build tab, the Claude button, done 2026-12-21.

Next, the big one: **3D design** (`docs/CONSTRUCTION.md`, "Next: 3D design"): a printed case
around the build and supports for the boards. The Assemble step of the guide is
wrong until then (openings are printed, not cut).

Then: the footprint of the screen (its 2×4 pins, once pin
1 is located on the real module; the TP4056 stays off the board, `offGrid`);
several perfboards (GitHub issue); then the GitHub issues
(build documents: #8), and new parts for the builds that use dryfit (the
rocket).
