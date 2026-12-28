// Draws the blueprint: a flat technical drawing of the project's connections
// (js/wiring.js reads them), as one SVG in millimetres on an A4 landscape page.
// The same SVG is edited on screen, laid on the desk as a texture and printed.
// No scene and no page here: it runs in Node too.
//
//   const plan = arrange(netlist, stored)      where each block and its pins go
//   const art = route(netlist, plan)           the lines, drawn around the blocks
//   svg(netlist, plan, art, { theme, info })   the page
//
// stored: { '<block key>': { at: [x, y], pins: [[left], [right]] } }, what a
// person placed (project.sheet.blocks in dryfit.json); the rest is automatic.
// A component drawn as its symbol has { at, turn } instead: quarter turns.

import { tr } from './i18n.js';

export const PAGE = { w: 297, h: 210 };
const AREA = { x0: 15, y0: 15, x1: 282, y1: 155 }; // the drawing; the boxes are below
const G = 2; // everything sits on a 2 mm grid
const ROW = 6; // between two pins
const TITLE = 8; // the name of a block and its line of specs, above it
const STUB = 6; // from a pin to its ground or supply symbol
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // right, down, left, up: the way a line leaves a pin
const snap = (v) => Math.round(v / G) * G;
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const textW = (t, size) => String(t).length * size * 0.56;
// closer to the lettering: a name in capitals is wider, and has to fit in its label
const nameW = (t, size = 3.3) => [...String(t)].reduce((w, ch) => w + (/[MW@]/.test(ch) ? 0.9 : /[A-Z_]/.test(ch) ? 0.67 : /[ .,:;'|ilI]/.test(ch) ? 0.3 : 0.57), 0) * size;
const cut = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));

// ---------------------------------------------------------------- the symbols
// Components small enough to be a symbol instead of a box, around their own
// centre. pins: name → [x, y, way out]; box: what the lines go around, on the
// grid; ink: how far the drawing really goes; d: lines, solid: filled shapes.
// A part names its symbol in its part.json ("symbol": "led") and has pins of
// the same names; the resistors and capacitors of the perfboard have theirs by type.
const TWO = (half) => ({ A: [-half, 0, 2], B: [half, 0, 0] });
const DIODE = 'M-6 0H-2M2 0H6M-2 -2.1L2 0L-2 2.1zM2 -2.1v4.2';
const SYMBOLS = {
  resistor: { pins: TWO(8), box: [-8, -2, 8, 2], ink: [-8, -1.5, 8, 1.5], d: 'M-8 0H-5M5 0H8M-5 -1.5h10v3h-10z' },
  'ceramic-cap': { pins: TWO(6), box: [-6, -2, 6, 2], ink: [-6, -2.2, 6, 2.2], d: 'M-6 0H-0.8M0.8 0H6M-0.8 -2.2v4.4M0.8 -2.2v4.4' },
  diode: { pins: { A: [-6, 0, 2], K: [6, 0, 0] }, box: [-6, -2, 6, 2], ink: [-6, -2.1, 6, 2.1], d: DIODE },
  led: { pins: { A: [-6, 0, 2], K: [6, 0, 0] }, box: [-6, -4, 6, 2], ink: [-6, -4.8, 6, 2.1],
    d: `${DIODE}M0 -2.6L1.8 -4.6M0.8 -4.4L1.8 -4.6L1.7 -3.6M2.2 -2.4L4 -4.4M3 -4.2L4 -4.4L3.9 -3.4` },
  npn: { pins: { B: [-6, 0, 2], C: [2, -6, 3], E: [2, 6, 1] }, box: [-6, -6, 4, 6], ink: [-6, -6, 4.8, 6], ring: [0.4, 0, 4.4],
    d: 'M-6 0H-1M-1 -2.6v5.2M-1 -1.2L2 -3.2V-6M-1 1.2L2 3.2V6', solid: 'M1.55 2.9L-0.28 2.58L0.55 1.33z' },
  pnp: { pins: { B: [-6, 0, 2], E: [2, -6, 3], C: [2, 6, 1] }, box: [-6, -6, 4, 6], ink: [-6, -6, 4.8, 6], ring: [0.4, 0, 4.4],
    d: 'M-6 0H-1M-1 -2.6v5.2M-1 -1.2L2 -3.2V-6M-1 1.2L2 3.2V6', solid: 'M-0.6 -1.47L1.23 -1.79L0.39 -3.03z' },
};
const spin = ([x, y], turn) => { for (let i = 0; i < turn; i++) [x, y] = [-y || 0, x]; return [x, y]; };
function spinBox([x0, y0, x1, y1], turn) {
  const [a, b] = [spin([x0, y0], turn), spin([x1, y1], turn)];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}
// What is drawn: a box for each block, a symbol for each component. A block with
// several components (a voltage divider) gives one symbol for each of them, with
// keys '@divider#1', '@divider#2'… that can be moved on their own.
function unitsOf(nl) {
  return nl.blocks.flatMap((b) => {
    if (b.comps?.length) {
      const ends = b.comps.flatMap((c) => [c.a, c.b]);
      const plain = ends.length === b.pins.length && new Set(ends).size === ends.length && b.comps.every((c) => SYMBOLS[c.type]);
      if (plain) return b.comps.map((c, i) => {
        const mine = { A: `${b.key}.${c.a}`, B: `${b.key}.${c.b}` }, alone = b.comps.length === 1;
        return { ...b, key: alone ? b.key : `${b.key}#${i + 1}`, whole: alone ? null : { key: b.key, i }, sym: c.type, ends: mine,
          pins: b.pins.filter((p) => Object.values(mine).includes(p.key)), text: [alone ? b.label : '', c.value || (alone ? b.sub : '')] };
      });
    }
    const names = SYMBOLS[b.symbol] && Object.keys(SYMBOLS[b.symbol].pins);
    if (!names || names.length !== b.pins.length || !names.every((n) => b.pins.some((p) => p.pin === n))) return [b];
    const at = b.label.indexOf(', '); // 'Transistor, NPN, TO-92': its name, then what it is
    const text = b.value || at < 0 ? [b.label, b.value || b.sub] : [b.label.slice(0, at), b.label.slice(at + 2)];
    return [{ ...b, sym: b.symbol, ends: Object.fromEntries(b.pins.map((p) => [p.pin, p.key])), text }];
  });
}
// a symbol turned that way, around its centre [cx, cy]
function pose(p, cx, cy, turn) {
  const box = spinBox(SYMBOLS[p.block.sym].box, turn);
  Object.assign(p, { turn, x: cx + box[0], y: cy + box[1], w: box[2] - box[0], h: box[3] - box[1] });
}
const centre = (p) => { const b = spinBox(SYMBOLS[p.block.sym].box, p.turn); return [p.x - b[0], p.y - b[1]]; };
// the same symbol, a quarter turn further: what to keep of it in dryfit.json
export function turned(p, turn = p.turn + 1) {
  const q = { block: p.block };
  pose(q, ...centre(p), ((turn % 4) + 4) % 4);
  return { at: [q.x, q.y], turn: q.turn };
}
// the words beside a symbol: above it when it lies flat, else on its free side
function symbolText(p) {
  const s = SYMBOLS[p.block.sym], [cx, cy] = centre(p), ink = spinBox(s.ink, p.turn);
  const words = p.block.text.filter(Boolean).map((t) => cut(t, 26));
  const side = s.pins.B && s.pins.C ? ['right', 'below', 'left', 'above'][p.turn] : p.turn % 2 ? 'right' : 'above';
  if (side === 'above' || side === 'below') {
    const t = words.join(p.block.value ? ', ' : ' ');
    return t ? [{ x: cx, y: cy + (side === 'above' ? ink[1] - 1 : ink[3] + 3.4), a: 'middle', t }] : [];
  }
  const x = side === 'right' ? cx + ink[2] + 1.4 : cx + ink[0] - 1.4;
  return words.map((t, i) => ({ x, y: cy + 1.1 + (i - (words.length - 1) / 2) * 3.9, a: side === 'right' ? 'start' : 'end', t }));
}
// all the room a block takes, its words included: [x0, y0, x1, y1]
function extent(p) {
  if (!p.block.sym) { const t = titleBox(p); return [t.x0, p.y - TITLE, t.x1, p.y + p.h]; }
  const out = [p.x, p.y, p.x + p.w, p.y + p.h];
  for (const t of textBoxes(p)) { out[0] = Math.min(out[0], t[0]); out[1] = Math.min(out[1], t[1]); out[2] = Math.max(out[2], t[2]); out[3] = Math.max(out[3], t[3]); }
  return out;
}
// the same with what leaves its pins: a line has to get out, a label has to fit
function roomOf(nl, p) {
  const out = extent(p);
  for (const [key, { x, y, d }] of pinSpots(new Map([[0, p]]))) {
    const node = nl.nodeOf.get(key), [vx, vy] = DIRS[d], way = p.block.sym || node?.pins.length > 1 ? 5 : 0;
    // after the label of a loose part, the number of its cable
    const ball = node?.label && !node.symbol && !p.block.onBoard ? 6 : 0, t = node?.apart && tagBox({ x, y, d, node });
    grow(out, t ? [t[0] + Math.min(0, vx) * ball, t[1] + Math.min(0, vy) * ball, t[2] + Math.max(0, vx) * ball, t[3] + Math.max(0, vy) * ball] : [Math.min(x, x + vx * way), Math.min(y, y + vy * way), Math.max(x, x + vx * way), Math.max(y, y + vy * way)]);
  }
  return out;
}
function grow(box, b) { b.forEach((v, i) => { box[i] = (i < 2 ? Math.min : Math.max)(box[i], v); }); return box; }
const NONE = [Infinity, Infinity, -Infinity, -Infinity];
function textBoxes(p) {
  if (!p.block.sym) { const t = titleBox(p); return [[t.x0, p.y - TITLE + 1, t.x1, p.y]]; }
  return symbolText(p).map(({ x, y, a, t }) => { const w = nameW(t), x0 = a === 'middle' ? x - w / 2 : a === 'end' ? x - w : x; return [x0, y - 2.8, x0 + w, y + 0.8]; });
}

// ---- a pin without a line: the ground, a supply, or a label with its name ----
const flagLen = (n) => nameW(n.title) + 4.4;
// the room it takes from its pin: [x0, y0, x1, y1]
function tagBox({ x, y, d, node }) {
  const [vx, vy] = DIRS[d], w = nameW(node.title);
  const [len, a, b] = node.kind === 'ground' ? (vx ? [STUB + 3, 1, 5] : [STUB + 1, 3, 3])
    : node.label && !node.symbol ? [3 + flagLen(node), 3, 3]
      : vx ? [STUB + w + 2, 1, 1] : [STUB + 4.4, Math.max(1, w / 2), Math.max(1, w / 2)];
  return vx ? [Math.min(x, x + vx * len), y - a, Math.max(x, x + vx * len), y + b] : [x - a, Math.min(y, y + vy * len), x + b, Math.max(y, y + vy * len)];
}

// ---------------------------------------------------------------- where things go
const drawn = (b) => b.pins; // every pin is drawn, connected or not
// the pins at the other end of the lines of a pin (symbols are not lines)
function partners(nl, key) {
  const n = nl.nodeOf.get(key);
  return !n || n.symbol ? [] : n.pins.filter((k) => k !== key).map((k) => nl.pins.get(k));
}
export function arrange(nl, stored = {}) {
  const blocks = unitsOf(nl), unit = new Map(blocks.flatMap((b) => b.pins.map((p) => [p.key, b])));
  if (!blocks.length) return new Map();
  const linked = (b) => new Set(drawn(b).flatMap((p) => partners(nl, p.key)).map((p) => unit.get(p.key)).filter((o) => o !== b));
  const lines = (b) => drawn(b).filter((p) => partners(nl, p.key).some((o) => unit.get(o.key) !== b)).length;

  // the hub: the module everything goes to
  const hub = [...blocks].sort((a, b) => (b.category === 'boards') - (a.category === 'boards') || lines(b) - lines(a) || b.pins.length - a.pins.length)[0];
  // the row under it: the supply (cell, charger) and what is only on its way
  const near = linked(hub);
  const row = new Set(blocks.filter((b) => b !== hub && b.category === 'power'));
  for (const b of row) for (const o of linked(b)) if (o !== hub && !near.has(o) && !o.onBoard) row.add(o);
  const middle = blocks.filter((b) => b !== hub && !row.has(b) && b.onBoard);
  const outer = blocks.filter((b) => b !== hub && !row.has(b) && !b.onBoard);
  // the supply reads from the cell to the circuit
  const chain = [];
  const visit = (b) => { if (row.has(b) && !chain.includes(b)) { chain.push(b); for (const o of linked(b)) visit(o); } };
  [...row].sort((a, b) => b.pins.some((p) => p.role === 'battery+' && b.pins.length === 2) - a.pins.some((p) => p.role === 'battery+' && a.pins.length === 2)).forEach(visit);

  // blocks joined by lines stay together; the ones with a line to the hub come first
  const joined = (b) => new Set(drawn(b).filter((p) => !nl.nodeOf.get(p.key)?.apart).flatMap((p) => partners(nl, p.key)).map((p) => unit.get(p.key)).filter((o) => o !== b));
  const toHub = new Set(joined(hub));
  const familiesOf = (list) => {
    const left = new Set(list), out = [];
    const first = [...list].sort((a, b) => toHub.has(b) - toHub.has(a) || b.pins.length - a.pins.length);
    for (const b of first) {
      if (!left.has(b)) continue;
      const mine = [];
      const walk = (x) => { if (!left.delete(x)) return; mine.push(x); for (const o of joined(x)) walk(o); };
      walk(b);
      out.push(mine);
    }
    return out;
  };
  const tall = (b) => (b.sym ? (b.pins.length > 2 ? 22 : 12) : Math.max(1, b.pins.length > 8 ? b.pins.length / 2 : b.pins.length) * ROW + 14);
  // on the two sides of the hub, as high on one as on the other
  const twoSides = (families) => {
    const out = [[], []], load = [0, 0];
    for (const f of families) { const s = load[0] <= load[1] ? 0 : 1; out[s].push(...f); load[s] += f.reduce((n, b) => n + tall(b), 0); }
    return out;
  };

  let col = new Map(); // rough column of each block, to tell left from right
  // where a person put it; a symbol without a turn was placed when it still was a box
  const homes = new Map(blocks.map((b) => {
    const own = stored[b.key]?.at ? stored[b.key] : b.whole && stored[b.whole.key];
    if (!own?.at) return [b, null];
    if (!b.sym || own.turn !== undefined) return [b, own];
    return [b, { centre: [snap(own.at[0] + 14), snap(own.at[1] + 4 + (b.whole ? b.whole.i * 8 - 4 : 0))] }];
  }));
  const xOf = (b) => { const h = homes.get(b); return h ? (h.centre || h.at)[0] - (AREA.x0 + AREA.x1) / 2 : col.get(b) * 100; };
  // how a symbol lies when nobody turned it: upright between a supply and the
  // ground, else flat, each end towards what it goes to
  const turnOf = (b) => {
    if (stored[b.key]?.turn !== undefined) return stored[b.key].turn; // turned by hand, but free to move
    const ends = Object.keys(SYMBOLS[b.sym].pins);
    if (ends.length > 2) return 0;
    const [first, last] = ends.map((e) => nl.nodeOf.get(b.ends[e]));
    if (first?.symbol && last?.symbol && first.kind !== last.kind) return first.kind === 'ground' ? 3 : 1;
    const pull = ends.map((e) => partners(nl, b.ends[e]).reduce((s, x) => s + Math.sign(xOf(unit.get(x.key)) - xOf(b)), 0));
    return pull[0] > pull[1] ? 2 : 0;
  };

  // which side of its block each pin goes to
  let rank = new Map(); // order of the pins of the hub: the order of what they go to
  const split = (b) => {
    const own = stored[b.key]?.pins;
    if (own) {
      const all = b.pins.map((p) => p.key), was = own.flat();
      return [own[0].filter((k) => all.includes(k)), [...own[1].filter((k) => all.includes(k)), ...all.filter((k) => !was.includes(k))]];
    }
    const L = [], R = [], rest = [];
    for (const p of b.pins) {
      const o = partners(nl, p.key).filter((x) => unit.get(x.key) !== b);
      if (!o.length) { rest.push(p.key); continue; }
      (o.reduce((s, x) => s + xOf(unit.get(x.key)) - xOf(b), 0) < 0 ? L : R).push(p.key);
    }
    if (b !== hub && b.pins.length <= 8 && (!L.length || !R.length)) { // a connector: its pins in their own order
      const all = b.pins.map((p) => p.key);
      return L.length || (!R.length && xOf(b) > 0) ? [all, []] : [[], all];
    }
    if (b === hub) {
      const by = (k) => Math.min(...partners(nl, k).map((x) => rank.get(x.key) ?? 1e6));
      L.sort((x, y) => by(x) - by(y));
      R.sort((x, y) => by(x) - by(y));
    }
    const symbols = rest.filter((k) => nl.nodeOf.get(k)?.symbol), free = rest.filter((k) => !symbols.includes(k));
    for (const k of [...symbols, ...free]) (L.length < R.length ? L : R).push(k);
    return [L, R];
  };
  let place = new Map(); // block → { block, x, y, w, h, L, R }
  const make = (b) => {
    if (b.sym) {
      const h = homes.get(b), it = { block: b, x: 0, y: 0, pins: b.pins.map((p) => p.key) };
      pose(it, ...(h?.centre || [0, 0]), h?.turn ?? turnOf(b));
      if (h?.at) [it.x, it.y] = h.at;
      place.set(b, it);
      return;
    }
    const [L, R] = split(b);
    const name = (k) => nl.pins.get(k).pin;
    const wide = (l) => Math.max(0, ...l.map((k) => textW(name(k), 3.3)));
    const w = Math.max(b.onBoard && b.kind === 'module' ? 36 : 22, Math.ceil((wide(L) + wide(R) + 12) / 4) * 4);
    const h = (Math.max(L.length, R.length, 1) - 1) * ROW + 8;
    const it = { block: b, x: 0, y: 0, w, h, L, R, pins: [...L, ...R] };
    place.set(b, it);
  };

  // One way to lay everything out: the hub in the middle, what is on its board
  // under or beside it, the others in columns on both sides, no higher than `high`,
  // the supply in a row under all that. Every block keeps the room of its labels.
  const GAP = 6;
  const put = (b, x, y) => { const p = place.get(b); p.x = snap(x); p.y = snap(y); return p; };
  const move = (b, dx, dy) => { const p = place.get(b); put(b, p.x + dx, p.y + dy); };
  const all = () => [...place.values()].map((p) => roomOf(nl, p));
  function lay({ high, wide, beside, below }) {
    const inner = beside ? twoSides(familiesOf(middle)) : [[], []];
    const out = twoSides([...familiesOf(outer), ...(below ? [] : familiesOf(chain))]);
    const under = beside ? [] : familiesOf(middle).flat();
    col = new Map([[hub, 0], ...under.map((b) => [b, 0]), ...inner[0].map((b) => [b, -0.5]), ...inner[1].map((b) => [b, 0.5]),
      ...out[0].map((b) => [b, -1]), ...out[1].map((b) => [b, 1]), ...(below ? chain.map((b, i) => [b, i / 10 - 0.1]) : [])]);
    rank = new Map();
    [...inner[0], ...out[0], ...inner[1], ...out[1], ...under, ...chain].forEach((b, i) => b.pins.forEach((p, k) => { if (!rank.has(p.key)) rank.set(p.key, i * 100 + k); }));
    place = new Map();
    blocks.forEach(make);
    put(hub, -place.get(hub).w / 2, 0);
    const top = roomOf(nl, place.get(hub))[1], done = new Set([hub]);
    const box = (list = done) => [...list].reduce((o, b) => grow(o, roomOf(nl, place.get(b))), [...NONE]);
    // columns from x outwards; the bodies of a column are aligned
    const columns = (list, side, x) => {
      const way = side ? 1 : -1;
      for (let i = 0; i < list.length;) {
        const some = [];
        for (let y = top; i < list.length; i++) {
          const p = put(list[i], 0, 0), c = roomOf(nl, p), h = c[3] - c[1];
          if (some.length && y + h > top + high) break;
          put(list[i], side ? 0 : -p.w, Math.ceil((y - c[1]) / G) * G);
          y += h + GAP;
          some.push(list[i]);
        }
        const c = box(some), dx = side ? x - c[0] : x - c[2];
        some.forEach((b) => { move(b, dx, 0); done.add(b); });
        x = box(some)[side ? 2 : 0] + way * GAP;
      }
    };
    const ways = (list) => (list.some((b) => toHub.has(b)) ? 10 + 2 * Math.min(8, toHub.size) : GAP); // the lines go between
    const at = box();
    columns(inner[0], 0, at[0] - ways(inner[0]));
    columns(inner[1], 1, at[2] + ways(inner[1]));
    // rows under the hub
    let y = box()[3] + (hub.onBoard ? GAP + 4 : GAP + 14);
    for (let i = 0; i < under.length;) {
      const some = [];
      for (let x = 0; i < under.length; i++) {
        const p = put(under[i], 0, 0), c = roomOf(nl, p);
        if (some.length && x + c[2] - c[0] > wide) break;
        put(under[i], x - c[0], y - (under[i].sym ? c[1] : -TITLE));
        x += c[2] - c[0] + GAP;
        some.push(under[i]);
      }
      const c = box(some);
      some.forEach((b) => { move(b, -(c[0] + c[2]) / 2, 0); done.add(b); });
      y = box(some)[3] + GAP;
    }
    const core = box(), fr = frameOf(place, tagsOf(nl, pinSpots(place)), done);
    if (fr) grow(core, [fr.x0, fr.y0, fr.x1, fr.y1]);
    columns(out[0], 0, core[0] - ways(out[0]) + (fr ? 4 : 0));
    columns(out[1], 1, core[2] + ways(out[1]) - (fr ? 4 : 0));
    if (below && chain.length) {
      let x = 0;
      for (const b of chain) { const c = roomOf(nl, put(b, 0, 0)); put(b, x - c[0], 0); x += c[2] - c[0] + GAP * 2; }
      const c = box(chain), dx = -(c[0] + c[2]) / 2;
      const over = [...done].map((b) => roomOf(nl, place.get(b))).concat(fr ? [core] : []).filter((o) => o[0] < c[2] + dx + GAP && o[2] > c[0] + dx - GAP);
      const dy = Math.max(top, ...over.map((o) => o[3])) + GAP - c[1];
      chain.forEach((b) => { move(b, dx, dy); done.add(b); });
    }
    const page = grow(box(), core), k = Math.min(1, (AREA.x1 - AREA.x0) / (page[2] - page[0]), (AREA.y1 - AREA.y0) / (page[3] - page[1]));
    const spots = pinSpots(place), far = nl.nodes.filter((n) => !n.apart && n.pins.length > 1).reduce((s, n) => {
      const on = n.pins.map((q) => spots.get(q)).filter(Boolean);
      return s + on.slice(1).reduce((m, q) => m + Math.abs(q.x - on[0].x) + Math.abs(q.y - on[0].y), 0);
    }, 0);
    return { place, page, score: k - far / 50000 - (below ? 0 : 0.05) - (beside ? 0.03 : 0) };
  }
  // of the ways to lay it out, the one that stays the largest on the page; what a
  // person placed stays where it is, so one is enough to find room for the rest
  const fixedAll = blocks.some((b) => homes.get(b));
  let best = null;
  for (const high of fixedAll ? [130] : [70, 100, 130, 160, 200, 260]) for (const wide of fixedAll ? [130] : middle.length > 1 ? [70, 130, 190, 250] : [130]) {
    for (const beside of !fixedAll && hub.onBoard && middle.length > 2 ? [false, true] : [false]) for (const below of !fixedAll && chain.length ? [true, false] : [true]) {
      if (beside && wide !== 130) continue;
      const one = lay({ high, wide, beside, below });
      if (!best || one.score > best.score + 1e-6) best = one;
    }
  }
  place = best.place;
  const slack = AREA.y1 - AREA.y0 - (best.page[3] - best.page[1]);
  const dx = snap((AREA.x0 + AREA.x1 - best.page[0] - best.page[2]) / 2), dy = snap(AREA.y0 - best.page[1] + Math.max(0, slack / 2));
  for (const b of blocks) {
    const h = homes.get(b);
    if (!h) move(b, dx, dy);
    else if (h.at) [place.get(b).x, place.get(b).y] = h.at;
    else pose(place.get(b), ...h.centre, place.get(b).turn);
  }
  // something new among blocks placed by hand: the nearest free spot
  const boxOf = (p, m = 0) => {
    const [a, b, c, d] = roomOf(nl, p);
    return [a - m, b - m, c + m, d + m];
  };
  const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const fixed = [...place.values()].filter((p) => homes.get(p.block));
  if (fixed.length) for (const p of place.values()) {
    if (fixed.includes(p)) continue;
    const home = [p.x, p.y];
    let best = null, bd = Infinity;
    // on the page, or around it when it is full: the drawing is then made smaller
    for (const m of [0, 60, 200]) for (let yy = AREA.y0 + TITLE - m; !(best && m) && yy + p.h <= AREA.y1 + m; yy += G) for (let xx = AREA.x0 + 4 - m; xx + p.w <= AREA.x1 - 4 + m; xx += G) {
      const d = Math.abs(xx - home[0]) + Math.abs(yy - home[1]);
      if (d >= bd) continue;
      [p.x, p.y] = [snap(xx), snap(yy)];
      if (fixed.some((f) => hits(boxOf(p, 5), boxOf(f)))) continue;
      bd = d;
      best = [p.x, p.y];
    }
    [p.x, p.y] = best || home;
    fixed.push(p);
  }
  return new Map([...place.values()].map((p) => [p.block.key, p]));
}
// what to keep in dryfit.json so that nothing moves by itself any more
export const freeze = (plan) => Object.fromEntries([...plan].map(([k, p]) => [k, { at: [p.x, p.y], ...(p.block.sym ? { turn: p.turn } : { pins: [p.L, p.R] }) }]));

// Everything arranged again: what to write in dryfit.json. The labels are not
// touched, and a symbol a person stood up or laid down stays that way.
export function tidied(nl, stored = {}) {
  const free = arrange(nl, Object.fromEntries(Object.entries(stored).map(([k, { turn, ...rest }]) => [k, rest])));
  const turns = {};
  for (const [k, p] of free) {
    const turn = stored[k]?.turn;
    if (p.block.sym && turn !== undefined && (p.pins.length > 2 ? turn !== p.turn : (turn - p.turn) % 2)) turns[k] = { turn };
  }
  return freeze(arrange(nl, turns));
}

// { x, y, d } of every pin; d: the way its line leaves, an index of DIRS
function pinSpots(plan) {
  const spots = new Map();
  for (const p of plan.values()) {
    if (p.block.sym) {
      const [cx, cy] = centre(p);
      for (const [name, [x, y, d]] of Object.entries(SYMBOLS[p.block.sym].pins)) { const [a, b] = spin([x, y], p.turn); spots.set(p.block.ends[name], { x: cx + a, y: cy + b, d: (d + p.turn) % 4 }); }
      continue;
    }
    for (const [list, d] of [[p.L, 2], [p.R, 0]]) list.forEach((k, i) => spots.set(k, { x: d ? p.x : p.x + p.w, y: p.y + 4 + i * ROW, d }));
  }
  return spots;
}
const tagsOf = (nl, spots) => [...spots].map(([key, s]) => ({ key, node: nl.nodeOf.get(key), ...s })).filter((s) => s.node?.apart).map((s) => ({ ...s, box: tagBox(s) }));
function frameOf(plan, symbols, only = null) {
  const on = [...plan.values()].filter((p) => p.block.onBoard && (!only || only.has(p.block)));
  if (!on.length) return null;
  const mine = new Set(on.flatMap((p) => p.pins)), tags = symbols.filter((s) => mine.has(s.key)).map((s) => s.box);
  const box = (p) => (p.block.sym ? extent(p) : [p.x, p.y - TITLE, p.x + p.w, p.y + p.h]);
  const x0 = Math.min(...on.filter((p) => !p.block.sym).map((p) => p.x - 26), ...on.filter((p) => p.block.sym).map((p) => extent(p)[0] - 10), ...tags.map((t) => t[0] - 4));
  const x1 = Math.max(...on.filter((p) => !p.block.sym).map((p) => p.x + p.w + 26), ...on.filter((p) => p.block.sym).map((p) => extent(p)[2] + 10), ...tags.map((t) => t[2] + 4));
  const y0 = Math.min(...on.map((p) => box(p)[1] - 6), ...tags.map((t) => t[1] - 6)), y1 = Math.max(...on.map((p) => box(p)[3] + 4), ...tags.map((t) => t[3] + 2));
  // halfway between two grid lines: no wire ever runs along it
  return { x0: snap(x0) - 1, y0: snap(y0) - 1, x1: snap(x1) + 1, y1: snap(y1) + 1 };
}

// ---------------------------------------------------------------- the lines
// Every connection is an orthogonal path found on the grid (A*): around the
// blocks, few corners, never along another line, crossings only when needed.
// A connection of several pins grows as a tree, with a dot at each junction.
export function route(nl, plan) {
  const spots = pinSpots(plan), all = [...plan.values()];
  // the pins that have no line: the ground, the supplies, the labels
  const symbols = tagsOf(nl, spots);
  const frame = frameOf(plan, symbols);
  const x0 = Math.min(AREA.x0, ...all.map((p) => p.x - 14)), x1 = Math.max(AREA.x1, ...all.map((p) => p.x + p.w + 14));
  const y0 = Math.min(AREA.y0, ...all.map((p) => p.y - TITLE - 6)), y1 = Math.max(AREA.y1, ...all.map((p) => p.y + p.h + 6));
  const ox = snap(x0), oy = snap(y0), W = Math.ceil((x1 - ox) / G) + 1, H = Math.ceil((y1 - oy) / G) + 1;
  const cell = (x, y) => Math.round((y - oy) / G) * W + Math.round((x - ox) / G);
  const blocked = new Uint8Array(W * H), cost = new Float32Array(W * H);
  const exitOf = new Map(); // the cells in front of a pin, kept for its own line
  const usedH = new Int16Array(W * H).fill(-1), usedV = new Int16Array(W * H).fill(-1);
  const fill = (xa, ya, xb, yb, fn) => {
    for (let y = Math.max(oy, Math.ceil(ya / G) * G); y <= yb && y < oy + H * G; y += G) for (let x = Math.max(ox, Math.ceil(xa / G) * G); x <= xb && x < ox + W * G; x += G) fn(cell(x, y));
  };
  for (const p of all) {
    fill(p.x, p.y, p.x + p.w, p.y + p.h, (c) => { blocked[c] = 1; });
    for (const t of textBoxes(p)) fill(...t, (c) => { blocked[c] = 1; });
    fill(p.x - 2, p.y - 2, p.x + p.w + 2, p.y + p.h + 2, (c) => { cost[c] += 1.5; });
  }
  // the symbols of the pins, and room to leave the others
  for (const t of symbols) fill(...t.box, (c) => { blocked[c] = 1; });
  for (const [key, { x, y, d }] of spots) {
    const n = nl.nodeOf.get(key), [ex, ey] = [x + DIRS[d][0] * 4, y + DIRS[d][1] * 4];
    if (n && !n.apart && n.pins.length > 1) fill(Math.min(x, ex), Math.min(y, ey), Math.max(x, ex), Math.max(y, ey), (c) => { exitOf.set(c, n.id); });
  }

  const wires = [];
  const todo = nl.nodes.filter((n) => !n.apart && n.pins.length > 1 && n.pins.every((k) => spots.has(k)));
  const span = (n) => { const [a, b] = n.pins.map((k) => spots.get(k)); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) * 3 + n.pins.length * 50; };
  todo.sort((a, b) => span(a) - span(b));
  const inside = (c) => { const x = ox + (c % W) * G, y = oy + Math.floor(c / W) * G; return x > frame.x0 && x < frame.x1 && y > frame.y0 && y < frame.y1; };

  const pt = (c) => [ox + (c % W) * G, oy + Math.floor(c / W) * G];

  todo.forEach((node, id) => {
    const exits = node.pins.map((k) => { const s = spots.get(k); return { key: k, s, pin: cell(s.x, s.y), out: cell(s.x + DIRS[s.d][0] * G, s.y + DIRS[s.d][1] * G), d: s.d }; });
    const away = frame && node.pins.every((k) => !nl.pins.get(k).block.onBoard);
    // every cable reaches the board on its own: they are joined under it, not on the way
    const joined = frame && !away;
    if (joined) exits.sort((a, b) => nl.pins.get(b.key).block.onBoard - nl.pins.get(a.key).block.onBoard);
    const edges = new Set(), tree = new Set(), cross = [];
    const edge = (a, b) => {
      edges.add(a < b ? `${a},${b}` : `${b},${a}`);
      const used = Math.abs(a - b) === 1 ? usedH : usedV;
      used[a] = used[b] = id;
    };
    const straight = []; // no way through: a dashed line, still a connection
    const first = exits.shift();
    tree.add(first.out);
    let start = [[first.out, first.d]];
    while (exits.length) {
      const goals = new Map(exits.filter((e) => !blocked[e.out] || e.out === first.out).map((e) => [e.out, e]));
      // no goal left when another block covers the way out of every pin still to reach
      const found = goals.size ? search(start, goals, id, away, joined ? tree : null) : null;
      if (!found) { for (const e of exits.splice(0)) straight.push([first.s, e.s]); break; }
      const { path } = found, e = goals.get(path.at(-1));
      for (let i = 1; i < path.length; i++) {
        edge(path[i - 1], path[i]);
        if (frame && inside(path[i - 1]) !== inside(path[i])) {
          const [[xa, ya], [xb, yb]] = [pt(path[i - 1]), pt(path[i])];
          cross.push({ x: (xa + xb) / 2, y: (ya + yb) / 2, flat: ya === yb, key: e.key });
        }
      }
      path.forEach((c) => tree.add(c));
      edge(e.out, e.pin);
      exits.splice(exits.indexOf(e), 1);
      const under = joined ? [...tree].filter(inside) : [];
      start = (under.length ? under : [...tree]).map((c) => [c, -1]);
    }
    if (edges.size || !straight.length) edge(first.pin, first.out);
    wires.push({ node, ...trace(edges), cross, straight });
  });

  // A*; a state is a cell and the direction it was entered with
  function search(start, goals, id, away, own) {
    const dist = new Float32Array(W * H * 4).fill(Infinity), from = new Int32Array(W * H * 4).fill(-1);
    const heap = [], ends = [...goals.keys()].map((c) => [c % W, Math.floor(c / W)]);
    const h = (c) => Math.min(...ends.map(([x, y]) => Math.abs(x - (c % W)) + Math.abs(y - Math.floor(c / W))));
    const push = (f, s) => { heap.push([f, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return top;
    };
    for (const [c, d] of start) for (const k of d < 0 ? [0, 1, 2, 3] : [d]) { dist[c * 4 + k] = 0; push(h(c), c * 4 + k); }
    while (heap.length) {
      const [f, s] = pop();
      const c = s >> 2, d = s & 3, g = dist[s];
      if (f > g + h(c) + 1e-3) continue;
      if (goals.has(c)) {
        const path = [];
        for (let k = s; k >= 0; k = from[k]) path.push(k >> 2);
        return { path: path.reverse() };
      }
      const cx = c % W, cy = Math.floor(c / W);
      const foreign = (u) => u >= 0 && u !== id;
      for (let k = 0; k < 4; k++) {
        if (k === (d + 2) % 4) continue;
        if (k !== d && (foreign(usedH[c]) || foreign(usedV[c]))) continue; // no corner on another line
        const nx = cx + DIRS[k][0], ny = cy + DIRS[k][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx, flat = k % 2 === 0;
        if (blocked[n] && !goals.has(n)) continue;
        if (own?.has(n) && !inside(n)) continue;
        if (foreign(flat ? usedH[n] : usedV[n]) || foreign(flat ? usedH[c] : usedV[c])) continue;
        const cross = foreign(flat ? usedV[n] : usedH[n]);
        const g2 = g + 1 + (k !== d ? 5 : 0) + (cross ? 8 : 0) + cost[n] + (exitOf.has(n) && exitOf.get(n) !== todo[id].id ? 12 : 0) + (away && inside(n) ? 4 : 0);
        if (g2 < dist[n * 4 + k] - 1e-6) { dist[n * 4 + k] = g2; from[n * 4 + k] = s; push(g2 + h(n), n * 4 + k); }
      }
    }
    return null;
  }
  // unit edges → long segments and junctions
  function trace(edges) {
    const segs = [], count = new Map();
    for (const e of edges) {
      const [a, b] = e.split(',').map(Number);
      for (const c of [a, b]) count.set(c, (count.get(c) || 0) + 1);
      const step = b - a;
      if (!edges.has(`${a - step},${a}`)) { // the start of a run
        let end = b;
        while (edges.has(`${end},${end + step}`)) end += step;
        segs.push([...pt(a), ...pt(end)]);
      }
    }
    return { segs, dots: [...count].filter(([, n]) => n > 2).map(([c]) => pt(c)) };
  }
  return { wires, symbols, spots, frame, box: { x0, y0, x1, y1 } };
}
function titleBox(p) {
  const w = Math.max(textW(p.block.label, 3.7), textW(cut(p.block.sub, 40), 2.9), p.w);
  const c = p.x + p.w / 2;
  return { x0: c - w / 2, x1: c + w / 2 };
}

// ---------------------------------------------------------------- the page
export const THEMES = {
  blueprint: { page: '#1b4a8c', fine: '#28589b', grid: '#366aad', ink: '#f3f7fd', soft: '#b7cce9', power: '#ffbfa3', hot: '#ffe27a', fill: '#1b4a8c' },
  paper: { page: '#fbfaf4', fine: '#f0f1ee', grid: '#dde4ec', ink: '#1f4fa8', soft: '#5876b0', power: '#c2362b', hot: '#e0472f', fill: '#fbfaf4' },
};
const FONT = "'Architects Daughter', 'Segoe Print', 'Comic Sans MS', cursive";

// info: { title, variant, board, cables: [{ n, name, text, ok, from }], checks: [{ ok, text }] }
export function svg(nl, plan, art, { theme = 'blueprint', info = {}, hand = theme === 'paper', live = false, css = '', page } = {}) {
  const c = { ...THEMES[theme], ...(page ? { page, fill: page } : {}) };
  const f = (n) => +n.toFixed(2);
  const text = (x, y, t, { size = 3.3, a = 'start', cls = '' } = {}) => `<text x="${f(x)}" y="${f(y)}" font-size="${size}" text-anchor="${a}"${cls ? ` class="${cls}"` : ''}>${esc(t)}</text>`;
  const line = (d, cls, extra = '') => `<path class="${cls}" d="${d}"${extra}/>`;
  const color = (n) => (n.kind === 'power' ? ' pw' : '');
  const lines = [], shapes = [], words = [], hits = [];

  // the lines
  for (const w of art.wires) {
    const d = w.segs.map(([x0, y0, x1, y1]) => `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`).join('');
    const s = w.straight.map(([a, b]) => `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`).join('');
    lines.push(`<g data-node="${esc(w.node.id)}">${d ? line(d, `w${color(w.node)}`) : ''}${s ? line(s, `w${color(w.node)}`, ' stroke-dasharray="2 1.5"') : ''}${
      w.dots.map(([x, y]) => `<circle class="dot${color(w.node)}" cx="${f(x)}" cy="${f(y)}" r="0.9"/>`).join('')}</g>`);
    if (live) hits.push(`<path class="hit" data-wire="${esc(w.node.id)}" d="${d}${s}"/>`);
  }
  for (const s of art.symbols) {
    const [vx, vy] = DIRS[s.d], n = s.node, g = [], flag = n.label && !n.symbol;
    const at = (along, aside = 0) => `${f(s.x + vx * along - vy * aside)} ${f(s.y + vy * along + vx * aside)}`; // from the pin
    let word = '', end = STUB;
    if (n.kind === 'ground') {
      const x = s.x + vx * STUB;
      g.push(line(vx ? `M${at(0)}H${f(x)}V${f(s.y + 1.6)}M${f(x - 2.2)} ${f(s.y + 1.6)}h4.4M${f(x - 1.4)} ${f(s.y + 2.6)}h2.8M${f(x - 0.6)} ${f(s.y + 3.6)}h1.2`
        : `M${at(0)}L${at(4)}M${at(4, -2.2)}L${at(4, 2.2)}M${at(5, -1.4)}L${at(5, 1.4)}M${at(6, -0.6)}L${at(6, 0.6)}`, 'w'));
    } else if (flag) { // a flag with the name in it, pointing at its pin
      end = 3 + flagLen(n);
      g.push(line(`M${at(0)}L${at(3)}L${at(5, -2.2)}L${at(end, -2.2)}L${at(end, 2.2)}L${at(5, 2.2)}L${at(3)}`, `w${color(n)}`));
      const mid = [s.x + vx * (end + 4.2) / 2, s.y + vy * (end + 4.2) / 2];
      word = vx ? text(mid[0], mid[1] + 1.1, n.title, { a: 'middle', cls: n.kind === 'power' ? 'pwt' : '' })
        : `<g transform="rotate(-90 ${f(mid[0])} ${f(mid[1])})">${text(mid[0], mid[1] + 1.1, n.title, { a: 'middle', cls: n.kind === 'power' ? 'pwt' : '' })}</g>`;
    } else {
      g.push(line(`M${at(0)}L${at(STUB)}M${at(STUB - 1.3, -1)}L${at(STUB)}L${at(STUB - 1.3, 1)}`, 'w pw'));
      word = vx ? text(s.x + vx * (STUB + 1.2), s.y + 1.1, n.title, { a: vx > 0 ? 'start' : 'end', cls: 'pwt' })
        : text(s.x, s.y + vy * (STUB + 1) + (vy > 0 ? 2.6 : 0), n.title, { a: 'middle', cls: 'pwt' });
      end = vx ? STUB + nameW(n.title) + 1.2 : STUB + 3;
    }
    const mine = `data-node="${esc(n.id)}" data-sym="${esc(s.key)}"`;
    lines.push(`<g ${mine}>${g.join('')}</g>`);
    if (word) words.push(`<g ${mine}>${word}</g>`);
    if (live) hits.push(`<path class="hit${flag ? ' flag' : ''}" data-wire="${esc(n.id)}" data-pin-of="${esc(s.key)}" d="M${at(2.5)}L${at(end)}${n.kind === 'ground' && vx ? `v3M${f(s.x + vx * STUB - 2.2)} ${f(s.y + 2.6)}h4.4` : ''}"/>`);
  }

  // the perfboard and the connectors where the cables reach it
  if (art.frame) {
    const r = art.frame;
    shapes.push(`<rect class="frame" x="${f(r.x0)}" y="${f(r.y0)}" width="${f(r.x1 - r.x0)}" height="${f(r.y1 - r.y0)}"/>`);
    words.push(text(r.x0 + 2.5, r.y0 + 4.6, info.board || tr('Perfboard'), { size: 2.9, cls: 'soft' }));
    if (live) { // the way in, on screen only
      const t = tr('Open the perfboard'), wide = Math.max(29, textW(t, 2.7) + 2), x = r.x1 - wide - 1.5, y = r.y0 + 1.6;
      hits.push(`<g class="openboard" data-open-board tabindex="0" role="button" aria-label="${esc(t)}"><rect x="${f(x)}" y="${f(y)}" width="${f(wide)}" height="5.4" rx="1.4"/><text x="${f(x + wide / 2)}" y="${f(y + 3.7)}" text-anchor="middle" font-size="2.7">${esc(t)}</text></g>`);
    }
    const plugs = [];
    for (const w of art.wires) for (const x of w.cross) { const l = nl.plugOf.get(x.key); if (l) plugs.push({ ...x, item: l.slice(1).split('.')[0] }); }
    plugs.sort((a, b) => a.flat - b.flat || (a.flat ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
    const runs = [];
    for (const p of plugs) {
      const last = runs.at(-1), q = last?.at(-1);
      const close = q && q.flat === p.flat && q.item === p.item && (p.flat ? q.x === p.x && p.y - q.y <= ROW * 2 : q.y === p.y && p.x - q.x <= ROW * 2);
      if (close) last.push(p); else runs.push([p]);
    }
    for (const run of runs) {
      const a = run[0], b = run.at(-1);
      shapes.push(a.flat ? `<rect class="plug" x="${f(a.x - 1.2)}" y="${f(a.y - 1.6)}" width="2.4" height="${f(b.y - a.y + 3.2)}"/>`
        : `<rect class="plug" x="${f(a.x - 1.6)}" y="${f(a.y - 1.2)}" width="${f(b.x - a.x + 3.2)}" height="2.4"/>`);
    }
  }

  // the blocks
  const wired = (k) => (nl.nodeOf.get(k)?.pins.length || 0) > 1;
  function drawPin(k, end = false) { // end: of a symbol, where the line simply arrives
    const s = art.spots.get(k), pin = nl.pins.get(k), on = wired(k);
    if (live && pin.role !== 'usb-c') {
      const goes = on ? nl.nodeOf.get(k).pins.filter((x) => x !== k).map((x) => `${nl.pins.get(x).block.label} ${nl.pins.get(x).pin}`).slice(0, 3).join(', ') : '';
      hits.push(`<circle class="hit pinhit" data-pin="${esc(k)}"${end ? ` data-tip="${esc(pin.pin)}"` : ''} cx="${f(s.x)}" cy="${f(s.y)}" r="${end ? 2.4 : 2.8}" tabindex="0" role="button" aria-label="${esc(goes ? tr('{pin}, connected to {g}', { pin: `${pin.block.label} ${pin.pin}`, g: goes }) : tr('{pin}, not connected', { pin: `${pin.block.label} ${pin.pin}` }))}"/>`);
    }
    return `<circle class="pin${on ? ' on' : ''}${end ? ' end' : ''}" data-dot="${esc(k)}" cx="${f(s.x)}" cy="${f(s.y)}" r="${on ? 0.95 : 0.8}"/>`;
  }
  function drawSymbol(p) {
    const b = p.block, s = SYMBOLS[b.sym], [cx, cy] = centre(p), key = esc(b.key);
    shapes.push(`<g data-body="${key}"><g transform="translate(${f(cx)} ${f(cy)}) rotate(${p.turn * 90})">${s.ring ? `<circle class="w" cx="${s.ring[0]}" cy="${s.ring[1]}" r="${s.ring[2]}"/>` : ''}${line(s.d, 'w')}${s.solid ? `<path class="solid" d="${s.solid}"/>` : ''}</g></g>`);
    words.push(`<g data-words="${key}">${symbolText(p).map((t) => text(t.x, t.y, t.t, { a: t.a })).join('')}${p.pins.map((k) => drawPin(k, true)).join('')}</g>`);
    if (live) for (const [x0, y0, x1, y1] of [[p.x - 1, p.y - 1, p.x + p.w + 1, p.y + p.h + 1], ...textBoxes(p)]) hits.push(`<rect class="grab" data-block="${key}" x="${f(x0)}" y="${f(y0)}" width="${f(x1 - x0)}" height="${f(y1 - y0)}"/>`);
  }
  for (const p of plan.values()) {
    const b = p.block, cx = p.x + p.w / 2;
    if (b.sym) { drawSymbol(p); continue; }
    shapes.push(`<g data-body="${esc(b.key)}"><rect class="block" x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}" rx="0.6"/></g>`);
    const t = [text(cx, p.y - 4.4, b.label, { size: 3.7, a: 'middle' })];
    if (b.sub) t.push(text(cx, p.y - 1.3, cut(b.sub, 40), { size: 2.9, a: 'middle', cls: 'soft' }));
    if (!b.sub) t[0] = text(cx, p.y - 1.8, b.label, { size: 3.7, a: 'middle' });
    if (live) hits.push(`<rect class="grab" data-block="${esc(b.key)}" x="${f(p.x)}" y="${f(p.y - TITLE)}" width="${f(p.w)}" height="${f(p.h + TITLE)}"/>`);
    for (const k of p.pins) {
      const s = art.spots.get(k), pin = nl.pins.get(k);
      t.push(text(s.x - DIRS[s.d][0] * 2.4, s.y + 1.05, pin.pin, { a: s.d ? 'start' : 'end', cls: wired(k) ? '' : 'soft' }), drawPin(k));
    }
    words.push(`<g data-words="${esc(b.key)}">${t.join('')}</g>`);
  }

  // which cable of the list each part goes with
  for (const k of info.cables || []) {
    const p = k.from && plan.get(k.from);
    const goes = (x) => { const n = nl.nodeOf.get(x); return n && !n.symbol && n.pins.length > 1; };
    const pin = p && (p.pins.find((x) => goes(x) && !nl.nodeOf.get(x).apart) || p.pins.find(goes));
    if (!pin) continue;
    const s = art.spots.get(pin), n = nl.nodeOf.get(pin), far = n.apart ? 3 + flagLen(n) + 3.4 : 14; // on its line, or after its label
    const x = s.x + DIRS[s.d][0] * far, y = s.y + DIRS[s.d][1] * far;
    words.push(`<circle class="ball" cx="${f(x)}" cy="${f(y)}" r="2.4"/>${text(x, y + 1.1, k.n, { a: 'middle' })}`);
  }

  // the drawing is made to fit; the frame and the boxes are the page's
  const m = fit(plan, art);
  const move = m.k === 1 && !m.x && !m.y ? '' : ` transform="translate(${f(m.x)} ${f(m.y)}) scale(${+m.k.toFixed(4)})"`;

  const [boxes, legend] = titleBlock(info, text, f, nl);
  const filter = hand ? ' filter="url(#ws-hand-${theme})"' : '';
  const tile = (id, size, stroke, width) => `<pattern id="ws-${id}-${theme}" width="${size}" height="${size}" patternUnits="userSpaceOnUse"><path d="M${size} 0H0V${size}" fill="none" stroke="${stroke}" stroke-width="${width}"/></pattern>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="wsheet ws-${theme}" viewBox="0 0 ${PAGE.w} ${PAGE.h}" width="${PAGE.w * 6}" height="${PAGE.h * 6}">
<style>${css}
.ws-${theme} text{font-family:${FONT};fill:${c.ink}}
.ws-${theme} .soft{fill:${c.soft}}.ws-${theme} .pwt{fill:${c.power}}.ws-${theme} .bad{fill:${c.power}}
.ws-${theme} .w{fill:none;stroke:${c.ink};stroke-width:.42;stroke-linecap:round;stroke-linejoin:round}.ws-${theme} .w.pw{stroke:${c.power}}
.ws-${theme} .dot{fill:${c.ink}}.ws-${theme} .dot.pw{fill:${c.power}}
.ws-${theme} .block{fill:${c.fill};stroke:${c.ink};stroke-width:.55}
.ws-${theme} .frame{fill:none;stroke:${c.ink};stroke-width:.35;stroke-dasharray:3 1.6}
.ws-${theme} .plug,.ws-${theme} .ball{fill:${c.fill};stroke:${c.ink};stroke-width:.42}
.ws-${theme} .pin{fill:${c.fill};stroke:${c.soft};stroke-width:.35}.ws-${theme} .pin.on{fill:${c.ink};stroke:${c.ink}}
.ws-${theme} .pin.end.on{fill:none;stroke:none}.ws-${theme} .solid{fill:${c.ink}}
.ws-${theme} .rule{fill:none;stroke:${c.ink};stroke-width:.3}.ws-${theme} .rule.b{stroke-width:.7}
.ws-${theme}{--ws-hot:${c.hot};--ws-ink:${c.ink}}
</style>
<defs>${tile('fine', 2, c.fine, 0.12)}${tile('grid', 10, c.grid, 0.2)}
<filter id="ws-hand-${theme}" x="-1%" y="-1%" width="102%" height="102%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="0.55"/></filter></defs>
<rect width="${PAGE.w}" height="${PAGE.h}" fill="${c.page}"/><rect width="${PAGE.w}" height="${PAGE.h}" fill="url(#ws-fine-${theme})"/><rect width="${PAGE.w}" height="${PAGE.h}" fill="url(#ws-grid-${theme})"/>
<g${filter}>${boxes}</g>${legend}
<g class="drawing"${move}><g${filter}><g class="lines">${lines.join('')}</g>${shapes.join('')}</g>${words.join('')}<g class="over"></g>${live ? hits.sort(byHit).join('') : ''}</g>
</svg>`;
}
const byHit = (a, b) => rankHit(a) - rankHit(b); // blocks under the lines, pins on top
const rankHit = (h) => (h.includes('data-block') ? 0 : h.includes('data-pin=') ? 2 : 1);
// how the drawing goes on the page: a crowded one is made smaller. page = drawing * k + (x, y)
function fit(plan, art) {
  const b = contentBox(plan, art), aw = AREA.x1 - AREA.x0, ah = AREA.y1 - AREA.y0;
  if (b.x0 >= AREA.x0 - 3 && b.y0 >= AREA.y0 - 3 && b.x1 <= AREA.x1 + 3 && b.y1 <= AREA.y1 + 3) return { k: 1, x: 0, y: 0 };
  const k = Math.min(1, aw / (b.x1 - b.x0), ah / (b.y1 - b.y0));
  return { k, x: (AREA.x0 + AREA.x1) / 2 - ((b.x0 + b.x1) / 2) * k, y: (AREA.y0 + AREA.y1) / 2 - ((b.y0 + b.y1) / 2) * k };
}
// where a block can go, its name included: all of the area one sees, in the units of the drawing
export function limits(plan, art) {
  const { k, x, y } = fit(plan, art);
  return { x0: (AREA.x0 - x) / k + 1, y0: (AREA.y0 - y) / k + TITLE + 1, x1: (AREA.x1 - x) / k - 1, y1: (AREA.y1 - y) / k - 1 };
}
function contentBox(plan, art) {
  const all = [...plan.values()];
  if (!all.length) return { ...AREA };
  const r = art.frame, boxes = [...all.map(extent), ...art.symbols.map((t) => t.box), ...(r ? [[r.x0, r.y0, r.x1, r.y1]] : []),
    ...art.wires.flatMap((w) => w.segs).map(([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)])];
  const least = (i) => Math.min(...boxes.map((b) => b[i])), most = (i) => Math.max(...boxes.map((b) => b[i]));
  return { x0: least(0), y0: least(1), x1: most(2), y1: most(3) };
}
// the frame of the page and its three boxes: cables, checks, title
function titleBlock(info, text, f, nl) {
  const X0 = 8, X1 = 289, Y0 = 8, Y1 = 202, T = 161, A = 122, B = 208;
  const boxes = `<rect class="rule b" x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}"/>
<path class="rule" d="M${X0} ${T}H${X1}M${A} ${T}V${Y1}M${B} ${T}V${Y1}M${B} ${T + 12}H${X1}M${B} ${T + 21.6}H${X1}M${B} ${T + 31.2}H${X1}"/>`;
  const out = [];
  const list = (x, title, rows, max) => {
    out.push(text(x + 3, T + 5.4, title, { size: 3.3, cls: 'soft' }));
    const shown = rows.length > max ? rows.slice(0, max - 1) : rows;
    shown.forEach((r, i) => out.push(text(x + 3, T + 11.4 + i * 5.2, r.text, { size: 3.4, cls: r.ok === false ? 'bad' : '' })));
    if (shown.length < rows.length) out.push(text(x + 3, T + 11.4 + shown.length * 5.2, tr('and {n} more', { n: rows.length - shown.length }), { size: 3.4, cls: 'soft' }));
  };
  const cables = (info.cables || []).map((c) => ({ ok: c.ok, text: cut(`${c.n}   ${c.name}, ${c.text}`, 66) }));
  list(X0, tr('Cables'), cables.length ? cables : [{ text: tr('None yet') }], 6);
  list(A, tr('Checks'), (info.checks || []).map((c) => ({ ok: c.ok, text: cut(c.text, 45) })), 6);
  out.push(text(B + 3, T + 8, cut(info.title || '', 32), { size: 4.8 }));
  [[tr('Variant'), info.variant || tr('Not saved yet')], [tr('Sheet'), tr('Wiring')], [tr('Connections'), String(nl.nodes.filter((n) => n.pins.length > 1).length)]].forEach(([a, b], i) => {
    const y = T + 18 + i * 9.6;
    out.push(text(B + 3, y, a, { cls: 'soft' }), text(B + 26, y, cut(b, 30), { size: 3.5 }));
  });
  return [boxes, out.join('')];
}
