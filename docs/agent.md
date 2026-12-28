# dryfit for AI agents

You are an AI agent working on a hardware project (often in another repo) and
the user wants to dry-fit it in dryfit: put the real parts at real size in an
enclosure, check what collides, route the cables, try layouts. This page is
what you need. The user watches the same scene live in their own browser and
gives directions; you do the geometry and report numbers.

## Start

1. Find the dryfit clone (ask the user for its path if you do not know it).
2. Start the server on the project folder (it becomes a project if it is new
   or empty):

   ```
   python <dryfit>/dryfit.py <project folder> --no-browser
   ```

   It serves http://localhost:8123 (`--port` for another). If the user already
   runs it on that port, use theirs.
3. The project must be open in a browser:
   `http://localhost:8123/workspace.html?project=<folder>` (URL-encoded
   absolute path, or a path relative to the dryfit clone). The user usually has
   it open already.
4. Run code in that page, from your terminal:

   ```
   python <dryfit>/dryfit.py --project <project folder> --ink "ink.state()"
   python <dryfit>/dryfit.py --project <project folder> --ink "ink.picture('iso')" --out scene.png
   ```

   An expression, or statements that `return` something; `await` works; `-` reads
   the code from the standard input (easier than quoting a long script). It prints
   the result as JSON, or the error. Start with `ink.help()`, which lists the API.
   A browser you can run JavaScript in (an automation tool, a preview pane) does as
   well: open the page there and sign your changes with `ink.live.as('Claude')`.

Every browser open on the same server shares the scene: what you move, the
volumes you draw, your marks and `ink.say('…')` messages show up on the
user's screen, and their camera follows your `ink.view()` calls unless they
turned that off.

## The project on disk

```
my-project/
├─ dryfit.json      parts (library id, label, home position, options, info),
│                   the perfboard and its nets if there is one, the wires, the
│                   stand-ins (library) and what it is for (description)
├─ variants/        saved versions (parts, connections, positions, board layout, options, volumes)
├─ enclosures/      parametric enclosure scripts, run with ink.run()
└─ firmware/stub.js optional: plays the firmware in the simulation
```

`ink.add`, `ink.removePart`, `ink.connect`, `ink.disconnect`, `ink.net`,
`ink.mount`, `ink.unmount`, `ink.wire`, `ink.cable` and `ink.unwire` edit
`dryfit.json` through the server: `await` them. Positions you change with `ink.set` / `ink.move` are the
scene's; `ink.save('Name')` writes them as a variant, with the parts and the
connections: `ink.load(variant)` puts those back in `dryfit.json` too. Commit the project in
its own repo, not in dryfit.

## Units and axes

- 1 unit = 1 mm. Y is up, the top of the mat is y = 0.
- In designs: x = width, z+ = toward the front.
- A part's `p` is its position; a volume's `p` is the centre of its base
  (y from 0 up). Angles `r` are in degrees, XYZ order.
- An `extrude` volume takes a side profile `[[z, y], …]` and is extruded
  along x with `r: [0, -90, 0]`.

## The API, by task

| Task | Calls |
|---|---|
| What is there | `ink.state()` (parts, volumes, overall size), `ink.describe(id)` (position, box, size), `ink.project()`, `ink.library()` (part ids) / `ink.library(partId)` (its `part.json`: pins, options, description) |
| Place | `ink.set(id, {p, r, ...options})`, `ink.move(id, [dx, dy, dz])`, `ink.turn(id, 'y', 90)`, `ink.drop(id, idBelow)` |
| Several at once | `ink.move` and `ink.turn` also take a list of ids or a group. `ink.group('Lid', ['screen', 'shape4'])`, `ink.ungroup('lid')`, `ink.groups()`: named sets, saved with the variant. `ink.select([ids])`, `ink.duplicate(ids)` (copies, not connected). `ink.open('lid')` shows a group alone on screen, `ink.open(null)` the whole scene: only the view changes, the checks still see everything |
| Add or remove a part | `ink.add(id, 'sensors/aht20-bmp280', {p, r, label})`, `ink.removePart(id)` |
| Start from nothing | `ink.starter()` lists the ready-made circuits, `ink.starter('sensor')` puts one in an empty project |
| A part the library does not have | `ink.standin({name, size: [W, D, H], pins: ['VCC', …], pins2: […]})` → its id for `ink.add`: a block with its pins, saved in the project. `ink.standin(partId, {…})` changes it, `ink.standin(partId, null)` removes it |
| Change one part for another | `ink.swap(id, 'sensors/…', {pins: {old: new}})`: connections kept |
| Connect | `ink.connect('screen.BUSY', 'esp.GPIO10')`, `ink.disconnect('screen.BUSY')`: pin to pin; the cable, the connector on the perfboard and the wire under it follow. `ink.connections()` lists them and the free pins. `ink.sheet()` opens the blueprint, `ink.sheet('svg', 'paper')` returns the drawing |
| Make the blueprint readable | `ink.label('screen.BUSY', 'BUSY')`: a name at each pin instead of lines, the connection stays the same (no name: one is found; `null`: lines again; a name in use is refused, `{merge: true}` connects the two). `ink.connect('sensor.INT', 'BUSY')` connects by name. `ink.sheetBlock('r1', {at: [x, y], turn: 1})` moves a block, or turns a symbol (quarter turns); a component of a divider is `'divider#1'` |
| One cable | `ink.wire([partA, pinA], [partB, pinB], {kind: 'dupont'│'ribbon'│'solder', color, label})`, `ink.cable(index, {kind, color})` to change one, `ink.unwire(partA, partB)` |
| Volumes (the enclosure) | `ink.shape({type: 'box'│'rbox'│'cylinder'│'extrude', dims: [x, y, z], p, r, name, wall})`, `ink.remove(id)`, `ink.clearShapes()` |
| Check | `ink.check()` (everything at once: collisions, enclosure, perfboard, cables, pins left out; `{notes: true}` adds the openings to make in the enclosure), `ink.collisions()`, `ink.fits(shellId)`, `ink.cables()` (length, Dupont to buy, room in front of each plug, `problems`), `ink.measure(a, b, {label})` |
| Perfboard | `ink.add('board', 'prototyping/perfboard')` when there is none, `ink.board({cols, rows, mm, standoff, items})` (`pcb: true`: drawn as a made circuit board, its tracks instead of wires; the files to have it made come from a PCB tool), `ink.add('r1', 'components/resistor', {at: [2, 2], value: '4k7'})`, `ink.item('r1', {at, rot, value, face, …})` (`face`: which way up, for a module that can go on both ways), `ink.mount('esp', [0, 2])` / `ink.unmount('esp')` (a module on or off the board, its connections stay) |
| Under the board | `ink.net('3.3 V', ['esp.3V3', 'r1.A'])` ties pins together; the wires follow. `ink.runs()` lists them, `ink.runs('3.3 V', [['esp.3V3', [4, 6]], [[4, 6], 'r1.A']])` draws them by hand, `ink.runs('3.3 V', null)` makes them automatic again |
| Build it for real | `ink.guide()`: the build guide as data, step by step (gather, place, wires, cables, test, assemble), each task with its id, its text and whether it is ticked; `undo` lists what was ticked and no longer belongs to the design. `ink.guide({open: 'wires'│true│false})`, `ink.guide({done: [ids]})`, `ink.guide({undone: [ids]})` |
| Look | `ink.view('iso'│'front'│'top'│…, {ids})`, `ink.section('x', mm)`, `ink.picture('front', {ids})` (a PNG as a data URL), `ink.clean(true)` for screenshots |
| Talk | `ink.say('text')`, `ink.markBox(min, max, text)`, `ink.clearMarks()` |
| Layouts | `ink.save('Name')`, `ink.config()`, `ink.load(variant)`, `ink.undo()` |
| Simulation | `ink.mode('run')` / `ink.mode('build')`, `ink.sim()`, `ink.sim('switch', {on: false})`, `ink.sim({step: 3600})` |
| Scripts | `await ink.run('enclosures/box.js', {W: 80})` |

Volumes whose name starts with "Hole", "Window", "Vent" or "Opening" are
openings: they are not matter for the cable router.

## Enclosure scripts

A script is the body of an async function with `ink` and `args` in scope; what
it returns comes back from `ink.run`. A path is looked up in the project
first, then in the dryfit clone. Typical shape:

```js
// enclosures/box.js: a rounded box around the electronics
const P = { W: 80, D: 50, H: 40, t: 2, ...args };
ink.clearShapes();
const shell = ink.shape({ type: 'rbox', name: 'Shell', dims: [P.W, P.H, P.D], p: [0, 0, 0], wall: P.t, opacity: 0.15 });
ink.shape({ type: 'cylinder', name: 'Hole · USB-C', dims: [9, 4, 9], p: [-P.W / 2, 5, 0], r: [0, 0, 90] });
return { collisions: ink.collisions({ show: false }), fits: ink.fits(shell.id), cables: ink.cables().filter((c) => !c.ok) };
```

The interface lists the scripts and shows the values of `P` as fields; a comment
line `// @arg W Width` names one.

See `examples/weather-station/enclosures/compact-cube.js` for a complete one
(bevel, bosses, rails, openings, a check of the battery path). Running a script
replaces the volumes of the shared scene: save a variant first if the current
one matters.

## Ways of working that pay off

- **Check with numbers, not pictures.** A perspective screenshot hides 2 mm
  overlaps. Use `ink.check`, `ink.describe`, `ink.collisions`, `ink.fits`, `ink.cables` and
  `ink.measure`, and quote the numbers to the user.
- **Model from the real part.** If the project needs a part the library does
  not have, add it to the dryfit library (see `CONTRIBUTING.md`), from photos
  with a ruler or a datasheet, never from memory; then `ink.reload()` (the page
  loads the library again) and `ink.add`, or `ink.swap` if a stand-in holds its
  place. Until you have its measures, a stand-in with the size and the pins the
  user gives you is enough to connect it and to see whether it fits.
- **Say what you do.** `ink.say()` before a long change, so the user knows why
  the scene moves.
- **Leave the user's layout alone** unless asked: work on a copy
  (`ink.save('Before …')`) and offer to come back to it.
