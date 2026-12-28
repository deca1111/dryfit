// What sits where on a perfboard, in holes, and the wires underneath: the logic
// of the board, without any geometry. No scene and no page: it runs in Node too
// (tests/perfboard.test.mjs). The formats are described at the top of model.js.
import { tr, listText } from '../../../js/i18n.js';

// ---------------------------------------------------------------- items
// An item turns by quarter turns, clockwise seen from above: a hole (i, j) of a
// w × h item, then its size.
export function turned([i, j], w, h, rot = 0) {
  for (let k = 0; k < ((rot % 4) + 4) % 4; k++) { [i, j] = [h - 1 - j, i]; [w, h] = [h, w]; }
  return [i, j];
}

// Which face of a module looks up, when its footprint lets you choose:
// footprint.faces = [[value, text], …], the first one by default. 'over': the
// model is turned over, about its x axis.
export const faceOf = (fp, place) => place?.face ?? fp.faces?.[0][0] ?? 'flat';

// How a module is mounted. A component on its own legs (footprint.legs: an LED, a
// chip) goes straight in the holes, whatever the layout says.
export const mountOf = (fp, place) => (fp.legs ? 'solder' : place?.mount || 'socket');

// How far to raise the model of a module so that it rests on what holds it.
// seatMm: the height, in the model, of the lower and upper faces of its PCB;
// flushMm: of what touches the board when it lies flat on it. They come from the
// footprint, or from the model itself when an option moves its PCB (a header it
// stands on).
export function seatOf(fp, built, { over = false, flush = false } = {}) {
  const [seat, high] = built.seatMm || fp.body.seatMm || [0, 0];
  if (over) return high;
  return -(flush ? built.flushMm ?? fp.body.flushMm ?? seat : seat) + 0; // + 0: no -0
}

// Size in holes and every named pin → hole offset, for each item, turned as the
// layout says.
export function describeItems(items, lib, layout = null) {
  const out = {};
  for (const [id, it] of Object.entries(items)) {
    let size, pins = {}, over = false;
    if (it.kind === 'module') {
      const fp = lib.meta(it.part).footprint;
      if (!fp) throw new Error(`perfboard: part ${it.part} has no footprint in its part.json`);
      size = fp.size;
      for (const row of fp.rows) row.pins.forEach((p, k) => {
        pins[p] = row.dir === 'z' ? [row.at[0], row.at[1] + k] : [row.at[0] + k, row.at[1]];
      });
      // a header can be soldered on either face: turned over, the rows are mirrored
      over = faceOf(fp, layout?.items?.[id]) === 'over';
      if (over) for (const p of Object.keys(pins)) pins[p] = [pins[p][0], size[1] - 1 - pins[p][1]];
    } else if (it.kind === 'header') {
      const n = it.pins.length;
      size = it.dir === 'z' ? [1, n] : [n, 1];
      it.pins.forEach((p, k) => { pins[p] = it.dir === 'z' ? [0, k] : [k, 0]; });
    } else if (it.kind === 'passives' || it.kind === 'pads') {
      pins = { ...it.pins };
      const offs = Object.values(pins);
      size = it.size || [Math.max(...offs.map((o) => o[0])) + 1, Math.max(...offs.map((o) => o[1])) + 1];
    } else throw new Error(`perfboard: item ${id} has an unknown kind: ${it.kind}`);
    const rot = (((layout?.items?.[id]?.rot || 0) % 4) + 4) % 4, odd = rot % 2 === 1;
    if (rot) for (const p of Object.keys(pins)) pins[p] = turned(pins[p], ...size, rot);
    const dir = it.kind === 'header' ? ((it.dir === 'z') !== odd ? 'z' : 'x') : it.dir;
    out[id] = { ...it, dir, rot, over, size, w: size[odd ? 1 : 0], h: size[odd ? 0 : 1], pinOffsets: pins };
  }
  return out;
}

// Every named pin on the board → its hole [i, j].
export function pinHoles(l, info) {
  const H = {};
  for (const [id, it] of Object.entries(info)) {
    const at = l.items?.[id]?.at;
    if (!at) continue;
    for (const [p, [di, dj]] of Object.entries(it.pinOffsets)) H[`${id}.${p}`] = [at[0] + di, at[1] + dj];
  }
  return H;
}

// ---------------------------------------------------------------- the wires underneath
// A net is joined automatically, from pin to nearest pin, until a wire is drawn
// by hand on one of its pins: from then on, only what is drawn. The wires drawn
// by hand are the layout's `runs`: [[end, end], …], an end being a pin
// ('esp.GND') or a bare hole ([col, row]), where a wire can turn.
const keyOf = (h) => h.join(',');
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

export function chainOf(pins, H) {
  const left = pins.filter((p) => H[p]);
  if (!left.length) return [];
  const chain = [left.shift()];
  while (left.length) {
    const last = H[chain.at(-1)];
    let best = 0, bd = Infinity;
    left.forEach((p, k) => { const d = dist(H[p], last); if (d < bd) { bd = d; best = k; } });
    chain.push(left.splice(best, 1)[0]);
  }
  return chain;
}
function sets() {
  const up = new Map();
  const find = (k) => { if (!up.has(k)) up.set(k, k); while (up.get(k) !== k) k = up.get(k); return k; };
  return { find, join: (a, b) => up.set(find(a), find(b)) };
}

// → { wires: [{ net (index in nets, or null), a, b (ends), ha, hb (holes), hand, run (index in runs) }],
//     hand: Set of the nets wired by hand,
//     issues: [{ kind: 'open'|'short'|'stray', net, text, pins? }] }
export function wiresUnder(l, H, nets) {
  const holeOf = (end) => (Array.isArray(end) ? end : H[end]);
  const runs = (l.runs || []).map(([a, b], run) => ({ a, b, ha: holeOf(a), hb: holeOf(b), run })).filter((r) => r.ha && r.hb);
  const S = sets();
  for (const r of runs) S.join(keyOf(r.ha), keyOf(r.hb));
  const touched = new Set(runs.flatMap((r) => [keyOf(r.ha), keyOf(r.hb)]));
  const wires = [], hand = new Set(), issues = [];
  const groups = new Map(); // what the hand-drawn wires join → the nets in it
  nets.forEach((n, i) => {
    const pins = n.pins.filter((p) => H[p]);
    if (!pins.some((p) => touched.has(keyOf(H[p])))) return;
    hand.add(i);
    const roots = new Map();
    for (const p of pins) {
      const r = S.find(keyOf(H[p]));
      if (!roots.has(r)) roots.set(r, []);
      roots.get(r).push(p);
      if (!groups.has(r)) groups.set(r, new Set());
      groups.get(r).add(i);
    }
    if (roots.size > 1) {
      const most = [...roots.values()].sort((a, b) => b.length - a.length)[0];
      const out = pins.filter((p) => !most.includes(p));
      issues.push({ kind: 'open', net: i, pins: out, text: tr('{net}: {pins} not joined to the rest under the board', { net: n.name, pins: out.join(', ') }) });
    }
  });
  const inNet = new Set(nets.flatMap((n) => n.pins));
  for (const [p, h] of Object.entries(H)) if (touched.has(keyOf(h)) && !inNet.has(p)) {
    issues.push({ kind: 'stray', net: [...(groups.get(S.find(keyOf(h))) || [])][0] ?? null, pins: [p], text: tr('A wire under the board goes to {pin}, which is not connected on the blueprint', { pin: p }) });
  }
  for (const g of groups.values()) if (g.size > 1) {
    const names = [...g].map((i) => nets[i].name);
    issues.push({ kind: 'short', net: [...g][0], text: tr('A wire under the board joins {nets}, which are not connected on the blueprint', { nets: listText(names) }) });
  }
  nets.forEach((n, i) => {
    if (hand.has(i)) return;
    const chain = chainOf(n.pins, H);
    for (let k = 1; k < chain.length; k++) wires.push({ net: i, a: chain[k - 1], b: chain[k], ha: H[chain[k - 1]], hb: H[chain[k]], hand: false });
  });
  for (const r of runs) wires.push({ ...r, net: [...(groups.get(S.find(keyOf(r.ha))) || [])][0] ?? null, hand: true });
  return { wires, hand, issues };
}

// How a wire under the board is made: 'bridge' (two holes side by side, a drop of
// solder), 'bare' (short, straight, over no pin of another net: tinned wire or a
// cut leg) or 'insulated'. owner: hole → index of its net, see netOfHole
export function netOfHole(H, nets) {
  const owner = new Map();
  nets.forEach((n, i) => n.pins.forEach((p) => { if (H[p]) owner.set(keyOf(H[p]), i); }));
  return owner;
}
export function wireKind({ ha, hb, net }, owner) {
  const span = dist(ha, hb);
  if ((ha[0] !== hb[0] && ha[1] !== hb[1]) || span > 4) return 'insulated';
  const si = Math.sign(hb[0] - ha[0]), sj = Math.sign(hb[1] - ha[1]);
  for (let s = 1; s < span; s++) {
    const o = owner.get(keyOf([ha[0] + si * s, ha[1] + sj * s]));
    if (o !== undefined && o !== net) return 'insulated';
  }
  return span === 1 ? 'bridge' : 'bare';
}

// Draw a wire by hand: path = [end, ...bare holes, end], its two ends on pins of
// the same net. Everything of the net becomes hand-drawn; the longest wire that
// the new one makes useless goes. → the new runs of the layout
export function drawRun(l, H, nets, path) {
  const holeOf = (end) => (Array.isArray(end) ? end : H[end]);
  const k = (end) => keyOf(holeOf(end));
  const { wires, hand } = wiresUnder(l, H, nets);
  const net = nets.findIndex((n) => [path[0], path.at(-1)].every((p) => n.pins.includes(p)));
  let runs = (l.runs || []).map((r) => [...r]);
  if (net >= 0 && !hand.has(net)) runs.push(...wires.filter((w) => w.net === net).map((w) => [w.a, w.b]));
  const fresh = path.slice(1).map((e, i) => [path[i], e]);
  // the old way from one end to the other
  const way = pathBetween(runs, k, k(path[0]), k(path.at(-1)));
  if (way?.length) {
    const len = (r) => dist(holeOf(r[0]), holeOf(r[1]));
    const gone = way.reduce((a, b) => (len(b) > len(a) ? b : a));
    runs = runs.filter((r) => r !== gone);
  }
  return tidyRuns([...runs, ...fresh], H);
}
function pathBetween(runs, k, from, to) {
  const seen = new Map([[from, []]]);
  const todo = [from];
  while (todo.length) {
    const at = todo.shift();
    if (at === to) return seen.get(at);
    for (const r of runs) for (const [x, y] of [[k(r[0]), k(r[1])], [k(r[1]), k(r[0])]]) {
      if (x === at && !seen.has(y)) { seen.set(y, [...seen.get(at), r]); todo.push(y); }
    }
  }
  return null;
}
// Remove one wire (an entry of wiresUnder). → the new runs
export function cutRun(l, H, nets, wire) {
  const { wires } = wiresUnder(l, H, nets);
  const same = (r, w) => String(r[0]) === String(w.a) && String(r[1]) === String(w.b);
  let runs = (l.runs || []).map((r) => [...r]);
  if (!wire.hand) runs.push(...wires.filter((w) => w.net === wire.net).map((w) => [w.a, w.b]));
  runs = runs.filter((r) => !same(r, wire));
  return tidyRuns(runs, H);
}
// a net back to automatic wiring: its runs go
export function forgetRuns(l, H, nets, net) {
  const { wires } = wiresUnder(l, H, nets);
  const gone = new Set(wires.filter((w) => w.hand && w.net === net).map((w) => w.run));
  return (l.runs || []).filter((r, i) => !gone.has(i));
}
// the connections changed: the wires drawn by hand between pins that are no longer
// connected go
export function cleanRuns(l, H, nets) {
  const netOf = (p) => nets.findIndex((n) => n.pins.includes(p));
  return tidyRuns((l.runs || []).filter(([a, b]) => {
    const [na, nb] = [a, b].map((e) => (Array.isArray(e) ? null : netOf(e)));
    return na !== -1 && nb !== -1 && (na === null || nb === null || na === nb);
  }), H);
}
// without what leads nowhere: ends on pins that are gone, twins, and wires that stop in a bare hole
export function tidyRuns(runs, H) {
  const holes = new Map(Object.entries(H).map(([p, h]) => [keyOf(h), p]));
  const holeOf = (end) => (Array.isArray(end) ? end : H[end]);
  let out = runs.filter(([a, b]) => holeOf(a) && holeOf(b) && keyOf(holeOf(a)) !== keyOf(holeOf(b)));
  const seen = new Set();
  out = out.filter(([a, b]) => { const id = [keyOf(holeOf(a)), keyOf(holeOf(b))].sort().join('|'); return !seen.has(id) && seen.add(id); });
  for (;;) {
    const n = new Map();
    for (const e of out.flat()) { const k = keyOf(holeOf(e)); n.set(k, (n.get(k) || 0) + 1); }
    const loose = (e) => { const k = keyOf(holeOf(e)); return !holes.has(k) && n.get(k) < 2; };
    const kept = out.filter(([a, b]) => !loose(a) && !loose(b));
    if (kept.length === out.length) return out;
    out = kept;
  }
}

// ---------------------------------------------------------------- components
// '4.7k', '10 kΩ', '1M', '220' → ohms
export function ohms(text) {
  const m = String(text).trim().replace(',', '.').replace(/^(\d+)([kKmMrR])(\d+)/, '$1.$3$2').match( // 4k7 is 4.7k
    /^(\d+(?:\.\d+)?)\s*([kKmMrR]?)\s*(?:Ω|ohms?)?$/);
  if (!m) return null;
  return Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1);
}
export function ohmsText(v) {
  const f = (x) => String(Math.round(x * 100) / 100);
  return v >= 1e6 ? `${f(v / 1e6)} MΩ` : v >= 1e3 ? `${f(v / 1e3)} kΩ` : `${f(v)} Ω`;
}
// the colour bands of a resistor (4 bands, 5 %)
const DIGITS = [0x111111, 0x6b3a1e, 0xc0281c, 0xe07a1c, 0xe8c81e, 0x1e8f3a, 0x2456b8, 0x7a3fa0, 0x8a8d91, 0xf2f2f2];
export function bandsOf(value) {
  const v = ohms(value);
  if (!v || v < 10) return null;
  const exp = Math.floor(Math.log10(v)) - 1, two = Math.round(v / 10 ** exp);
  const [a, b, e] = two >= 100 ? [1, 0, exp + 1] : [Math.floor(two / 10), two % 10, exp];
  return e > 9 ? null : [DIGITS[a], DIGITS[b], DIGITS[e], 0xc9a24a];
}

// What a library component (part.json `item`) puts on the board, for these
// options: { pins: n or names } for a header or pads, { value } for a component.
export function itemFrom(template, { pins, value } = {}) {
  const it = JSON.parse(JSON.stringify(template));
  if (it.kind === 'header' && pins) it.pins = Array.isArray(pins) ? pins.map(String) : Array.from({ length: pins }, (_, k) => it.pins[k] ?? String(k + 1));
  if (it.kind === 'pads' && pins) {
    const names = Array.isArray(pins) ? pins.map(String) : Array.from({ length: pins }, (_, k) => Object.keys(it.pins)[k] ?? String(k + 1));
    it.pins = Object.fromEntries(names.map((n, k) => [n, [0, 2 * k]]));
    it.silkscreen = Object.fromEntries(names.map((n) => [n, n]));
  }
  if (it.kind === 'passives' && value) {
    it.value = value;
    for (const p of it.parts) p.value = value;
    it.silkscreen = { ...it.silkscreen, text: value };
  }
  return it;
}
