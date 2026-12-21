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
- **Fit checks**: collisions between parts and walls, "does it fit in this
  shell", dimension lines, section views.
- **Cables**: routed automatically inside the enclosure, with their real
  length, the Dupont cable to buy and the room in front of each plug.
- **Wiring sheet**: an A4 blueprint lying on the desk. Click a pin, then the
  pin it goes to; the cables, connectors and perfboard wires follow in 3D. It
  prints as a wiring diagram.
- **Groups**: pick several parts and volumes (Shift+click, or a rectangle),
  move and turn them together, name them, and open a group alone on screen to
  work inside.
- **Perfboard layout**: move the modules from hole to hole, swap straight
  Dupont, right-angle headers or soldered wires, see the wiring underneath.
- **Enclosure scripts**: parametric volumes (extruded profiles, bosses,
  rails, holes) written in a few lines of JavaScript.
- **Simulation**: the battery, the chargers, the switches, the sensors and a
  stand-in for your firmware run against a clock, to estimate the battery
  life and see the screen update.
- **Made for AI agents**: everything the UI does is reachable from
  `window.ink`, so an agent (Claude, for instance) can drive the scene while
  you watch it live in your own browser and give directions.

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

- **Building** (the bench is off): drag parts on the mat (or off it, onto
  the desk), click one for its 3D handle (T move, R rotate, L its own axes)
  and its inspector on the right: its options, its simulation settings (the
  mug's drink, the USB cable…), turn and remove, the details folded under
  *About*. The left panel lists the project's parts, its wiring (with what to
  buy and what fails) and its volumes; **Add a part** (or A) opens the
  library: drag a part onto the mat. **Wiring** (or W) goes over to the wiring
  sheet: click two pins to connect them, a line to remove it.
- **Several things**: Shift+click, or Shift+drag around them; Ctrl+G makes
  them a group, a double-click opens it alone on screen, Esc goes back out.
  Ctrl+D duplicates, Delete removes.
- **Run** (when the project has a simulation): the bench is powered (a green
  glow runs around it), the clock and the firmware stub run, click a switch
  or a button to use it; the left panel shows what each part does, and the
  alarm clock on the desk follows the simulated time. **Stop** goes back to
  building.
- **Variants**: save layouts from the top bar and switch between them;
  Ctrl+Z undoes anything, added and removed parts and connections included.
- Press **?** for the controls.

A project is a folder:

```
my-build/
├─ dryfit.json      the parts, the perfboard and its nets, the wires
├─ variants/        saved layouts
├─ enclosures/      parametric enclosure scripts
└─ firmware/stub.js optional: plays the firmware in the simulation
```

## With an AI agent

Point your agent to [docs/agent.md](docs/agent.md): how to start dryfit on a
project, open it in a browser it controls, and use `window.ink` (place parts,
draw volumes, check collisions and cables, run enclosure scripts, save
variants). In the page, `ink.help()` lists the whole API. Every browser open
on the server shares the scene, so you see what the agent does as it does it.

```js
await ink.run('enclosures/compact-cube.js', { D: 53, H: 52 })
ink.collisions()            // what goes into what, in mm
ink.cables().filter((c) => !c.ok)
```

## The parts library

| Category | Parts |
|---|---|
| Boards | ESP32-C3 Super Mini |
| Displays | WeAct 2.9" e-paper module (black / white / red) |
| Sensors | AHT20 + BMP280 module |
| Power | TP4056 USB-C charger, 18650 holder, 18650 cell |
| Switches | KCD11 rocker switch, PBS-110 push button |
| Prototyping | perfboard (any size, with its modules, headers, passives and nets) |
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

[MIT](LICENSE)
