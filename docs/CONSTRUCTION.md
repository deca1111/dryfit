# Building by hand

Design of the construction tools: wiring, selecting several things, groups and
the perfboard bench. Status (2026-12-21): stages 1 and 2 are built, 3 and 4 are not.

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

## What the interface is missing

| `window.ink` | In the interface today | Stage |
|---|---|---|
| `add`, `removePart`, `set` (options), `shape`, `sim`, `save`, `undo` | yes | |
| `cables` | yes (Wiring section) | |
| `connect`, `disconnect`, `connections` | yes (the wiring sheet) | 1, done |
| `wire`, `unwire` (one cable, its kind and colour) | made by the sheet; no way to change the kind or the colour | 3 |
| `move`, `turn` | yes: the handle, or typed values | 2, done |
| `select`, `group`, `ungroup`, `open`, `duplicate` | yes | 2, done |
| `board`: size and mounting | yes; not the real size in mm nor the standoffs | 3 |
| `block` | dragging a block works, nothing says so | 3 |
| board items and nets | the connectors and their nets follow the sheet; modules and passives by hand in `dryfit.json` | 3 |
| `collisions`, `fits` | no | 4 |
| `section`, `measure`, `view` (front, left…) | no (3D and Top only) | 4 |
| `run` (enclosure scripts) | no | 4 |

Each stage adds the missing calls to `window.ink` as well, so both stay level.

## Stage 1: undo, and the wiring sheet (built)

**Undo.** A step of the history holds the scene and the project (`parts`,
`wires`, board items and nets), and going back writes `dryfit.json` again. So
adding or removing a part or a connection is undone like a move, and removing a
part no longer asks first.

**The sheet.** An A4 drawing of the connections lies on the desk behind the mat,
always visible, drawn again when the wiring changes. `W`, a click on it, or the
Wiring button brings the camera to rest straight above it; Esc goes back to
where the camera was.

- Click a pin, then the pin it goes to (or drag from one to the other).
- Click a line or a symbol to see what it connects and to remove it: the whole
  connection when it has two pins, one pin at a time when more meet there (the
  ground). Delete works too.
- Drag a block to move it; Tidy up lays the sheet out again.
- Blueprint on screen by default, or paper. Print always gives the paper
  version, one A4 page (which also makes the PDF).
- At the bottom: the cables with what to buy, and what is not connected or
  cannot reach.

**What follows by itself.** The sheet knows only pins. `js/wiring.js` reads the
pin-to-pin connections out of the cables, the connectors of the board and its
nets, and writes them back: a new part gets a connector near the pins it is tied
to, a cable, and wires under the board; they go when they are no longer used.
Black for the ground, red for power, a free colour otherwise. A supply straight
to the ground is refused.

**Data.** Only the place of the blocks on the sheet is new, in `dryfit.json`,
once one was moved or a connection was edited:

```json
"sheet": { "blocks": { "button": { "at": [242, 116] } } }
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
  parts, volumes and other groups, and shows as a branch of the Parts tree.
- A click on a member selects the whole group; a click in the Parts tree selects
  the member alone, and "Take it out" is there. A thing is in one group at most.
- While running, groups do not count: a click uses the part itself.

**Opening** (the same view for a group and for the perfboard)

- A double-click hides the rest of the scene, as Underside does, and the camera
  frames the group. The top of the scene shows `Weather station › Lid`; Esc or
  a click on a name goes back out, and the camera returns to where it was.
- Inside, a click selects a single member; a part added from the library or a
  new volume joins the group.
- Opening is a way to look: it is not saved, and changes nothing by itself. The
  checks (`collisions`, `fits`, `cables`) still see the whole scene. Run and the
  wiring sheet close it.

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

## Stage 3: the perfboard bench

Opening the perfboard gives a bench of its own: the board flat, seen from
above, with Underside to turn it over.

- **Placing.** Blocks move from hole to hole, as they already do. The library
  shows what can go on a board: modules that have a `footprint`, pin headers,
  solder pads, resistors, capacitors. R turns a block a quarter turn.
- **Connecting.** From hole to hole, as on the sheet. A connection between two
  pins of the board is a wire underneath. The sheet shows it too.
- **Cables** from the board to a part: kind and colour in the inspector.
- **The wires underneath** are automatic: each net is chained from pin to
  nearest pin. Moving an end, or drawing a wire yourself, sets that net by
  hand: its wires stay as drawn until *Back to automatic*. A net that is not
  fully joined is a warning, and so is a wire that joins two nets.
- Board size in holes or mm, and standoffs, in the inspector.

**Data.** What is connected (`nets`) stays in the project; wires drawn by hand
go to the variant's `board`, as pairs of holes:

```json
"runs": { "gnd": [["power.GND", "esp.GND"], ["esp.GND", [12, 4]]] }
```

Pin headers, pads and passives become entries of the library that can only go
on a board. A project without a board can add one from the library, which ends
"Cannot be added from here". Only the ESP32 has a `footprint` today: the sensor
and the charger need one, measured on the real modules.

API: `ink.board({ items })` also adds and removes items, `ink.net(name, pins)`,
`ink.runs(net, pairs | null)`.

## Stage 4: checking without an agent

- **Check** button: collisions (red zones in the scene) and what does not fit
  in the enclosure, as a list; a click shows the culprit.
- Section view with a slider, a measuring tool between two points, and the
  front / left / right / back views.
- Enclosures: the scripts of `enclosures/`, with their arguments as fields.

## Later

**Cable paths by hand.** A cable is routed automatically; making it go through
chosen points in 3D is slow to do with a mouse and rarely needed. If it is: the
points go in the variant, since they depend on where the parts are, and the
router leaves that cable alone.

Several perfboards in one project: the code assumes one (`BOARD_ID`), and
stages 1 to 3 do not need more.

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
