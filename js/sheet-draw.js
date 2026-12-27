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

export const PAGE = { w: 297, h: 210 };
const AREA = { x0: 15, y0: 15, x1: 282, y1: 155 }; // the drawing; the boxes are below
const G = 2; // everything sits on a 2 mm grid
const ROW = 6; // between two pins
const TITLE = 8; // the name of a block and its line of specs, above it
const STUB = 6; // from a pin to its ground or supply symbol
const snap = (v) => Math.round(v / G) * G;
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const textW = (t, size) => String(t).length * size * 0.56;
const cut = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));

// ---------------------------------------------------------------- where things go
const drawn = (b) => b.pins; // every pin is drawn, connected or not
// the pins at the other end of the lines of a pin (symbols are not lines)
function partners(nl, key) {
  const n = nl.nodeOf.get(key);
  return !n || n.symbol ? [] : n.pins.filter((k) => k !== key).map((k) => nl.pins.get(k));
}
export function arrange(nl, stored = {}) {
  const blocks = nl.blocks;
  const place = new Map(); // key → { block, x, y, w, h, L, R }
  if (!blocks.length) return place;
  const linked = (b) => new Set(drawn(b).flatMap((p) => partners(nl, p.key)).map((p) => p.block).filter((o) => o !== b));
  const lines = (b) => drawn(b).filter((p) => partners(nl, p.key).some((o) => o.block !== b)).length;

  // the hub: the module everything goes to
  const hub = [...blocks].sort((a, b) => (b.category === 'boards') - (a.category === 'boards') || lines(b) - lines(a) || b.pins.length - a.pins.length)[0];
  // the row under it: the supply (cell, charger) and what is only on its way
  const near = linked(hub);
  const row = new Set(blocks.filter((b) => b !== hub && b.category === 'power'));
  for (const b of row) for (const o of linked(b)) if (o !== hub && !near.has(o) && !o.onBoard) row.add(o);
  const middle = blocks.filter((b) => b !== hub && !row.has(b) && b.onBoard);
  const sides = [[], []], load = [0, 0];
  for (const b of blocks.filter((x) => x !== hub && !row.has(x) && !x.onBoard).sort((a, b) => b.pins.length - a.pins.length)) {
    const s = load[0] <= load[1] ? 0 : 1;
    sides[s].push(b);
    load[s] += b.pins.length + 3;
  }

  const col = new Map([[hub, 0]]); // rough column of each block, to tell left from right
  middle.forEach((b) => col.set(b, 0));
  sides[0].forEach((b) => col.set(b, -1));
  sides[1].forEach((b) => col.set(b, 1));
  // the supply reads from the cell to the circuit
  const chain = [];
  const visit = (b) => { if (row.has(b) && !chain.includes(b)) { chain.push(b); for (const o of linked(b)) visit(o); } };
  [...row].sort((a, b) => b.pins.some((p) => p.role === 'battery+' && b.pins.length === 2) - a.pins.some((p) => p.role === 'battery+' && a.pins.length === 2)).forEach(visit);
  chain.forEach((b, i) => col.set(b, i / 10 - 0.1));
  const xOf = (b) => (stored[b.key]?.at ? stored[b.key].at[0] - (AREA.x0 + AREA.x1) / 2 : col.get(b) * 100);

  // which side of its block each pin goes to
  const rank = new Map(); // order of the pins of the hub: the order of what they go to
  [...sides[0], ...sides[1], ...middle, ...chain].forEach((b, i) => b.pins.forEach((p, k) => rank.set(p.key, i * 100 + k)));
  const split = (b) => {
    if (b.comps) return [b.comps.map((c) => `${b.key}.${c.a}`), b.comps.map((c) => `${b.key}.${c.b}`)];
    const own = stored[b.key]?.pins;
    if (own) {
      const all = b.pins.map((p) => p.key), was = own.flat();
      return [own[0].filter((k) => all.includes(k)), [...own[1].filter((k) => all.includes(k)), ...all.filter((k) => !was.includes(k))]];
    }
    const L = [], R = [], rest = [];
    for (const p of b.pins) {
      const o = partners(nl, p.key).filter((x) => x.block !== b);
      if (!o.length) { rest.push(p.key); continue; }
      (o.reduce((s, x) => s + xOf(x.block) - xOf(b), 0) < 0 ? L : R).push(p.key);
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
  const make = (b) => {
    const [L, R] = split(b);
    const name = (k) => nl.pins.get(k).pin;
    const wide = (l) => Math.max(0, ...l.map((k) => textW(name(k), 3.3)));
    const w = b.comps ? 30 : Math.max(b.onBoard && b.kind === 'module' ? 36 : 22, Math.ceil((wide(L) + wide(R) + 12) / 4) * 4);
    const h = (Math.max(L.length, R.length, 1) - 1) * ROW + 8;
    const it = { block: b, x: 0, y: 0, w, h, L, R };
    place.set(b, it);
    return it;
  };
  blocks.forEach(make);

  // positions: the hub in the middle, the passives under it, the others around
  const cx = snap((AREA.x0 + AREA.x1) / 2);
  const at = (b, x, y) => { const p = place.get(b); [p.x, p.y] = stored[b.key]?.at || [snap(x), snap(y)]; };
  const H = place.get(hub);
  const top = AREA.y0 + (hub.onBoard ? 17 : 13);
  at(hub, cx - H.w / 2, top);
  let y = top + H.h + TITLE + 4;
  for (const b of middle) { const p = place.get(b); at(b, cx - p.w / 2, y); y += p.h + TITLE + 4; }
  sides.forEach((list, s) => {
    let sy = top;
    for (const b of list) {
      const p = place.get(b);
      at(b, s ? AREA.x1 - p.w - 8 : AREA.x0 + 8, sy);
      sy += p.h + TITLE + 6;
    }
    y = Math.max(y, sy);
  });
  if (chain.length) {
    const gap = 30, total = chain.reduce((s, b) => s + place.get(b).w, 0) + gap * (chain.length - 1);
    let x = Math.max(AREA.x0 + 8, cx - total / 2);
    for (const b of chain) { at(b, x, y + 4); x += place.get(b).w + gap; }
  }
  // something new among blocks placed by hand: the nearest free spot
  const boxOf = (p, m = 0) => [p.x - m, p.y - TITLE - m, p.x + p.w + m, p.y + p.h + m];
  const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const fixed = [...place.values()].filter((p) => stored[p.block.key]?.at);
  if (fixed.length) for (const p of place.values()) {
    if (fixed.includes(p)) continue;
    const home = [p.x, p.y];
    let best = null, bd = Infinity;
    for (let yy = AREA.y0 + TITLE; yy + p.h <= AREA.y1; yy += G) for (let xx = AREA.x0 + 4; xx + p.w <= AREA.x1 - 4; xx += G) {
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
export const freeze = (plan) => Object.fromEntries([...plan].map(([k, p]) => [k, { at: [p.x, p.y], ...(p.block.comps ? {} : { pins: [p.L, p.R] }) }]));

// { x, y, dir } of every pin; dir -1: it leaves to the left
function pinSpots(plan) {
  const spots = new Map();
  for (const p of plan.values()) for (const [list, dir] of [[p.L, -1], [p.R, 1]]) {
    list.forEach((k, i) => spots.set(k, { x: dir < 0 ? p.x : p.x + p.w, y: p.y + 4 + i * ROW, dir }));
  }
  return spots;
}
function frameOf(plan) {
  const on = [...plan.values()].filter((p) => p.block.onBoard);
  if (!on.length) return null;
  const x0 = Math.min(...on.map((p) => p.x)) - 26, x1 = Math.max(...on.map((p) => p.x + p.w)) + 26;
  // halfway between two grid lines: no wire ever runs along it
  return { x0: snap(x0) - 1, y0: snap(Math.min(...on.map((p) => p.y)) - TITLE - 6) - 1, x1: snap(x1) + 1, y1: snap(Math.max(...on.map((p) => p.y + p.h)) + 4) + 1 };
}

// ---------------------------------------------------------------- the lines
// Every connection is an orthogonal path found on the grid (A*): around the
// blocks, few corners, never along another line, crossings only when needed.
// A connection of several pins grows as a tree, with a dot at each junction.
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export function route(nl, plan) {
  const spots = pinSpots(plan), frame = frameOf(plan);
  const all = [...plan.values()];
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
    const t = titleBox(p);
    fill(t.x0, p.y - TITLE + 1, t.x1, p.y, (c) => { blocked[c] = 1; });
    fill(p.x - 2, p.y - 2, p.x + p.w + 2, p.y + p.h + 2, (c) => { cost[c] += 1.5; });
  }
  // the ground and supply symbols, and room to leave each pin
  const symbols = [];
  for (const [key, s] of spots) {
    const n = nl.nodeOf.get(key);
    if (n?.symbol) {
      const len = n.kind === 'ground' ? STUB + 3 : STUB + textW(n.name, 3.3) + 2;
      symbols.push({ key, node: n, ...s });
      fill(Math.min(s.x, s.x + s.dir * len), s.y - 1, Math.max(s.x, s.x + s.dir * len), s.y + (n.kind === 'ground' ? 5 : 1), (c) => { blocked[c] = 1; });
    } else if (n?.pins.length > 1) fill(Math.min(s.x, s.x + s.dir * 4), s.y, Math.max(s.x, s.x + s.dir * 4), s.y, (c) => { exitOf.set(c, n.id); });
  }

  const wires = [];
  const todo = nl.nodes.filter((n) => !n.symbol && n.pins.length > 1 && n.pins.every((k) => spots.has(k)));
  const span = (n) => { const [a, b] = n.pins.map((k) => spots.get(k)); return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) * 3 + n.pins.length * 50; };
  todo.sort((a, b) => span(a) - span(b));
  const inside = (c) => { const x = ox + (c % W) * G, y = oy + Math.floor(c / W) * G; return x > frame.x0 && x < frame.x1 && y > frame.y0 && y < frame.y1; };

  const pt = (c) => [ox + (c % W) * G, oy + Math.floor(c / W) * G];

  todo.forEach((node, id) => {
    const exits = node.pins.map((k) => { const s = spots.get(k); return { key: k, s, pin: cell(s.x, s.y), out: cell(s.x + s.dir * G, s.y), d: s.dir > 0 ? 0 : 2 }; });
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
    const x = s.x + s.dir * STUB, g = [];
    if (s.node.kind === 'ground') {
      g.push(line(`M${f(s.x)} ${f(s.y)}H${f(x)}V${f(s.y + 1.6)}M${f(x - 2.2)} ${f(s.y + 1.6)}h4.4M${f(x - 1.4)} ${f(s.y + 2.6)}h2.8M${f(x - 0.6)} ${f(s.y + 3.6)}h1.2`, 'w'));
    } else {
      g.push(line(`M${f(s.x)} ${f(s.y)}H${f(x)}M${f(x - s.dir * 1.3)} ${f(s.y - 1)}L${f(x)} ${f(s.y)}L${f(x - s.dir * 1.3)} ${f(s.y + 1)}`, 'w pw'));
      words.push(text(x + s.dir * 1.2, s.y + 1.1, s.node.name, { a: s.dir > 0 ? 'start' : 'end', cls: 'pwt' }));
    }
    lines.push(`<g data-node="${esc(s.node.id)}" data-sym="${esc(s.key)}">${g.join('')}</g>`);
    if (live) hits.push(`<path class="hit" data-wire="${esc(s.node.id)}" data-pin-of="${esc(s.key)}" d="M${f(s.x + s.dir * 2.5)} ${f(s.y)}H${f(x)}${s.node.kind === 'ground' ? `v3M${f(x - 2.2)} ${f(s.y + 2.6)}h4.4` : `h${f(s.dir * (textW(s.node.name, 3.3) + 1.2))}`}"/>`);
  }

  // the perfboard and the connectors where the cables reach it
  if (art.frame) {
    const r = art.frame;
    shapes.push(`<rect class="frame" x="${f(r.x0)}" y="${f(r.y0)}" width="${f(r.x1 - r.x0)}" height="${f(r.y1 - r.y0)}"/>`);
    words.push(text(r.x0 + 2.5, r.y0 + 4.6, info.board || 'Perfboard', { size: 2.9, cls: 'soft' }));
    if (live) { // the way in, on screen only
      const x = r.x1 - 30.5, y = r.y0 + 1.6;
      hits.push(`<g class="openboard" data-open-board tabindex="0" role="button" aria-label="Open the perfboard"><rect x="${f(x)}" y="${f(y)}" width="29" height="5.4" rx="1.4"/><text x="${f(x + 14.5)}" y="${f(y + 3.7)}" text-anchor="middle" font-size="2.7">Open the perfboard</text></g>`);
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
  for (const p of plan.values()) {
    const b = p.block, cx = p.x + p.w / 2;
    const g = [`<rect class="block" x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}" rx="0.6"/>`];
    if (b.comps) b.comps.forEach((k, i) => {
      const y = p.y + 4 + i * ROW;
      g.push(k.type === 'resistor'
        ? line(`M${f(p.x)} ${f(y)}H${f(cx - 5)}M${f(cx + 5)} ${f(y)}H${f(p.x + p.w)}M${f(cx - 5)} ${f(y - 1.5)}h10v3h-10z`, 'w')
        : line(`M${f(p.x)} ${f(y)}H${f(cx - 0.8)}M${f(cx + 0.8)} ${f(y)}H${f(p.x + p.w)}M${f(cx - 0.8)} ${f(y - 2)}v4M${f(cx + 0.8)} ${f(y - 2)}v4`, 'w'));
    });
    shapes.push(`<g data-body="${esc(b.key)}">${g.join('')}</g>`);
    const t = [text(cx, p.y - 4.4, b.label, { size: 3.7, a: 'middle' })];
    if (b.sub) t.push(text(cx, p.y - 1.3, cut(b.sub, 40), { size: 2.9, a: 'middle', cls: 'soft' }));
    if (!b.sub) t[0] = text(cx, p.y - 1.8, b.label, { size: 3.7, a: 'middle' });
    if (live) hits.push(`<rect class="grab" data-block="${esc(b.key)}" x="${f(p.x)}" y="${f(p.y - TITLE)}" width="${f(p.w)}" height="${f(p.h + TITLE)}"/>`);
    for (const [list, dir] of [[p.L, -1], [p.R, 1]]) for (const k of list) {
      const s = art.spots.get(k), pin = nl.pins.get(k), node = nl.nodeOf.get(k);
      const on = (node?.pins.length || 0) > 1, usb = pin.role === 'usb-c';
      if (!b.comps) t.push(text(s.x - dir * 2.4, s.y + 1.05, pin.pin, { a: dir > 0 ? 'end' : 'start', cls: on ? '' : 'soft' }));
      t.push(`<circle class="pin${on ? ' on' : ''}" data-dot="${esc(k)}" cx="${f(s.x)}" cy="${f(s.y)}" r="${on ? 0.95 : 0.8}"/>`);
      if (live && !usb) {
        const goes = on ? node.pins.filter((x) => x !== k).map((x) => `${nl.pins.get(x).block.label} ${nl.pins.get(x).pin}`).slice(0, 3).join(', ') : '';
        hits.push(`<circle class="hit pinhit" data-pin="${esc(k)}" cx="${f(s.x)}" cy="${f(s.y)}" r="2.8" tabindex="0" role="button" aria-label="${esc(`${b.label} ${pin.pin}${goes ? `, connected to ${goes}` : ', not connected'}`)}"/>`);
      }
    }
    words.push(`<g data-words="${esc(b.key)}">${t.join('')}</g>`);
  }

  // which cable of the list each part goes with
  for (const k of info.cables || []) {
    const p = k.from && plan.get(k.from);
    const pin = p && [...p.L, ...p.R].find((x) => { const n = nl.nodeOf.get(x); return n && !n.symbol && n.pins.length > 1; });
    if (!pin) continue;
    const s = art.spots.get(pin), x = s.x + s.dir * 14;
    words.push(`<circle class="ball" cx="${f(x)}" cy="${f(s.y)}" r="2.4"/>${text(x, s.y + 1.1, k.n, { a: 'middle' })}`);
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
  const t = all.map(titleBox), r = art.frame, segs = art.wires.flatMap((w) => w.segs);
  return {
    x0: Math.min(...all.map((p) => p.x), ...t.map((b) => b.x0), ...(r ? [r.x0] : []), ...segs.map((s) => Math.min(s[0], s[2]))),
    x1: Math.max(...all.map((p) => p.x + p.w), ...t.map((b) => b.x1), ...(r ? [r.x1] : []), ...segs.map((s) => Math.max(s[0], s[2]))),
    y0: Math.min(...all.map((p) => p.y - TITLE), ...(r ? [r.y0] : []), ...segs.map((s) => Math.min(s[1], s[3]))),
    y1: Math.max(...all.map((p) => p.y + p.h), ...(r ? [r.y1] : []), ...segs.map((s) => Math.max(s[1], s[3]))),
  };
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
    if (shown.length < rows.length) out.push(text(x + 3, T + 11.4 + shown.length * 5.2, `and ${rows.length - shown.length} more`, { size: 3.4, cls: 'soft' }));
  };
  const cables = (info.cables || []).map((c) => ({ ok: c.ok, text: cut(`${c.n}   ${c.name}, ${c.text}`, 66) }));
  list(X0, 'Cables', cables.length ? cables : [{ text: 'None yet' }], 6);
  list(A, 'Checks', (info.checks || []).map((c) => ({ ok: c.ok, text: cut(c.text, 45) })), 6);
  out.push(text(B + 3, T + 8, cut(info.title || '', 32), { size: 4.8 }));
  [['Variant', info.variant || 'Not saved yet'], ['Sheet', 'Wiring'], ['Connections', String(nl.nodes.filter((n) => n.pins.length > 1).length)]].forEach(([a, b], i) => {
    const y = T + 18 + i * 9.6;
    out.push(text(B + 3, y, a, { cls: 'soft' }), text(B + 26, y, cut(b, 30), { size: 3.5 }));
  });
  return [boxes, out.join('')];
}
