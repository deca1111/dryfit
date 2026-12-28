# dryfit for AI agents

You are an AI agent working on a hardware project (often in another repo) and
the user wants to dry-fit it in dryfit. Do not read this page from end to end:

```
python <dryfit>/dryfit.py --welcome --project <project folder>
```

prints the short version, the state of that project and what to do next. Then
`--welcome cables` prints one topic of this page (`ink.help('cables')` in the
page does the same). You do not need the source of dryfit.

<!-- One source for `--welcome`, `ink.help()` and people. The first two sections are
printed as they are. In the third, a topic is `### id: title`, then ONE line (its main
calls, shown in the welcome), then the details. Read by dryfit.py and js/help.js,
checked by tests/help.test.mjs. Keep the short part short: every session pays for it. -->

## In short

dryfit is a 3D workbench in the browser: real parts at real size, their wiring,
the enclosure around them; it finds collisions, routes the cables, prepares the
build. The user watches the scene live and gives directions; you drive it with
JavaScript calls on `window.ink`, sent from the terminal with `--ink`.

- 1 unit = 1 mm, angles in degrees (XYZ order). Y is up, the mat is y = 0; in a
  design x = width, z+ = front.
- A part's `p` is its position, a volume's `p` is the centre of its base.

## Rules

- Check with numbers, not pictures: `ink.check()`, `ink.describe(id)`; quote them.
- `ink.save('Before …')` before you rearrange the user's layout, load a variant or
  run an enclosure script: those replace the shared scene.
- `await` the calls that change parts or connections. Do not edit `dryfit.json` by
  hand while the project is open.
- The sentences you get back are in the language of the page (English or French);
  ids, keys, `group` and `kind` stay in English: test those.
- Never invent the size or the pins of a real part: datasheet, photo with a ruler,
  or ask. Until then, a stand-in.
- `ink.say('…')` before a long change, so the user knows why the scene moves.
- Commit the project in its own repo, not in dryfit.

## Topics

### look: What is there
`ink.status()` · `ink.state()` · `ink.describe(id)` · `ink.connections()` · `ink.project()`

- `ink.status()`: the short answer: variant (and whether it has unsaved changes),
  part ids, volumes, what Check finds.
- `ink.state()`: every part and volume with its position `p`, `r`, box `min` / `max`
  and `size`, the overall size of the electronics, the perfboard.
- `ink.describe(id)`: the same for one part, volume or group.
- `ink.project()`: `dryfit.json` as it is (parts, wires, nets, description).

### place: Place parts
`ink.set(id, {p, r, ...options})` · `ink.move(id, [dx, dy, dz])` · `ink.turn(id, 'y', 90)` · `ink.drop(id, idBelow)`

- `ink.set` also sets the options of a part (`ink.library(partId).options`), e.g. the
  screen's `mount`, the sensor's `header`, the holder's `cell`.
- `ink.turn` is about a world axis, around the part's own origin. `ink.drop(id)` puts
  it on the mat, `ink.drop(id, 'tp')` on another part, `ink.drop(id, 12)` at y = 12.
- `ink.move` and `ink.turn` also take a list of ids or a group: they go together,
  turned about their common centre.
- Positions belong to the scene: `ink.save` writes them.
- `await ink.mat([800, 600])` makes the cutting mat larger (mm, up to 1200 × 900, centred
  on the origin), `await ink.mat([left, back, right, front])` sets each side (x, z, x, z,
  in steps of 50), `ink.mat()` reads it. It belongs to the project.
- The clock, the dimmer and the blueprint lie behind the back edge of the mat. By hand
  nothing goes past it; the calls of `ink` can, so keep `p` in front of it.

### groups: Several things at once
`ink.group('Lid', ['screen', 'shape4'])` · `ink.ungroup('lid')` · `ink.groups()` · `ink.select([ids])` · `ink.duplicate(ids)`

- Groups are named sets of parts, volumes and other groups, saved with the variant.
- `ink.duplicate(ids)`: copies beside the originals, not connected; returns their ids.
- `ink.open('lid')` shows a group alone on screen, `ink.open(null)` the whole scene:
  only the view changes, the checks still see everything.
- `ink.select(null)` selects nothing.

### parts: Add, remove, swap parts
`ink.library()` · `ink.add(id, 'sensors/aht20-bmp280', {p, r, label})` · `ink.removePart(id)` · `ink.standin({name, size, pins})` · `ink.swap(id, partId)`

- `ink.library()` lists the part ids, `ink.library(partId)` gives a part's pins,
  options and description.
- `ink.starter()` lists the ready-made circuits, `ink.starter('sensor')` puts one in
  an empty project.
- A part the library does not have: `ink.standin({name, size: [W, D, H], pins:
  ['VCC', …], pins2: […]})` returns its `id` for `ink.add`: a block with its pins,
  saved in the project. `ink.standin(partId, {…})` changes it, `ink.standin(partId,
  null)` removes it. That is enough to connect it and to see whether it fits. `sound:
  'relay'` gives it a noise (topic `sim`).
- `ink.swap(id, 'sensors/…', {pins: {old: new}})`: another part in its place,
  connections kept.
- To model the real part, add it to the dryfit library (`CONTRIBUTING.md`), from
  photos with a ruler or a datasheet, never from memory; then `ink.reload()` (the page
  loads the library again) and `ink.add`, or `ink.swap` if a stand-in holds its place.

### connect: Connections, pin to pin
`ink.connect('screen.BUSY', 'esp.GPIO10')` · `ink.disconnect('screen.BUSY')` · `ink.connections()` · `ink.net('3.3 V', ['esp.3V3', 'r1.A'])`

- The cable, the connector on the perfboard and the wire under it follow.
  `'@header1.2'` is a pin of a header or a pad on the perfboard.
- `ink.connections()` lists the connections and the pins left free.
- `ink.net(name, pins)` ties several pins together under one name.
- `ink.sheet()` opens the blueprint, `ink.sheet(false)` closes it,
  `ink.sheet('svg', 'paper')` returns the drawing. `ink.sheet('tidy')` arranges the
  blocks again, with room for the labels; it moves what the user placed by hand.
- `ink.label('screen.BUSY', 'BUSY')`: a name at each pin instead of lines on the
  blueprint; the connection stays the same. Without a name, one is found; `null`
  draws the lines again. A name in use is refused, `{merge: true}` connects the two.
  `ink.connect('sensor.INT', 'BUSY')` connects to a label by its name.
- `ink.sheetBlock('r1', {at: [x, y], turn: 1})` moves a block of the blueprint, or turns
  a symbol (quarter turns); a component of a divider is `'divider#1'`.

### cables: Cables
`ink.cables()` · `ink.cable(index, {kind, color})` · `ink.wire([partA, pinA], [partB, pinB], {kind, color, label})` · `ink.unwire(partA, partB)`

- `ink.cables()`: for each cable, its real length, the Dupont cable to buy (or the
  wire to cut), the free room in front of each plug, `ok` and `problems`. `{show:
  true}` marks the problems in the scene. Only the bad ones:
  `ink.cables().filter((c) => !c.ok)`.
- They are routed inside the enclosure (the volume with the thickest wall), around the
  parts and the solid volumes. `ink.route()` routes them again now.
- `kind`: `'dupont'`, `'ribbon'` or `'solder'`; `index` is the one in
  `ink.project().wires`. `ink.connect` draws the cable by itself: `ink.wire` is for one
  that is not a connection between pins it knows. `ink.unwire(index)` removes one.

### volumes: Volumes, the enclosure
`ink.shape({type, dims: [x, y, z], p, r, name, wall})` · `ink.remove(id)` · `ink.clearShapes()` · `ink.fits(shellId)`

- `type`: `'box'`, `'rbox'` (rounded, `radius`), `'cylinder'`, `'extrude'`. Also
  `color`, `opacity`.
- An `extrude` takes a side profile `[[z, y], …]` (`profile`) and is extruded along x
  with `r: [0, -90, 0]`.
- `wall` (mm) makes it a shell: the one with the thickest wall is the enclosure.
  `ink.enclosure()` gives its id.
- `ink.fits(shellId)`: does each part fit inside, and if not where it sticks out.
- Volumes whose name starts with "Hole", "Window", "Vent" or "Opening" are openings:
  they are not matter for the cable router.

### scripts: Enclosure scripts
`await ink.run('enclosures/box.js', {W: 80})`

A script is the body of an async function with `ink` and `args` in scope; what it
returns comes back from `ink.run`. A path is looked up in the project first, then
in the dryfit clone. Running one usually replaces the volumes of the shared scene:
save a variant first. Typical shape:

```js
// enclosures/box.js: a rounded box around the electronics
const P = { W: 80, D: 50, H: 40, t: 2, ...args };
ink.clearShapes();
const shell = ink.shape({ type: 'rbox', name: 'Shell', dims: [P.W, P.H, P.D], p: [0, 0, 0], wall: P.t, opacity: 0.15 });
ink.shape({ type: 'cylinder', name: 'Hole · USB-C', dims: [9, 4, 9], p: [-P.W / 2, 5, 0], r: [0, 0, 90] });
return { collisions: ink.collisions({ show: false }), fits: ink.fits(shell.id), cables: ink.cables().filter((c) => !c.ok) };
```

The interface lists the scripts and shows the values of `P` as fields; a comment line
`// @arg W Width` names one. A complete one (bevel, bosses, rails, openings, a check
of the battery path): `examples/weather-station/enclosures/compact-cube.js`.

### check: Check
`ink.check()` · `ink.collisions({margin})` · `ink.fits(shellId)` · `ink.measure(a, b, {label})`

- `ink.check()`: everything that would go wrong for real, as a list of `{level, group,
  text}`: collisions, enclosure, perfboard, cables, pins left out. Empty when all is
  well. `{notes: true}` adds the openings to make in the enclosure.
- `ink.collisions()`: which parts go into which, how deep (mm) and where, marked in
  red on screen (`{show: false}` not to). `{margin: 1}` also gives those closer than
  1 mm, `{shapes: true}` includes the volumes.
- `ink.measure([x, y, z], [x, y, z])` draws a dimension line and returns its length.

### board: Perfboard
`ink.board({cols, rows, standoff, items})` · `ink.add('r1', 'components/resistor', {at: [2, 2], value: '4k7'})` · `ink.item('r1', {at, rot, value})` · `ink.mount('esp', [0, 2])` · `ink.unmount('esp')`

- None yet: `ink.add('board', 'prototyping/perfboard')`. `ink.board()` reads it, its
  items and its warnings. Holes are `[column, row]`, `rot` is in quarter turns.
- `ink.board({mm, standoff: {len, side: 'under'|'over'}, pcb: true})`: real size,
  standoffs, drawn as a made circuit board (tracks instead of wires; the files to have
  it made come from a PCB tool).
- `ink.item(id, {at, rot, mount, conn, face, value, pins, label, options})`: `mount` is
  `'socket'`, `'socket-low'`, `'solder'` or `'flush'`; `conn` is `'dupont'`, `'angle'`,
  `'solder'` or `'jst'`; `face` is `'over'` or `'flat'`, for a module that can go on
  both ways. `ink.block(id, [c, r])` moves one and returns what goes wrong.
- `ink.mount` / `ink.unmount`: a module on or off the board, its connections stay.
- The wires underneath follow the connections. `ink.runs()` lists them,
  `ink.runs('3.3 V', [['esp.3V3', [4, 6]], [[4, 6], 'r1.A']])` draws them by hand,
  `ink.runs('3.3 V', null)` makes them automatic again.

### save: Variants, undo, files
`ink.save('Name')` · `ink.load(variant)` · `ink.undo()` · `ink.redo()`

- `ink.save('Name')` writes the scene as a variant: positions, board layout, options,
  volumes, parts and connections. `ink.config()` gives it without writing it, for
  `ink.load(variant)`, which puts the parts and connections back in `dryfit.json` too.
- Adding parts and connecting them writes `dryfit.json` at once.

```
my-project/
├─ dryfit.json      parts (library id, label, home position, options, info),
│                   the perfboard and its nets, the wires, the stand-ins (library)
│                   and what it is for (description)
├─ variants/        saved versions of the build
├─ enclosures/      parametric enclosure scripts, run with ink.run()
└─ firmware/stub.js optional: plays the firmware in the simulation
```

### show: Views, pictures, messages
`ink.picture('iso', {ids})` with `--out scene.png` · `ink.view('front', {ids})` · `ink.section('x', mm)` · `ink.say('text')` · `ink.markBox(min, max, text)`

- Directions: `'iso'`, `'iso2'`, `'front'`, `'back'`, `'left'`, `'right'`, `'top'` or a
  vector. The user's camera follows yours, unless they turned that off.
- `ink.section('x', 12, {keep: '+'})` cuts the scene, `ink.section(null)` stops.
- `ink.clean(true)` hides the panels for a screenshot, `ink.clean(false)` puts them
  back. `ink.clearMarks()` removes the marks and dimension lines. `ink.wires(false)`
  hides the cables.

### guide: Build it for real
`ink.guide()` · `ink.guide({open: 'wires'})` · `ink.guide({done: [ids]})` · `ink.guide({undone: [ids]})`

- The build guide as data, step by step (gather, place, wires, cables, test,
  assemble), each task with its id, its text and whether it is ticked; `undo` lists
  what was ticked and no longer belongs to the design. `open` takes a step, `true` or
  `false`.

### sim: Simulation
`ink.mode('run')` · `ink.mode('build')` · `ink.sim()` · `ink.sim('switch', {on: false})` · `ink.sim({step: 3600})` · `ink.light(0.25)` · `ink.sound('relay')`

- `ink.sim()` reads the clock, the current drawn and what each part shows; with a part
  id it uses its controls; `{step: 3600}` runs an hour at once.
- `ink.light(0)` puts the light of the room out, to see the LEDs glow (0 to 1 by quarters:
  the notches of the dimmer on the desk); `ink.light()` reads it. `ink.picture()` shows the room as it is lit: put
  the light back to 1 to look at the parts.
- Buttons, switches, relays and buzzers make their noise while the simulation runs.
  `ink.sound('buzzer')` lets the user hear one, `ink.sound(false)` mutes them, `ink.sound()`
  reads what sounds and the last noises (`heard` is false until the user has clicked in
  the page: the browser keeps it silent).
- Which sound a part makes is `sound` in its `part.json`, or in a stand-in
  (`ink.standin('own/fan', {sound: 'motor'})`): `'button'`, `'push'` (a big
  one), `'switch'` (a rocker), `'toggle'` (a heavy lever), `'key'`, `'estop'`, `'knob'`,
  `'relay'`, `'motor'`, and four buzzers: `'buzzer'` (steady), `'beeper'`, `'siren'`,
  `'buzz'` (harsh), or tuned: `{kind: 'buzzer', hz: 2300, volume: 0.6}`. Nothing else
  to write: the part gets its control in the simulation.
- `firmware/stub.js` drives such a part: `sim.parts.relay1.set(true)`, and for a buzzer or
  a motor `.set(true)`, `.tone(440)` (Hz, 0 to stop), `.beep(200)` (ms of real time,
  whatever the speed of the clock), `.play('siren')`. Which one the 12 mm buzzer is:
  `ink.set('bz', {sound: 'siren'})`. Relay, buzzer and motor are still when nothing is powered.

### page: Running code in the page
`--ink "code"` · `--ink -` (from the standard input) · `--out scene.png` · `ink.help('topic')`

- An expression, or statements that `return` something; `await` works. The result is
  printed as JSON, or the error. For a long script, `--ink -` saves the quoting.
- It runs in the page the user has open, so the project must be open in a browser:
  `python <dryfit>/dryfit.py <project folder>` starts dryfit if needed and opens the
  page (`--no-browser` not to open it, `--port` for another port than 8123). The first
  one stays running: put it in the background.
- A browser you can run JavaScript in (an automation tool, a preview pane) does as
  well: open `http://localhost:8123/workspace.html?project=<URL-encoded folder>` there
  and sign your changes with `ink.live.as('Claude')`.
- Every browser open on the same server shares the scene.
