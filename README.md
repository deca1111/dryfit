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
python serve.py
```

Then open http://localhost:8123. The server uses the Python standard library
only. It keeps every browser open on it in sync, live, and lets "Enregistrer"
write layouts (variants) straight into `projects/inkstation/variants/`.

Another project below this folder opens with
`http://localhost:8123/?project=tests/projects/no-board`.

In the page, type `ink.help()` in the browser console for the API. An enclosure
script runs with:

```js
await ink.run('projects/inkstation/enclosures/compact-cube.js', { D: 53, H: 52 })
```

## Status

Early. Parts live in a library (`parts/`), the inkstation build is a project
(`projects/inkstation/`: parts, wires, variants, enclosure scripts), but the
engine still carries the inkstation simulation (run only for that project)
and opens projects from below its own folder only. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for where it
is going. The interface
text is in French for now.

## License

[MIT](LICENSE)
