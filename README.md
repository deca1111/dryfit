# dryfit

**Dry-fit your hardware with an AI agent before you print or solder.**

dryfit is a local 3D workbench that runs in the browser. You lay out real,
off-the-shelf parts (dev boards, battery holders, chargers, perfboards,
switches, cables) at real size inside an enclosure you are designing, and the
tool tells you whether everything fits:

- collisions between parts and walls, "does it fit" checks, dimension lines,
  section views;
- automatic cable routing inside the enclosure, with real lengths, the Dupont
  length to buy and the free room in front of each plug;
- parametric enclosure scripts (extruded profiles, bosses, holes, rails);
- a scripting API, `window.ink`, so an AI agent (Claude) can drive the scene
  while you watch live in your own browser and give directions.

It started as the assembly simulator of
[inkstation](https://github.com/deca1111/inkstation) (an ESP32-C3 e-paper
weather station) and is being turned into a general tool for other builds
(model rockets, other electronics). The history of that simulator is kept here.

## Run it

```
python dryfit.py                   # the home screen: new, open, recent projects, parts library
python dryfit.py path/to/my-build  # any project folder; a new or empty one becomes a project
```

It opens http://localhost:8123 in your browser (`--port`, `--no-browser`):
the home screen (new project, open, recent projects, examples, the parts
library), or straight the workspace of the folder given. The server uses the
Python standard library only. It keeps every browser open on it in sync, live,
and writes layouts (variants) and the project file straight into the project
folder.

A project folder holds `dryfit.json` (parts and wires), `variants/` (saved
layouts), `enclosures/` (parametric scripts) and `firmware/`.

In the page, type `ink.help()` in the browser console for the API. An enclosure
script of the project runs with:

```js
await ink.run('enclosures/compact-cube.js', { D: 53, H: 52 })
```

## Status

Early. Parts live in a library (`parts/`). The inkstation build is a dryfit
project in its own repo
([`inkstation/hardware/dryfit`](https://github.com/deca1111/inkstation/tree/main/hardware/dryfit):
parts, wires, variants, enclosure scripts, and a firmware stub that plays its
wake cycle against the parts' simulated behaviours); a frozen copy of it in
`tests/projects/inkstation/` feeds the regression tests. An example project
comes with the first public release.
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for where it
is going.

## License

[MIT](LICENSE)
