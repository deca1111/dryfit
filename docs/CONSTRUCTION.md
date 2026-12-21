# Building by hand

Design of the construction tools: selecting several things, groups, wiring and
the perfboard bench. Status: **proposed** (2026-12-21), nothing built yet.

## Why

dryfit was driven by an AI agent first, and the interface followed. Today a
person alone can place parts, but cannot connect them, cannot change what is on
the perfboard, and cannot even ask whether the build fits.

**The rule from now on: what `window.ink` can do to a project, a person can do
in the interface.** An agent makes some things faster; dryfit must stay fully
usable without one.

Goals:

- design a project from an empty folder to a wired, checked build, by hand;
- connections are automatic by default (path, colour, kind of cable), and each
  of these can be changed by hand, one connection at a time;
- one way to work on a set of things: open it, alone on screen, change what is
  inside, close it.

Not goals: a schematic editor, a PCB layout tool, copper tracks. Printable
build documents come after ([issue #8](https://github.com/deca1111/dryfit/issues/8)).

It fails if hand wiring is slower than writing `dryfit.json`, or if an automatic
path overwrites one that was set by hand.

## What the interface is missing

| `window.ink` | In the interface today | Stage |
|---|---|---|
| `add`, `removePart`, `set` (options), `shape`, `sim`, `save`, `undo` | yes | |
| `cables` | yes (Wiring section) | |
| `move`, `turn` | with the handle; no typed values for a part | 1 |
| `select` | one thing at a time | 1 |
| `wire`, `unwire` | no | 2 |
| `board`: size and mounting | yes; not the real size in mm nor the standoffs | 3 |
| `block` | dragging a block works, nothing says so | 3 |
| board items and nets | no (nor in the API: `dryfit.json` by hand) | 3 |
| `collisions`, `fits` | no | 4 |
| `section`, `measure`, `view` (front, left…) | no (3D and Top only) | 4 |
| `run` (enclosure scripts) | no | 4 |

Each stage adds the missing calls to `window.ink` as well, so both stay level.

**Undo.** The history holds the scene only (`getConfig`): adding or removing a
part or a cable is not undone by Ctrl+Z. Before anything is wired by hand, a
history entry must hold the project too (`parts`, `wires`, board items and
nets), and going back writes `dryfit.json` again. This is the first job of
stage 1.

## Stage 1: several things at once, and groups

**Selecting**

- Shift+click adds or removes a thing, in the scene and in the lists on the left.
- Shift+drag on empty space draws a selection rectangle (a plain drag still orbits).
- Every selected thing has its brackets; the handle sits at their common centre
  and moves or turns them together.
- The inspector says "3 parts" and offers what applies to all: Group, Turn,
  Duplicate, Remove. For a single part it also gets typed X, Y, Z and angles.

**Groups**

- Group (Ctrl+G) and Ungroup (Ctrl+Shift+G). A group has a name, can hold
  parts, volumes and other groups, and shows as a branch of the Parts tree.
- A click on a member selects the whole group. A double-click opens the group.

**Opening** (the same view for a group and for the perfboard)

- The rest of the scene is hidden, as Underside does now, and the camera
  frames the group. The top of the scene shows `Weather station › Lid`; Esc or
  a click on the first name closes it.
- Inside, a click selects a single member, and a part added from the library
  joins the group.
- Opening is a way to look: it is not saved, and changes nothing by itself.

**Data.** Groups are part of a variant, beside the poses:

```json
"groups": [{ "id": "lid", "name": "Lid", "members": ["screen", "button", "shape4"] }]
```

Members keep their own position in the scene, so existing variants, scripts,
collisions and the baseline do not change. API: `ink.select([ids])`,
`ink.group(name, ids)`, `ink.ungroup(id)`, `ink.open(id)`, and `move` / `turn`
take a group.

## Stage 2: connecting

**Making a connection**

- The Wire tool (`W`) shows every free pin as a dot, with its name on hover.
  Click a pin, then another: the connection is made. Esc stops.
- A cable follows the pointer meanwhile. Pins that make no sense are dimmed,
  and a power pin going to ground asks first (from the pins' `role`).
- Everything else is chosen for you: black for ground, red for power, the next
  free colour otherwise; Dupont when both ends take a plug, else soldered; the
  path from the existing router.

**Changing one.** Clicking a cable opens it in the inspector: name, colour,
kind, both ends (each can be plugged elsewhere), length, Remove.

**Its path** is *Automatic* or *By hand*. Dragging a cable adds a point it must
go through, and makes the path *By hand*; points can be moved and removed;
*Back to automatic* clears them. The router never touches a path set by hand;
the checks (length, room, collisions) still apply to it.

**Data.** The connection is in the project (`wires`), its path in the variant,
since it depends on where the parts are:

```json
"paths": { "tp.OUT+>switch.1": [[-20, 12, 4], [-28, 18, 6]] }
```

A cable is named by its `id`, else by its two ends. API: `ink.wire`,
`ink.unwire` as today, plus `ink.rewire(which, {from, to, kind, color, label})`
and `ink.path(which, points | null)`.

## Stage 3: the perfboard bench

Opening the perfboard gives a bench of its own: the board flat, seen from
above, with Underside to turn it over.

- **Placing.** Blocks move from hole to hole, as they already do. The library
  shows what can go on a board: modules that have a `footprint`, pin headers,
  solder pads, resistors, capacitors. R turns a block a quarter turn.
- **Connecting.** The same Wire tool, from hole to hole. A connection between
  two pins of the board is a wire underneath.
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
| **Pin to pin, automatic path that can be taken over** (chosen by Léo) | fast, and exact where it matters | two states to keep apart, shown clearly |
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
