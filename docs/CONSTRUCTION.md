# Building by hand

Design of the construction tools: wiring, selecting several things, groups, the
perfboard bench and the checks. Status (2026-12-21): the four stages are built.

## Why

dryfit was driven by an AI agent first, and the interface followed. A person
alone could place parts, but not connect them, not change what is on the
perfboard, and not even ask whether the build fits.

**The rule from now on: what `window.ink` can do to a project, a person can do
in the interface.** An agent makes some things faster; dryfit must stay fully
usable without one.

Goals:

- design a project from an empty folder to a wired, checked build, by hand;
- connections are made pin to pin, and the rest is automatic (path, colour, kind
  of cable, connector on the board); each can be changed by hand later;
- one way to work on a set of things: open it, alone on screen, change what is
  inside, close it.

Not goals: a full schematic editor (symbols, hierarchy, simulation), a PCB
layout tool, copper tracks. The other printable build documents come after ([issue #8](https://github.com/deca1111/dryfit/issues/8)).

It fails if hand wiring is slower than writing `dryfit.json`, or if something
automatic overwrites what was set by hand.

## The way a build goes

The overview on the right lists the steps, each with its state (an LED) and a
click that goes there. None is compulsory, and they can be done in any order.

1. **Gather the parts**, from the library. An empty project opens on it.
2. **Connect them** on the blueprint, pin to pin.
3. **Lay out the perfboard**, if there is one.
4. **Draw the enclosure**: a box around everything, or a parametric script.
5. **Check that it fits.**
6. **Run it**, when the project has a simulation.
7. **Build it for real**, with the build guide (`G`).

Three tabs at the top say where one is and lead to the places where this
happens: **Blueprint** (`W`), **Bench** and **Perfboard** (`B`). Parts are added
from any of them.

Loading a variant while the scene has changes that are not saved asks first:
save them, load anyway, or stay.

## Both sides, call by call

| `window.ink` | In the interface |
|---|---|
| `add`, `removePart`, `set` (options), `shape`, `sim`, `save`, `undo` | library (parts and volumes), inspector, Run, Save, Ctrl+Z |
| `connect`, `disconnect`, `connections`, `sheet` | the blueprint |
| `cables`, `cable`, `wire`, `unwire` | the Cables section; click a cable for its kind, its colour, or to remove it |
| `move`, `turn`, `select`, `group`, `ungroup`, `open`, `duplicate` | handle, typed values, Shift+click, Ctrl+G, double-click, Ctrl+D |
| `board`, `block`, `item`, `mount`, `unmount`, `net`, `runs` | the perfboard bench and its cards |
| `guide` | the build guide (`G`), its boxes to tick |
| `check`, `collisions`, `fits` | Check (`K`) |
| `section`, `measure`, `view` | Section (`X`), Measure (`D`), the view menu |
| `run` (enclosure scripts) | the scripts listed under the volumes of the library, their arguments as fields |

A new call comes with its place in the interface, and the reverse.

## Stage 1: undo, and the blueprint (built)

**Undo.** A step of the history holds the scene and the project (`parts`,
`wires`, board items and nets), and going back writes `dryfit.json` again. So
adding or removing a part or a connection is undone like a move, and removing a
part no longer asks first.

**The sheet.** An A4 drawing of the connections lies on the desk behind the mat,
always visible, drawn again when the wiring changes. The Blueprint tab, `W` or a
click on it brings the camera to rest straight above it; Esc goes back to
where the camera was.

- Zoom with the wheel (around the pointer), `+` / `-` or the bar, up to 6 times;
  `0` is the whole page again. Closer, drag the bare page (or the middle button
  anywhere) to move around, also between the two pins of a connection.
- Add a part (`A`) opens the library beside the page: drag a part onto it, the
  block lands there and the part on the mat. A click on a block offers to remove
  the part.

- Click a pin, then the pin it goes to (or drag from one to the other).
- Click a line or a symbol to see what it connects and to remove it: the whole
  connection when it has two pins, one pin at a time when more meet there (the
  ground). Delete works too.
- Drag a block to move it; Tidy up lays the sheet out again. The labels stay, each with its
  room, and so do the symbols turned by hand; blocks joined by lines stay together, in
  as many columns as keep the drawing large on the page.
- **Labels**: click a line, then Show as a label: a name at each of its pins takes
  the place of the line, and can be changed. Only the drawing changes. Selecting a
  label lights up the others of the same name. A name already in use asks before
  connecting the two. From a pin, click a label, or its name in the card at the
  bottom, to connect to it; the ground and the supplies are there too.
- **Symbols**: resistors, capacitors, diodes, LEDs and transistors are drawn as
  their schematic symbol, without a box; a voltage divider is as many symbols as
  it has components. Click one and press `R` to turn it a quarter turn. The names
  of its pins show under the pointer.
- Blue on screen by default, or white. Print always gives the paper
  version, one A4 page (which also makes the PDF).
- At the bottom: the cables with what to buy, and what is not connected or
  cannot reach.

**What follows by itself.** The sheet knows only pins. `js/wiring.js` reads the
pin-to-pin connections out of the cables, the connectors of the board and its
nets, and writes them back: a new part gets a connector near the pins it is tied
to, a cable, and wires under the board; they go when they are no longer used.
Black for the ground, red for power, a free colour otherwise. A supply straight
to the ground is refused.

**Data.** Only the drawing is new, in `dryfit.json`: the place of the blocks, once
one was moved or a connection was edited, the quarter turns of the symbols, and
the labels with the pins they are on:

```json
"sheet": {
  "blocks": { "button": { "at": [242, 116] }, "@r1": { "at": [130, 92], "turn": 1 } },
  "labels": { "BUSY": ["screen.BUSY", "@esp.GPIO10"] }
}
```

A connector dryfit made is a board item with `"auto": true, "for": "<part>"`. A
variant saved before it existed does not know its place: it gets the nearest free
holes when that variant is opened.

## Stage 2: several things at once, and groups (built)

**Selecting**

- Shift+click (or Ctrl+click) adds or removes a thing, in the scene, on the
  labels and in the lists on the left. Ctrl+A picks everything.
- Shift+drag on empty space draws a selection rectangle (a plain drag still
  orbits): it adds what is entirely inside.
- Every selected thing has its brackets; the handle sits at their common centre
  and moves or turns them together. Dragging one of them moves them all.
- The inspector counts them, gives their size together and offers what applies
  to all: Group, Turn, Duplicate (Ctrl+D), Remove (Delete). A copy has no
  connections. Each is one step for Ctrl+Z.
- A single part or volume gets its position and angles as numbers to type.
- What sits on the perfboard moves with it, and the perfboard can be neither
  duplicated nor removed (it says why).

**Groups**

- Group (Ctrl+G) and Ungroup (Ctrl+Shift+G). A group has a name, can hold
  parts, volumes and other groups, and shows as a branch of the list.
- A click on a member selects the whole group; a click in the Parts tree selects
  the member alone, and "Take it out" is there. A thing is in one group at most.
- While running, groups do not count: a click uses the part itself.

**Opening** (the same view for a group and for the perfboard)

- A double-click hides the rest of the scene, and the camera
  frames the group. The top of the scene shows `Weather station › Lid`; Esc or
  a click on a name goes back out, and the camera returns to where it was.
- Inside, a click selects a single member; a part added from the library or a
  new volume joins the group.
- Opening is a way to look: it is not saved, and changes nothing by itself. The
  checks (`collisions`, `fits`, `cables`) still see the whole scene. Run and the
  blueprint close it.

**Data.** Groups are part of a variant, beside the poses (no `groups` key when
there is none):

```json
"groups": [{ "id": "lid", "name": "Lid", "members": ["screen", "button", "shape4"] }]
```

Members keep their own position in the scene, so existing variants, scripts,
collisions and the baseline do not change. The logic is in `js/groups.js`
(`node --test tests/groups.test.mjs`). API: `ink.select([ids])`,
`ink.group(name, ids)`, `ink.ungroup(id)`, `ink.groups()`, `ink.open(id)`,
`ink.duplicate(ids)`, and `move` / `turn` / `describe` take a group.

## Stage 3: the perfboard bench (built)

Opening the perfboard gives a bench of its own (`js/bench.js`): the board flat,
seen from above. `F`, or Solder side, turns it over. It is a way to look: the
board keeps its pose in the layout, and the checks use that one.

- **Placing** (`M`). Drag a block from hole to hole, or select it and use the
  arrows; `R` turns it a quarter turn, Delete takes it off. The library shows
  what goes in holes: modules that have a `footprint`, pin headers, solder pads,
  resistors, capacitors. A part dropped on taken holes goes to the nearest free
  ones; without room, it says so.
- **Connecting** (`C`). Click a pin, then the pin it goes to; click bare holes on
  the way to turn a corner. Two pins that were not connected now are, on the
  blueprint too.
- **The wires underneath** are automatic: each net is chained from pin to nearest
  pin. Drawing or removing one sets that net by hand: its wires stay as drawn
  until *Back to automatic*. A net that is not fully joined is a warning, and so
  is a wire that joins two nets.
- **A module moves on and off the board** (Put it on the perfboard, Take it off)
  and keeps its connections: pins of the board become cables, and back.
- **The cards**: how a module is mounted, how a connector is made, the names of
  its pins, the value of a resistor. For the board, its size in holes, its real
  size in mm, its standoffs. For a cable, its kind and colour.
- A project without a perfboard gets one from the library, `B`, or
  the first component added. Removing the board asks first when it carries
  something.

**Data.** What is connected (`nets`) stays in the project; the wires drawn by
hand go to the variant's `board`, as pairs of ends. An end is a pin or a hole,
and the net follows from the pins:

```json
"runs": [["power.GND", [12, 4]], [[12, 4], "esp.GND"]]
```

An item turned on the board has `"rot"` (quarter turns, clockwise from above).
A library entry that only goes on a board says `"mounts": "perfboard"`, with the
`item` it becomes. The logic is in `parts/prototyping/perfboard/layout.js`
(`node --test tests/perfboard.test.mjs`).

Only the ESP32 has a `footprint` today: the sensor and the charger need one,
measured on the real modules.

API: `ink.add('r1', 'components/resistor', { at: [2, 2], value: '4k7' })`,
`ink.item(id, {…})`, `ink.mount(id, at)`, `ink.unmount(id)`,
`ink.net(name, pins)`, `ink.runs(net, pairs | null)`, `ink.cable(i, {…})`.

## Stage 4: checking without an agent (built)

In `js/tools.js`.

- **Check** (`K`): collisions, what does not fit in the enclosure, the
  perfboard's warnings, the cables and the pins left out, as one list. A click
  frames the culprit, with the red zone in the scene. The enclosure is the volume
  that has a wall. `ink.check()` gives the same list.
- **Section** (`X`): an axis, a slider, the side to keep.
- **Measure** (`D`): two points. The corners of the parts attract the tape; a
  click beside the parts measures from the mat.
- **Views**: 3D, top, front, back, left, right.
- **Enclosures**: the scripts of `enclosures/` are listed in the library, under the volumes. Their
  arguments are the fields, read from `const P = { W: 98, …, ...args }`; a
  comment `// @arg W Width` names one, the others go under *Other dimensions*.
  Building is one step for Ctrl+Z. The list comes from `GET /api/scripts`.

## Later

**Cable paths by hand.** A cable is routed automatically; making it go through
chosen points in 3D is slow to do with a mouse and rarely needed. If it is: the
points go in the variant, since they depend on where the parts are, and the
router leaves that cable alone.

Several perfboards in one project: the code assumes one (`BOARD_ID`), and
stages 1 to 3 do not need more.

## The build guide (built)

The document for the soldering iron, made from the project and the variant, so it
always matches the design. `js/guide-plan.js` writes the tasks (pure logic, tested),
`js/guide-draw.js` draws the two faces of the board, `js/guide.js` is the page and
the paper.

- **Six steps**: gather, place, wire underneath, cables, test, assemble. A step with
  nothing in it is left out (no perfboard: four steps).
- **One thing at a time**, large enough to read from the bench, with one main key
  (Enter). The list on the side goes anywhere: no order is forced.
- **Order of the soldering**: the flattest parts first; the bare wires before the insulated
  ones. A wire between holes is bare only if it touches nothing of another net.
- **Test before power**: shorts, neighbouring pins, then each net, then the charger with
  the switch off, then the board.
- **A tick belongs to the content** (its holes, its pins). If the design changes, what
  changed is to do again, and what was soldered and no longer exists is listed as to
  be taken off. The ticks are in the browser, by variant: they describe the real
  object, not the design.
- **Paper**: A4, the same content, the board at 1:1 with a 50 mm line to check the printer,
  the blueprint as last page.

Not done: the parts list as CSV, an assembly order worked out from the geometry, the
screws and inserts.

The **assemble** step is to be redone with the 3D design (below): it talks of openings
to cut in an enclosure, when the case will be printed with them.

## From an empty project to the build (built)

What someone who arrives with an idea does, in which order, and where the
interface says so.

1. **New project**: a name, what it is (optional; Claude reads it too).
2. **The blueprint, empty**: a circuit that works to begin from (`js/starters.js`: a
   board on a battery, a sensor, a small display), one's own parts, or Claude.
3. **A part that is missing**: the library offers to make it from its size and its pins
   (`js/standin-plan.js`). It is saved in the project (`library`), and replaced by the
   real part, connections kept (`swapPart`), once the library has it.
4. **Blueprint, Bench, Build** in the top bar, in the order of the work. The perfboard is
   not a place: it is a thing of the project that one opens (its row, the blueprint,
   `B`), so that there can be several one day (issue #9).
5. **The next step** is the one red button of the overview (`js/steps.js`, `nextStep`), down to
   **Build it** when Check finds nothing. The light of the Build tab says the same.
6. **Claude**, at the top right (`js/claude.js`): the interface writes the request and opens
   Claude Code on the project through its `claude-cli://` link (typed, not sent). Claude
   then works in the open page through `dryfit.py --ink`. dryfit itself has no key, no
   account and calls no service.

## Next: 3D design (to do)

Until now a build is its electronics. The case, and what holds things in it, will be
3D printed:

- a case around the build, and supports for the boards (perfboard, modules without
  holes, the cell), made in dryfit rather than drawn as see-through volumes;
- the openings come out of the parts that go through (`through`), at the right place and
  with some play, not as a list of holes to cut;
- files to print, and the assemble step of the guide written from them: what to
  print, inserts and screws, what goes in first.

## Approaches considered

**Groups**

| | For | Against |
|---|---|---|
| **A list of members, positions unchanged** (chosen) | no format change, the baseline holds, volumes can be members | a group is redefined in each new variant that does not start from a copy |
| Nested positions (a member is placed relative to its group) | what CAD tools do; a group could be reused | every script, variant, collision test and cable end has to change |
| Groups in the project, shared by every variant | defined once | volumes belong to a variant and could not be members |

**Connections**

| | For | Against |
|---|---|---|
| **Pin to pin on a 2D sheet, the rest automatic** (chosen by Léo) | readable, fast, prints as a wiring diagram; one place for every connection | a second view to keep in step with the scene |
| Pin to pin in the 3D scene | nothing to switch to | small pins, hidden behind parts; crowded past ten wires |
| Every wire drawn hole by hole | the drawing is the soldering plan | slow for a first idea |
| Nets only | the least work | what is drawn is not what gets soldered |

**The perfboard**

| | For | Against |
|---|---|---|
| **Opens like a group, keeps its own data** (chosen) | one gesture to learn, `items` and `nets` stay valid | two kinds of content in the code |
| Its blocks become ordinary parts placed on a grid | one model, several boards at once | rewrites the board, the format and the migrations before anything is gained |

## Checks

Each stage ends with: the baseline at 0 differences, the example and the
no-board project without console errors, and the same small build made twice,
once by hand and once with `window.ink`, giving the same `dryfit.json`. Stage 3
ends with the example's perfboard rebuilt by hand from an empty project.
