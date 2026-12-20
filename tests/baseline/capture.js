// Numerical snapshot of every saved config, used as a regression baseline
// during the migration (see docs/ARCHITECTURE.md, step 0).
//
//   const snap = await ink.run('tests/baseline/capture.js')
//
// For each config listed in configs/index.json it loads the config, routes the
// cables and records part positions and sizes, collisions, fits and cables.
// Texts are reduced to the numbers they contain, so that translating the UI
// or the API messages does not break the comparison. The scene that was open
// before is restored at the end.
//
// Warning: loading configs goes through the live sync, so every browser open
// on the scene follows along while this runs.

const INDEX = args.index || 'configs/index.json';
const DIR = args.dir || 'configs/';

const nums = (s) => (String(s ?? '').match(/-?\d+(?:[.,]\d+)?/g) || []).map((n) => Number(n.replace(',', '.')));
const settle = () => new Promise((r) => setTimeout(r, 400)); // debounced cable refresh in the page

function snapshot() {
  const st = ink.state();
  ink.route();
  const parts = Object.fromEntries(st.parts.map((p) => [p.id, { p: p.p, r: p.r, size: p.size }]));
  const shapes = Object.fromEntries(st.shapes.map((s) => [s.id, { type: s.type, p: s.p, r: s.r, dims: s.dims, size: s.size }]));
  const collide = (opts) => ink.collisions({ show: false, ...opts })
    .map((h) => ({ pair: [h.a, h.b].sort().join('|'), depth: h.depth, contacts: h.contacts }))
    .sort((a, b) => a.pair.localeCompare(b.pair));
  const shells = ink.three.comps;
  const fits = {};
  for (const s of st.shapes) {
    if (!(shells[s.id]?.shape?.wall > 0)) continue;
    fits[s.id] = Object.fromEntries(ink.fits(s.id).map((f) => [f.id, { fits: f.fits, outside: nums(f.outside)[0] ?? 0 }]));
  }
  const cables = ink.cables().map((c) => ({
    name: c.cable, // informative only: compared by position in the list
    ok: !!c.ok,
    length: nums(c.longueur ?? c.length)[0],
    buy: nums(c.acheter ?? c.couper ?? c.buy ?? c.cut),
    // "<part name> : 26.9 / 20 mm ✓ (blocked by <part>)": only the numbers after the name
    room: (c.degagement ?? c.room ?? []).map((r) => nums(String(r).replace(/\(.*\)/, '').split(':').pop())),
    problems: (c.problemes ?? c.problems ?? []).length,
  }));
  return {
    electronics: st.electronics.size,
    board: st.board,
    parts,
    shapes,
    collisions: collide({}),
    collisionsWithShapes: collide({ shapes: true }),
    fits,
    cables,
  };
}

const before = ink.config();
const index = await (await fetch(INDEX, { cache: 'no-store' })).json();
const out = { capturedAt: new Date().toISOString().slice(0, 10), configs: {} };
try {
  for (const entry of index) {
    const cfg = await (await fetch(DIR + entry.file, { cache: 'no-store' })).json();
    ink.load(cfg);
    await settle();
    out.configs[entry.file] = snapshot();
  }
} finally {
  ink.load(before);
  await settle();
}
globalThis.__dryfitSnapshot = out;
return out;
