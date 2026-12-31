# dryfit

**Dry-fit your hardware with an AI agent before you print or solder.**

dryfit is a local 3D workbench that runs in the browser. You lay out real,
off-the-shelf parts (dev boards, battery holders, chargers, perfboards,
switches, cables) at real size on a cutting mat, draw the enclosure around
them, and the tool tells you whether everything fits.

<p align="center">
  <img src="docs/images/workspace.png" alt="The dryfit workspace: the parts tree on the left, an ESP32-C3 weather station in a bevelled enclosure in the middle, the overview with sizes and warnings on the right" width="900">
</p>

- **Real parts at real size**, from a library modelled from the real modules
  (photos with a ruler, datasheets): pins, options as sold (a header you
  solder yourself, a cell in its holder).
- **Fit checks**: one button lists what goes wrong (collisions, the shell, the
  cables, pins left out) and shows it; section view, measuring tape.
- **Cables**: routed automatically inside the enclosure, with their real
  length, the Dupont cable to buy and the room in front of each plug.
- **A place to start**: a new project opens on an empty blueprint, with circuits
  that work to begin from, the library, or Claude to propose something.
- **Any part**: one that is not in the library is made in a minute from its size
  and its pins (a stand-in), and replaced by the real model later.
- **Blueprint**: an A4 page lying on the desk. Drop parts on it, click a pin,
  then the pin it goes to; the cables, connectors and perfboard wires follow in 3D. Zoom
  in (the wheel) when the drawing gets dense. It prints as a wiring diagram.
- **Groups**: pick several parts and volumes (Shift+click, or a rectangle),
  move and turn them together, name them, and open a group alone on screen to
  work inside.
- **Perfboard bench**: place modules, headers, resistors and capacitors from
  hole to hole, draw the wires underneath or leave them automatic, turn the
  board over to see what to solder.
- **Build guide**: once it is designed, a page that walks you through making it:
  what to gather, what goes in which hole, each wire to cut and solder (the
  board already mirrored), the cables, what to test with a multimeter before
  the battery goes in, then the assembly. Tick as you go, or print it on A4.
- **Enclosure scripts**: parametric volumes (extruded profiles, bosses,
  rails, holes) written in a few lines of JavaScript, with their dimensions as
  fields in the interface.
- **Simulation**: the battery, the chargers, the switches, the sensors and a
  stand-in for your firmware run against a clock, to estimate the battery
  life and see the screen update.
- **In English or French**, from the language of your browser.
- **Made for AI agents**: everything the UI does is reachable from
  `window.ink`, so an agent (Claude, for instance) can drive the scene while
  you watch it live in your own browser and give directions. The **Claude**
  button writes the request and opens Claude Code on your project.

## Quick start

You need Python 3 and a recent desktop browser. Three.js loads from a CDN,
so the first start needs internet access.

```
git clone https://github.com/deca1111/dryfit
cd dryfit
python dryfit.py
```

The browser opens on the home screen. Open the **Weather station** example,
or create a project: pick a folder anywhere on disk (usually in the repo of
the hardware it describes) and dryfit writes its skeleton there.

```
python dryfit.py path/to/my-build   # straight into a project; a new or empty folder becomes one
python dryfit.py --port 8200 --no-browser
```

To keep your changes to an example, use **Save a copy as…** in the project
menu first.

## Using it

A build usually goes: gather the parts, connect them, lay out the perfboard,
draw the enclosure, check, run, then build it for real. The overview on the right follows these steps
and leads to each, with the next one as its red button; the tabs at the top follow the
same order: **Blueprint** (what connects to what), **Bench** (where it all goes)
and **Build** (making it for real; its light is green once Check finds nothing).

- **Building** (the bench is off): drag parts on the mat (or off it, onto
  the desk), click one for its 3D handle (T move, R rotate, L its own axes)
  and its inspector on the right: its options, its simulation settings (the
  mug's drink, the USB cable…), turn and remove, the details folded under
  *About*. The left panel lists the scene: parts, groups and volumes, with the
  cables (what to buy, what fails) folded below. **Add** (or A) opens the
  library: drag a part onto the mat, or draw a volume. **Blueprint** (or W): click two pins to
  connect them, a line to remove it. **Open** beside the perfboard (in the list, on
  the blueprint, or B): drag the blocks, draw the wires, F turns the board over. **Check** (or K)
  lists what goes wrong, and how many things on its button.
- **A part that is not there**: **New part** in the library, its size, its pins. The
  stand-in is saved in your project; select it to change it or to replace it with
  a part of the library, connections kept.
- **Build** (or G): the build guide, one thing at a
  time on screen, Enter ticks it and shows the next, F turns the board over.
  The ticks stay in your browser; if the design changes afterwards, the guide says which
  wires to take off. **Print** makes the paper version, with the board at 1:1
  and the blueprint as last page.
- **Several things**: Shift+click, or Shift+drag around them; Ctrl+G makes
  them a group, a double-click opens it alone on screen, Esc goes back out.
  Ctrl+D duplicates, Delete removes.
- **Run** (when the project has a simulation): the bench is powered (a green
  glow runs around it), the clock and the firmware stub run, click a switch
  or a button to use it (it clicks, a buzzer sounds; **Show** mutes them); the left panel shows what each part does, and the
  alarm clock on the desk follows the simulated time. **Stop** goes back to
  building.
- **View** and **Show**, at the bottom: where you look from, and what is drawn
  (names, cables, objects, the wiring under the board).
- **Variants**: save versions of the build from the top bar and switch between
  them, each with its own parts, connections and layout; the
  button beside Save goes back to the saved version;
  Ctrl+Z undoes anything, added and removed parts and connections included.
- Press **?** for the controls.

A project is a folder:

```
my-build/
├─ dryfit.json      the parts, the perfboard and its nets, the wires
├─ variants/        saved versions: parts, connections and layout
├─ enclosures/      parametric enclosure scripts
├─ AGENTS.md        leads an AI agent to dryfit (CLAUDE.md points to it)
└─ firmware/stub.js optional: plays the firmware in the simulation
```

## With an AI agent

The **Claude** button, at the top right, is the short way: say what you want (or
take one of its suggestions), and it opens a terminal with Claude Code, on your
project, with the request typed in. You press Enter, and you see the result
in the page. **Copy** gives the same request to another agent.

Any agent starts with one command, which prints what dryfit can do, how the
project stands and what to do next:

```
python dryfit.py --welcome --project path/to/my-build
```

It then runs code in the open page from the terminal (`python dryfit.py --ink
"ink.status()"`) or from a browser it controls: `window.ink` places parts, draws
volumes, checks collisions and cables, runs enclosure scripts, saves variants.
`--welcome cables`, or `ink.help('cables')` in the page, gives the details of a
topic; it all comes from [docs/agent.md](docs/agent.md). A new project gets an
`AGENTS.md` and a `CLAUDE.md` that lead there. If the project sits deeper in a repo,
say so in the `AGENTS.md` or `CLAUDE.md` at its top: `--welcome` prints the line to
add. Every browser open on the server shares the scene, so you see what the agent does
as it does it.

```js
await ink.run('enclosures/compact-cube.js', { D: 53, H: 52 })
ink.collisions()            // what goes into what, in mm
ink.cables().filter((c) => !c.ok)
```

## The parts library

| Category | Parts |
|---|---|
| Boards | ESP32-C3 Super Mini, ESP32-CAM (AI-Thinker), ESP32 DevKit 38 pins on a screw terminal breakout |
| Displays | WeAct 2.9" e-paper module (black / white / red), LCD 16×2 with I2C backpack, 4-digit LED display 0.56", square indicator light 13 mm, 5 mm LED |
| Sensors | AHT20 + BMP280 module, MPU-6050 module (GY-521), OV2640 camera module |
| Power | TP4056 USB-C charger, mini TP4056 USB-C charger, 5 V boost converter, 18650 holder, 18650 cell, LiPo cell 801350, XL6019 adjustable boost converter, mini 5 V buck converter, inline fuse holder |
| Switches | KCD11 rocker switch, oval rocker switch with LED, PBS-110 push button, 40 mm emergency stop, 22 mm key switch, 33 mm square push button, ON-OFF toggle switch, DPDT ON-OFF-ON toggle switch, KY-040 rotary encoder |
| Prototyping | perfboard (any size) |
| Components (on a perfboard) | pin header, solder pads, resistor, ceramic capacitor |
| Components (loose) | relay module, 4-channel level shifter, 74HC595, 12 mm buzzer, TO-92 transistor (also on a perfboard) |
| Reference | a mug, for scale |

Missing a part? [CONTRIBUTING.md](CONTRIBUTING.md) walks through adding one.

## Status

Early, and used for real: it started as the assembly simulator of
[inkstation](https://github.com/deca1111/inkstation), an ESP32-C3 e-paper
weather station, whose dryfit project now lives in
[its own repo](https://github.com/deca1111/inkstation/tree/main/hardware/dryfit).
It is meant for other builds too (model rockets, other electronics).
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it is built; the
[issues](https://github.com/deca1111/dryfit/issues) list what comes next
(importing STEP / STL models, keep-out zones, running the real firmware…).

## License

[MIT](LICENSE). The recordings of [`sounds/`](sounds/README.md) are CC0 (public domain); that page says where each one comes from.
