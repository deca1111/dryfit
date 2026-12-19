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
write layouts straight into `configs/`.

In the page, type `ink.help()` in the browser console for the API. A design
script runs with:

```js
await ink.run('designs/cube-compact.js', { D: 53, H: 52 })
```

## Status

Early. The engine still contains the inkstation parts, wiring and e-paper
simulation; the next step is to split it into a generic engine, a parts
library and per-project folders (see [CLAUDE.md](CLAUDE.md)). The interface
text is in French for now.

## License

[MIT](LICENSE)
