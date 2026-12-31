// The connections of a project, as a person thinks of them: "the screen's BUSY
// goes to GPIO10". In dryfit.json that is physical: a cable (`wires`) from the
// screen to a header of the perfboard, then a wire under the board (`nets`).
// This module reads one from the other, and writes the physical part when a
// connection is made or removed. It only touches the project data (no scene,
// no page), so it runs in Node too: tests/wiring.test.mjs.
//
// A pin has a key: 'screen.BUSY' for a part, '@esp.GPIO10' for something mounted
// on the perfboard. The board's headers and pads are not pins of the sheet:
// they are the links between a cable and the board.
//
//   env = { boardId, meta(partId), layout, describe(items), options?(id) }
//     layout, describe: only to find room for a new connector on the board
//     options: those in use, the variant's included; else the project's

import { tr, mark } from './i18n.js';

const GROUND = new Set(['ground']);
const SUPPLY = new Set(['power', 'power-out', 'battery+']);
const LINKS = new Set(['header', 'pads']);
// parts whose cable is soldered on pads; the others plug on a header
const SOLDERED = new Set(['switches', 'power']);
const clone = (o) => JSON.parse(JSON.stringify(o));
const boardOf = (pr, env) => (env.boardId ? pr.parts[env.boardId] : null);
const plain = (name = '') => name.replace(/^the /i, '').replace(/^./, (c) => c.toUpperCase());

// ---------------------------------------------------------------- reading
export function keyOf(pr, env, ref) {
  if (!ref) return null;
  const [id, pin] = ref;
  if (id === env.boardId) return `@${pin}`;
  if (pr.parts[id]) return `${id}.${pin}`;
  return boardOf(pr, env)?.items?.[id] ? `@${id}.${pin}` : null;
}
const refOf = (env, key) => {
  const k = key.indexOf('.');
  return key[0] === '@' ? [env.boardId, key.slice(1)] : [key.slice(0, k), key.slice(k + 1)];
};
const split = (key) => { const k = key.indexOf('.'); return [key.slice(0, k), key.slice(k + 1)]; };

// Everything that has pins to connect: the parts, the modules and the passives
// of the perfboard. [{ key, label, sub, kind, category, onBoard, pins: [{key, pin, role}], comps?, symbol?, value? }]
// symbol: the schematic symbol of the part, from its part.json; value: the colour of an LED.
export function blocksOf(pr, env) {
  const out = [];
  const symbolOf = (id, def, m) => {
    if (!m?.symbol) return {};
    const value = (env.options?.(id) || def.options)?.color ?? m.options?.color?.default;
    return { symbol: m.symbol, ...(value ? { value } : {}) };
  };
  for (const [id, def] of Object.entries(pr.parts)) {
    if (id === env.boardId) continue;
    const m = env.meta(def.part);
    const pins = Object.entries(m?.pins || {}).map(([pin, p]) => ({ key: `${id}.${pin}`, pin, role: p.role }));
    if (pins.length) out.push({ key: id, id, label: def.label || m.name, sub: def.info?.sub || '', kind: 'part', category: m.category, onBoard: false, pins, ...symbolOf(id, def, m) });
  }
  for (const [id, it] of Object.entries(boardOf(pr, env)?.items || {})) {
    const base = { key: `@${id}`, id, label: it.label || (it.kind === 'passives' && /^[a-z]\d+$/i.test(id) ? id.toUpperCase() : plain(it.name)) || id, sub: it.info?.sub || '', onBoard: true };
    if (it.kind === 'module') {
      const m = env.meta(it.part);
      const pins = m.footprint.rows.flatMap((r) => r.pins).map((pin) => ({ key: `@${id}.${pin}`, pin, role: m.pins?.[pin]?.role }));
      out.push({ ...base, kind: 'module', category: m.category, pins, ...symbolOf(id, it, m) });
    } else if (it.kind === 'passives') {
      const at = (h) => Object.keys(it.pins).find((p) => it.pins[p][0] === h[0] && it.pins[p][1] === h[1]);
      const comps = (it.parts || []).map((p) => ({ type: p.type, value: p.value, a: at(p.from), b: at(p.to) })).filter((c) => c.a && c.b);
      out.push({ ...base, kind: 'passives', category: 'passives', sub: it.silkscreen?.text || base.sub,
        pins: Object.keys(it.pins).map((pin) => ({ key: `@${id}.${pin}`, pin })), comps });
    }
  }
  return out;
}

// { blocks, pins: Map key → pin (with its block), nodes: [{ id, kind, name, symbol, label, title, apart, pins, links, wires }], nodeOf, plugOf }
// kind: 'ground' | 'power' | 'signal'. symbol: too many pins for lines, each one
// gets the symbol of the node instead (ground, 3.3 V), as on any schematic.
// label: the name a person gave it, to draw it without lines too (sheet.labels).
// apart: no lines, one way or the other; title: the name its pins then carry.
// links: the pins of the board's headers and pads it goes through.
export function netlist(pr, env) {
  const blocks = blocksOf(pr, env);
  const pins = new Map();
  for (const b of blocks) for (const p of b.pins) pins.set(p.key, { ...p, block: b });
  const up = new Map();
  const find = (k) => { if (!up.has(k)) up.set(k, k); while (up.get(k) !== k) k = up.get(k); return k; };
  const join = (a, b) => { up.set(find(a), find(b)); };
  const items = boardOf(pr, env)?.items || {};
  const known = (k) => pins.has(k) || (k?.[0] === '@' && !!items[split(k.slice(1))[0]]);
  const ends = (pr.wires || []).map((w) => [keyOf(pr, env, w.from), keyOf(pr, env, w.to)]);
  for (const [a, b] of ends) if (known(a) && known(b)) join(a, b);
  const nets = boardOf(pr, env)?.nets || [];
  for (const n of nets) { const ks = n.pins.map((p) => `@${p}`).filter(known); ks.forEach((k) => join(ks[0], k)); }

  const byRoot = new Map();
  for (const k of [...up.keys()]) {
    const r = find(k);
    if (!byRoot.has(r)) byRoot.set(r, { pins: [], links: [], wires: [] });
    byRoot.get(r)[pins.has(k) ? 'pins' : 'links'].push(k);
  }
  ends.forEach(([a, b], i) => { if (known(a) && known(b)) byRoot.get(find(a)).wires.push(i); });
  const order = new Map([...pins.keys()].map((k, i) => [k, i]));
  const nodes = [];
  for (const n of byRoot.values()) {
    if (!n.pins.length) continue;
    n.pins.sort((a, b) => order.get(a) - order.get(b));
    const roles = n.pins.map((k) => pins.get(k).role);
    n.id = n.pins[0];
    n.kind = roles.some((r) => GROUND.has(r)) ? 'ground' : roles.some((r) => SUPPLY.has(r)) ? 'power' : 'signal';
    const all = [...n.pins, ...n.links];
    const net = nets.find((x) => x.pins.some((p) => all.includes(`@${p}`)));
    n.name = net?.name || (n.kind === 'ground' ? mark('Ground') : pins.get(n.pins[0]).pin);
    n.symbol = n.kind === 'ground' ? n.pins.length > 1 : n.kind === 'power' && n.pins.length > 2;
    nodes.push(n);
  }
  nodes.sort((a, b) => order.get(a.id) - order.get(b.id));
  // a label is kept with the pins it was on: it belongs to the connection that has most of them
  for (const [name, on] of Object.entries(pr.sheet?.labels || {})) {
    let best = null, most = 0;
    for (const n of nodes) {
      if (n.kind === 'ground' || n.pins.length < 2 || n.label) continue;
      const k = n.pins.filter((p) => on.includes(p)).length;
      if (k > most) { best = n; most = k; }
    }
    if (best) best.label = name;
  }
  for (const n of nodes) { n.title = n.label || n.name; n.apart = n.symbol || !!n.label; }
  const nodeOf = new Map();
  for (const n of nodes) for (const k of [...n.pins, ...n.links]) nodeOf.set(k, n);
  // the pin of the board's connector where the cable of a part's pin ends
  const plugOf = new Map();
  for (const [a, b] of ends) for (const [p, l] of [[a, b], [b, a]]) if (pins.has(p) && known(l) && !pins.has(l)) plugOf.set(p, l);
  return { blocks, pins, nodes, nodeOf, plugOf };
}

// 'esp.GPIO10', 'screen.BUSY' or a key → the key of an existing pin
export function resolvePin(pr, env, text) {
  const { pins, blocks } = netlist(pr, env);
  const t = Array.isArray(text) ? text.join('.') : String(text);
  const bare = env.boardId && t.startsWith(`${env.boardId}.`) ? t.slice(env.boardId.length + 1) : t;
  for (const k of [t, `@${t}`, `@${bare}`]) if (pins.has(k)) return k;
  if (t[0] === '@' && linkPins(pr, env).includes(t)) return t; // a pin of a header, a solder pad
  const b = blocks.find((x) => x.id === split(bare)[0]);
  throw new Error(b ? `${b.id} has no pin ${split(bare)[1]} (pins: ${b.pins.map((p) => p.pin).join(', ')})`
    : `no part ${split(bare)[0]} to connect (${blocks.map((x) => x.id).join(', ') || 'none has pins'})`);
}
// what to show for a connection: the names people gave stay as they are, only dryfit's own
// 'Ground' is translated (it stays in English in dryfit.json, where labelled() finds it)
export const titleOf = (n) => (n.title === 'Ground' && n.kind === 'ground' ? tr('Ground') : n.title);
export const pinName = (nl, key) => { const p = nl.pins.get(key); return p ? `${p.block.label} ${p.pin}` : key.replace(/^@/, ''); };
const namesOf = (it) => (Array.isArray(it.pins) ? it.pins : Object.keys(it.pins || {}));
// the pins of the board's headers and pads: not on the sheet, but wires go there
function linkPins(pr, env) {
  return Object.entries(boardOf(pr, env)?.items || {}).filter(([, it]) => LINKS.has(it.kind)).flatMap(([id, it]) => namesOf(it).map((p) => `@${id}.${p}`));
}

// ---------------------------------------------------------------- labels
// A connection drawn as a name at each of its pins instead of lines. Only the
// drawing changes: project.sheet.labels = { name: [its pins] }.
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
export const labelled = (nl, name) => nl.nodes.filter((n) => n.apart && n.pins.length > 1 && sameName(n.title, String(name).trim()));
// the name to start from: the one of the net, unless it says nothing (the legs of a resistor)
export function defaultLabel(nl, node) {
  const says = (t) => t.length > 1 && !/^\d+$/.test(t);
  const pins = node.pins.map((k) => nl.pins.get(k));
  const best = pins.find((p) => p.block.category === 'boards') || pins.find((p) => says(p.pin)) || pins[0];
  const free = (t) => says(t) && !labelled(nl, t).some((n) => n !== node);
  const names = [node.name, best.pin, `${best.block.label} ${best.pin}`].map((t) => t.slice(0, 24));
  const found = names.find(free);
  if (found) return found;
  let n = 2;
  while (!free(`${names[1]} ${n}`)) n++;
  return `${names[1]} ${n}`;
}
// What is written says which pins the label is on now; the ones that lost their connection go.
function keepLabels(pr, env, labels = pr.sheet?.labels) {
  if (!labels) return;
  pr.sheet = { ...pr.sheet, labels };
  const now = netlist(pr, env).nodes.filter((n) => n.label).map((n) => [n.label, [...n.pins]]);
  if (now.length) pr.sheet.labels = Object.fromEntries(now); else delete pr.sheet.labels;
  if (!Object.keys(pr.sheet).length) delete pr.sheet;
}
// the labels of before, on pins that changed name: a part mounted on the board, or swapped
export function carryLabels(pr, env, labels, rename) {
  if (labels) keepLabels(pr, env, Object.fromEntries(Object.entries(labels).map(([name, on]) => [name, on.map(rename)])));
}
// Show the connection of a pin as a label. name: undefined for a name found by
// itself, null for lines again. A name in use is refused, unless `merge`: then
// the two are connected, as in any schematic.
export function setLabel(pr, env, key, name, { merge = false } = {}) {
  const nl = netlist(pr, env), node = nl.nodeOf.get(key);
  if (!node || node.pins.length < 2) throw new Error(tr('{pin} is not connected', { pin: pinName(nl, key) }));
  if (node.kind === 'ground') throw new Error(tr('the ground already has its symbol'));
  const others = Object.entries(pr.sheet?.labels || {}).filter(([n]) => n !== node.label);
  const write = (list) => keepLabels(pr, env, Object.fromEntries(list));
  if (name === null) {
    write(others);
    return { text: node.symbol ? tr('{name} has its own name again', { name: node.name }) : tr('{name} is drawn with lines', { name: node.title }) };
  }
  const label = name === undefined ? node.label || defaultLabel(nl, node) : String(name).trim().replace(/\s+/g, ' ');
  if (!label || label.length > 24) throw new Error(tr('a label needs a name, of 24 characters at most'));
  const taken = labelled(nl, label).find((n) => n !== node);
  if (!taken) {
    write([...others, [label, [...node.pins]]]);
    return { label, text: tr('{pin} is labelled {label}', { pin: pinName(nl, node.pins[0]), label }) };
  }
  if (!merge) throw new Error(tr('{name} is already the name of {pin} and {n} more: take another name, or merge them', { name: titleOf(taken), pin: pinName(nl, taken.pins[0]), n: taken.pins.length - 1 }));
  write(others);
  const done = connect(pr, env, taken.pins[0], key);
  const now = netlist(pr, env).nodeOf.get(key);
  if (now.kind !== 'ground' && now.title !== taken.title) write([...Object.entries(pr.sheet?.labels || {}).filter(([n]) => n !== now.label), [taken.title, [...now.pins]]]);
  return { label: taken.title, text: done.text };
}
// an end of a connection: a pin, or the name of a label (or of a supply, or the ground)
export function resolveEnd(pr, env, text) {
  try { return resolvePin(pr, env, text); } catch (err) {
    const found = labelled(netlist(pr, env), text);
    if (found.length > 1) throw new Error(`several connections are called ${text}: name a pin`);
    if (found.length) return found[0].pins[0];
    throw err;
  }
}

// ---------------------------------------------------------------- writing
const COLORS = { ground: '#1d1d1f', power: '#d62c1a' };
const BY_NAME = [[/SCL|SCK|CLK/i, '#f1c40f'], [/SDA|MOSI|DIN/i, '#2f80ed'], [/CS/i, '#e67e22'], [/^D\/?C$/i, '#27ae60'], [/BUSY|INT/i, '#8e44ad'], [/RES|RST/i, '#f2f2f2']];
const OTHERS = ['#3d8bfd', '#27ae60', '#8e44ad', '#e67e22', '#f1c40f', '#f2f2f2'];
const NET_COLORS = { gnd: '#2b2d31', power: '#e67e22', signal: '#1fb5c4' };

function wireColor(pr, kind, pin) {
  return COLORS[kind] || BY_NAME.find(([re]) => re.test(pin))?.[1] || OTHERS[(pr.wires || []).length % OTHERS.length];
}
// kind of a connection about to be made between two nodes
function kindFor(nl, a, b) {
  const role = (k) => nl.pins.get(k)?.role;
  const ks = [a, b].map((k) => nl.nodeOf.get(k)?.kind || (GROUND.has(role(k)) ? 'ground' : SUPPLY.has(role(k)) ? 'power' : 'signal'));
  return ks.includes('ground') ? 'ground' : ks.includes('power') ? 'power' : 'signal';
}
const rolesOf = (nl, k) => (nl.nodeOf.get(k)?.pins || [k]).map((x) => nl.pins.get(x)?.role);

// tie two pins of the board together, in the net of one of them
function tie(pr, env, a, b, kind, name) {
  const def = boardOf(pr, env);
  def.nets ||= [];
  const [pa, pb] = [a.slice(1), b.slice(1)];
  const na = def.nets.find((n) => n.pins.includes(pa)), nb = def.nets.find((n) => n.pins.includes(pb));
  if (na && na === nb) return;
  if (na && nb) { // the ground, then a supply, gives its name to the whole
    const rank = (n) => (/^g(rou)?nd$/i.test(n.net) ? 0 : /^(v\d|vin|power)/i.test(n.net) ? 1 : 2);
    const [keep, gone] = rank(nb) < rank(na) ? [nb, na] : [na, nb];
    keep.pins.push(...gone.pins.filter((p) => !keep.pins.includes(p)));
    def.nets.splice(def.nets.indexOf(gone), 1);
    return;
  }
  if (na || nb) { (na || nb).pins.push(na ? pb : pa); return; }
  const net = kind === 'ground' ? 'gnd' : kind;
  def.netColors ||= {};
  def.netColors[net] ||= NET_COLORS[net];
  def.nets.push({ net, name, pins: [pa, pb] });
}

// Free holes for w × h, as close as possible to the hole `near`; one hole away
// from the others when there is room. Null when the board is full.
export function freeHoles(layout, info, w, h, near) {
  const taken = Object.entries(info).filter(([id]) => layout.items?.[id]?.at).map(([id, it]) => {
    const [i, j] = layout.items[id].at;
    return [i, j, i + it.w - 1, j + it.h - 1];
  });
  for (const gap of [1, 0]) {
    let best = null, bd = Infinity;
    for (let j = 0; j + h <= layout.rows; j++) for (let i = 0; i + w <= layout.cols; i++) {
      if (taken.some(([a, b, c, d]) => i <= c + gap && i + w - 1 >= a - gap && j <= d + gap && j + h - 1 >= b - gap)) continue;
      const dist = Math.abs(i + (w - 1) / 2 - near[0]) + Math.abs(j + (h - 1) / 2 - near[1]);
      if (dist < bd - 1e-6) { bd = dist; best = [i, j]; }
    }
    if (best) return best;
  }
  return null;
}
// The connectors dryfit made itself (auto) have no place in the variants saved
// before them: put them near what they are tied to; the ones that are gone leave
// the layout. → the ids that do not fit
export function placeMissing(def, layout, describe) {
  const full = [];
  for (const id of Object.keys(layout.items || {})) if (!def.items?.[id]) delete layout.items[id]; // no longer in the project
  const items = def.items || {};
  // saved when a connector was there, before the part itself was put on the board: those holes are not its own
  for (const [id, it] of Object.entries(items)) if (it.kind === 'module' && layout.items?.[id]?.conn) delete layout.items[id];
  const missing = Object.keys(items).filter((id) => !layout.items?.[id]?.at);
  if (!missing.length) return full;
  const info = describe(items);
  layout.items ||= {};
  for (const id of missing) {
    const near = [];
    for (const n of def.nets || []) if (n.pins.some((p) => split(p)[0] === id)) for (const p of n.pins) {
      const [other, pin] = split(p), at = layout.items[other]?.at, off = info[other]?.pinOffsets[pin];
      if (other !== id && at && off) near.push([at[0] + off[0], at[1] + off[1]]);
    }
    const mean = (k) => near.reduce((s, h) => s + h[k], 0) / near.length;
    const at = freeHoles(layout, info, info[id].w, info[id].h, near.length ? [mean(0), mean(1)] : [layout.cols / 2, layout.rows / 2]);
    if (!at) full.push(id);
    layout.items[id] = { ...(layout.items[id] || {}), at: at || [0, 0] };
  }
  return full;
}

// the pin of a board connector for this pin of a part, with its wire: a free one
// of the part's own connector, else a new one
function plugIn(pr, env, key, kind) {
  const def = boardOf(pr, env);
  const [id, pin] = split(key);
  const m = env.meta(pr.parts[id].part);
  const label = pr.parts[id].label || m.name;
  const used = new Set((pr.wires || []).flatMap((w) => [keyOf(pr, env, w.from), keyOf(pr, env, w.to)]).filter(Boolean));
  for (const n of def.nets || []) for (const p of n.pins) used.add(`@${p}`);
  const wired = (item) => (pr.wires || []).some((w) => {
    const ks = [keyOf(pr, env, w.from), keyOf(pr, env, w.to)];
    return ks.some((k) => k?.startsWith(`${id}.`)) && ks.some((k) => k?.startsWith(`@${item}.`));
  });
  const names = (it) => (Array.isArray(it.pins) ? it.pins : Object.keys(it.pins));
  const mine = Object.entries(def.items).filter(([k, it]) => LINKS.has(it.kind) && (it.for === id || k === id || wired(k)));
  let at = null;
  for (const [k, it] of mine) if (!at && names(it).includes(pin) && !used.has(`@${k}.${pin}`)) at = [k, pin];
  const soldered = SOLDERED.has(m.category);
  if (!at && soldered) { // one more pad beside the ones dryfit made for this part
    for (const [k, it] of mine) if (!at && it.auto && it.kind === 'pads' && !it.pins[pin]) {
      const last = Math.max(...Object.values(it.pins).map((h) => h[1]));
      const grown = { ...it, pins: { ...it.pins, [pin]: [0, last + 2] } };
      if (env.layout?.items?.[k]?.at) {
        const info = env.describe({ [k]: grown }), others = clone(env.layout);
        delete others.items[k];
        const here = env.layout.items[k].at;
        const spot = freeHoles(others, env.describe(def.items), info[k].w, info[k].h, [here[0] + (info[k].w - 1) / 2, here[1] + (info[k].h - 1) / 2]);
        if (!spot || spot[0] !== here[0] || spot[1] !== here[1]) continue;
      }
      def.items[k] = { ...grown, silkscreen: { ...it.silkscreen, [pin]: pin } };
      at = [k, pin];
    }
  }
  if (!at) {
    let item = id, n = 2;
    while (def.items[item]) item = `${id}-${n++}`;
    const all = Object.keys(m.pins).filter((p) => m.pins[p].role !== 'usb-c');
    def.items[item] = soldered
      ? { kind: 'pads', name: tr('The {label} pads', { label }), auto: true, for: id, pins: { [pin]: [0, 0] }, silkscreen: { [pin]: pin } }
      : { kind: 'header', name: tr('The {label} connector', { label }), auto: true, for: id, pins: all, dir: 'x', silkscreen: { text: label.slice(0, Math.max(4, all.length * 2)).toUpperCase(), width: Math.max(3, all.length) } };
    at = [item, pin];
  }
  const link = `@${at[0]}.${at[1]}`;
  // the same cable as the part's other wires to this connector
  const like = (pr.wires || []).find((w) => {
    const ks = [keyOf(pr, env, w.from), keyOf(pr, env, w.to)];
    return ks[0]?.startsWith(`${id}.`) && ks[1]?.startsWith(`@${at[0]}.`);
  });
  addWire(pr, env, key, link, { kind, soldered, like });
  return link;
}
function addWire(pr, env, a, b, { kind, soldered, like }) {
  const base = like ? (({ kind: k, radius, housingA, housingB, lift, sag, style, lead }) => ({ kind: k, radius, housingA, housingB, lift, sag, style, lead }))(like)
    : soldered ? { kind: 'solder', style: 'floor' }
      : { kind: 'dupont', radius: 0.62, housingA: true, housingB: true, lift: 6, sag: 0.16 };
  pr.wires ||= [];
  pr.wires.push(JSON.parse(JSON.stringify({ from: refOf(env, a), to: refOf(env, b), ...base, color: wireColor(pr, kind, split(a)[1]) })));
}
const soldering = (pr, env, key) => key[0] !== '@' && SOLDERED.has(env.meta(pr.parts[split(key)[0]].part).category);

const ALREADY = 'already-connected'; // the code of that error: its text is translated
// Connect two pins (keys). Changes `pr`; throws, with a reason to show, when it
// makes no sense.
export function connect(pr, env, a, b) {
  const nl = netlist(pr, env);
  if (a === b) throw new Error(tr('a pin cannot be connected to itself'));
  for (const k of [a, b]) if (!nl.pins.has(k) && !linkPins(pr, env).includes(k)) throw new Error(tr('there is no pin {pin}', { pin: k.replace(/^@/, '') }));
  for (const k of [a, b]) if (nl.pins.get(k)?.role === 'usb-c') throw new Error(tr('the USB socket takes its own cable, there is nothing to wire'));
  if (nl.nodeOf.get(a) && nl.nodeOf.get(a) === nl.nodeOf.get(b)) throw Object.assign(new Error(tr('{a} and {b} are already connected', { a: pinName(nl, a), b: pinName(nl, b) })), { code: ALREADY });
  const roles = [...rolesOf(nl, a), ...rolesOf(nl, b)];
  if (roles.some((r) => GROUND.has(r)) && roles.some((r) => SUPPLY.has(r))) {
    throw new Error(tr('that would short {a} to {b}: a supply straight to the ground', { a: pinName(nl, a), b: pinName(nl, b) }));
  }
  const before = clone(pr);
  const kind = kindFor(nl, a, b);
  const onBoard = (k) => (k[0] === '@' ? k : nl.nodeOf.get(k)?.links[0] || nl.nodeOf.get(k)?.pins.find((p) => p[0] === '@'));
  if (onBoard(a) || onBoard(b)) {
    const la = onBoard(a) || plugIn(pr, env, a, kind), lb = onBoard(b) || plugIn(pr, env, b, kind);
    const named = [a, b].find((k) => kind === 'power' ? /\d/.test(split(k)[1]) : k[0] !== '@') || a;
    const volts = (p) => p.replace(/^(\d)V(\d)$/i, '$1.$2 V').replace(/^(\d+)V$/i, '$1 V');
    tie(pr, env, la, lb, kind, kind === 'ground' ? 'Ground' : volts(split(named)[1]));
  } else {
    addWire(pr, env, a, b, { kind, soldered: soldering(pr, env, a) && soldering(pr, env, b) });
  }
  relabel(before, pr, env);
  return { kind, text: tr('{a} connected to {b}', { a: pinName(nl, a), b: pinName(nl, b) }) };
}

// Make several connections, one after the other: pairs [[a, b], …], each through
// connectPins(a, b). Two pins that an earlier pair brought together are left alone.
export async function connectAll(pairs, connectPins) {
  for (const [a, b] of pairs) try { await connectPins(a, b); } catch (err) { if (err.code !== ALREADY) throw err; }
}

// What to connect again once these pins (keys) have other names: pairs for
// connectAll, read from the netlist of before. Both ends are renamed: two of the
// pins may be connected to each other, or even become the same one.
export const pairsAgain = (nl, keys, rename) => keys
  .flatMap((key) => (nl.nodeOf.get(key)?.pins ?? []).filter((k) => k !== key).map((k) => [rename(key), rename(k)]))
  .filter(([a, b]) => a !== b);

// Take a pin out of what it is connected to; the others stay together. A
// connection between two pins is gone altogether.
export function disconnect(pr, env, key) {
  const nl = netlist(pr, env);
  const node = nl.nodeOf.get(key);
  if (!nl.pins.has(key)) { // a header or a pad: only what is soldered under the board goes, its cable stays
    const def = boardOf(pr, env), before = clone(pr), n = def.nets?.find((x) => x.pins.includes(key.slice(1)));
    if (!n) throw new Error(tr('{pin} is not connected under the board', { pin: pinName(nl, key) }));
    n.pins = n.pins.filter((p) => p !== key.slice(1));
    prune(pr, env);
    relabel(before, pr, env);
    return { text: tr('{pin} disconnected', { pin: pinName(nl, key) }) };
  }
  if (!node) throw new Error(tr('{pin} is not connected', { pin: pinName(nl, key) }));
  const before = clone(pr);
  detach(pr, env, key);
  const rest = node.pins.filter((k) => k !== key);
  if (rest.length === 1) detach(pr, env, rest[0]);
  prune(pr, env);
  relabel(before, pr, env);
  return { text: rest.length === 1 ? tr('{a} and {b} are no longer connected', { a: pinName(nl, key), b: pinName(nl, rest[0]) }) : tr('{pin} disconnected', { pin: pinName(nl, key) }) };
}
function detach(pr, env, key) {
  const def = boardOf(pr, env);
  const gone = [], far = [];
  pr.wires = (pr.wires || []).filter((w) => {
    if (!w.to) return true;
    const a = keyOf(pr, env, w.from), b = keyOf(pr, env, w.to);
    if (a !== key && b !== key) return true;
    gone.push(w);
    far.push(a === key ? b : a);
    return false;
  });
  // it was in the middle: what it joined stays joined
  for (let i = 1; i < far.length; i++) {
    if (far[0][0] === '@' && far[i][0] === '@') tie(pr, env, far[0], far[i], 'signal', split(key)[1]);
    else pr.wires.push({ ...gone[i], from: refOf(env, far[0]), to: refOf(env, far[i]) });
  }
  if (!def) return;
  const free = (k) => { for (const n of def.nets || []) n.pins = n.pins.filter((p) => `@${p}` !== k); };
  if (key[0] === '@') free(key);
  // the pins of the connectors it was plugged on
  for (const k of far) {
    if (k[0] !== '@' || !LINKS.has(def.items[split(k.slice(1))[0]]?.kind)) continue;
    if (!pr.wires.some((w) => keyOf(pr, env, w.from) === k || keyOf(pr, env, w.to) === k)) free(k);
  }
}
// nets that join nothing any more, and dryfit's own connectors when nothing uses them
function prune(pr, env) {
  const def = boardOf(pr, env);
  if (!def) return;
  def.nets = (def.nets || []).filter((n) => n.pins.length > 1);
  const used = new Set(def.nets.flatMap((n) => n.pins));
  for (const w of pr.wires) for (const r of [w.from, w.to]) if (r?.[0] === env.boardId) used.add(r[1]);
  for (const [id, it] of Object.entries(def.items)) {
    if (!it.auto) continue;
    const names = Array.isArray(it.pins) ? it.pins : Object.keys(it.pins);
    if (!names.some((p) => used.has(`${id}.${p}`))) { delete def.items[id]; continue; }
    if (it.kind === 'pads') for (const p of names) if (!used.has(`${id}.${p}`)) { delete it.pins[p]; delete it.silkscreen?.[p]; }
  }
}
// every connection of a part, before it leaves the project
export function disconnectPart(pr, env, id) {
  for (const p of blocksOf(pr, env).find((b) => b.key === id)?.pins || []) {
    if (netlist(pr, env).nodeOf.get(p.key)) disconnect(pr, env, p.key);
  }
  pr.wires = (pr.wires || []).filter((w) => w.from[0] !== id && w.to?.[0] !== id);
  keepLabels(pr, env);
}

// Take something off the perfboard, with its connections.
export function removeItem(pr, env, id) {
  const def = boardOf(pr, env), it = def?.items?.[id];
  if (!it) throw new Error(`nothing called ${id} on the perfboard`);
  if (LINKS.has(it.kind)) { // the cables that end on it go with it
    for (const p of namesOf(it)) for (;;) {
      const w = (pr.wires || []).find((x) => [x.from, x.to].some((r) => r && keyOf(pr, env, r) === `@${id}.${p}`));
      if (!w) break;
      const far = [w.from, w.to].filter(Boolean).map((r) => keyOf(pr, env, r)).find((k) => k !== `@${id}.${p}`);
      if (far && netlist(pr, env).pins.has(far) && netlist(pr, env).nodeOf.get(far)?.pins.length > 1) disconnect(pr, env, far);
      else pr.wires.splice(pr.wires.indexOf(w), 1);
    }
  } else for (const p of blocksOf(pr, env).find((b) => b.key === `@${id}`)?.pins || []) {
    if (netlist(pr, env).nodeOf.get(p.key)) disconnect(pr, env, p.key);
  }
  for (const n of def.nets || []) n.pins = n.pins.filter((p) => split(p)[0] !== id);
  pr.wires = (pr.wires || []).filter((w) => ![w.from, w.to].some((r) => r?.[0] === env.boardId && split(r[1])[0] === id));
  delete def.items[id];
  prune(pr, env);
  keepLabels(pr, env);
}

// Other pins for a header or a set of pads: the names, in order. A pin that is
// renamed keeps its connection; one that is gone loses it.
export function setPins(pr, env, id, names) {
  const def = boardOf(pr, env), it = def?.items?.[id];
  if (!it || !LINKS.has(it.kind)) throw new Error(`${id} is not a header nor pads`);
  if (!names.length || new Set(names).size !== names.length || names.some((n) => !n || n.includes('.'))) throw new Error(tr('each pin needs its own name, without a dot'));
  const old = namesOf(it);
  for (const p of old.slice(names.length)) {
    pr.wires = (pr.wires || []).filter((w) => ![w.from, w.to].some((r) => r && keyOf(pr, env, r) === `@${id}.${p}`));
    for (const n of def.nets || []) n.pins = n.pins.filter((x) => x !== `${id}.${p}`);
  }
  const now = (pin) => { const [item, p] = split(pin), k = old.indexOf(p); return item === id && k >= 0 && k < names.length ? `${id}.${names[k]}` : pin; };
  for (const n of def.nets || []) n.pins = n.pins.map(now);
  for (const w of pr.wires || []) for (const r of [w.from, w.to]) if (r?.[0] === env.boardId) r[1] = now(r[1]);
  if (it.kind === 'header') it.pins = names;
  else {
    const at = Object.values(it.pins);
    it.pins = Object.fromEntries(names.map((n, k) => [n, at[k] || [at[0][0], at[0][1] + 2 * k]]));
    it.silkscreen = Object.fromEntries(names.map((n) => [n, n]));
  }
  prune(pr, env);
}

// A module that stands loose on the mat goes in the holes of the perfboard: its
// cables go, the nets hold its own pins instead of its connector's.
export function mountPart(pr, env, id) {
  const part = pr.parts[id], m = env.meta(part?.part), def = boardOf(pr, env);
  if (!m?.footprint) throw new Error(tr('{name} has no pins that fit the holes of a perfboard', { name: part?.label || id }));
  if (!def) throw new Error(tr('there is no perfboard to put it on'));
  const before = clone(pr), direct = [];
  const cables = (pr.wires || []).filter((w) => [w.from, w.to].some((r) => r?.[0] === id));
  pr.wires = (pr.wires || []).filter((w) => !cables.includes(w));
  const nl = netlist(before, env);
  for (const w of cables) {
    const [a, b] = [w.from, w.to].map((r) => keyOf(before, env, r)), mine = a.startsWith(`${id}.`) ? a : b, far = mine === a ? b : a;
    if (!far) continue;
    const pin = `${id}.${split(mine)[1]}`;
    if (far[0] !== '@' || nl.pins.has(far)) { direct.push([`@${pin}`, far.startsWith(`${id}.`) ? `@${far}` : far]); continue; } // straight to another part
    const link = far.slice(1), net = def.nets?.find((n) => n.pins.includes(link));
    const shared = pr.wires.some((x) => [x.from, x.to].some((r) => r && keyOf(before, env, r) === far));
    if (net && !shared) net.pins[net.pins.indexOf(link)] = `=${pin}`;
    else if (net) net.pins.push(`=${pin}`);
    else if (shared) (def.nets ||= []).push({ net: 'signal', name: split(mine)[1], pins: [`=${pin}`, link] });
  }
  prune(pr, env); // its connector, when dryfit made it
  // a connector of the project that was only there for its cables goes too
  const left = new Set([...(def.nets || []).flatMap((n) => n.pins), ...pr.wires.flatMap((w) => [w.from, w.to]).filter((r) => r?.[0] === env.boardId).map((r) => r[1])]);
  for (const item of new Set(cables.flatMap((w) => [w.from, w.to]).map((r) => keyOf(before, env, r)).filter((k) => k?.[0] === '@').map((k) => split(k.slice(1))[0]))) {
    const it = def.items[item];
    if (LINKS.has(it?.kind) && !namesOf(it).some((p) => left.has(`${item}.${p}`))) delete def.items[item];
  }
  if (def.items[id]) throw new Error(tr('the perfboard already has something called {id}', { id }));
  const { label = m.name, labelY = 12, info, options } = part;
  delete pr.parts[id];
  def.items[id] = { kind: 'module', part: part.part, name: tr('The {label}', { label }), label, labelY, ...(info ? { info } : {}), ...(options ? { options } : {}) };
  for (const n of def.nets || []) n.pins = [...new Set(n.pins.map((p) => p.replace(/^=/, '')))]; // '=': not to be taken for the connector of the same name
  for (const [a, b] of direct) if (!together(pr, env, a, b)) connect(pr, env, a, b);
  carryLabels(pr, env, before.sheet?.labels, (k) => (k.startsWith(`${id}.`) ? `@${k}` : k));
  relabel(before, pr, env);
}
// The other way round: a connector takes its place in the nets, with a cable to it.
export function unmountPart(pr, env, id, home) {
  const def = boardOf(pr, env), it = def?.items?.[id];
  if (it?.kind !== 'module') throw new Error(`${id} is not a module on the perfboard`);
  if (pr.parts[id]) throw new Error(tr('the project already has a part called {id}', { id }));
  const before = clone(pr), nl = netlist(pr, env);
  delete def.items[id];
  pr.parts[id] = { part: it.part, label: it.label || plain(it.name), ...(home ? { home } : {}), ...(it.info ? { info: it.info } : {}), ...(it.options ? { options: it.options } : {}) };
  for (const w of pr.wires || []) for (const k of ['from', 'to']) if (w[k]?.[0] === env.boardId && split(w[k][1])[0] === id) w[k] = [id, split(w[k][1])[1]];
  const mine = (def.nets || []).flatMap((n) => n.pins.filter((p) => split(p)[0] === id).map((p) => [n, n.pins.indexOf(p), p]));
  for (const [n, i] of mine) n.pins[i] = '';
  for (const [n, i, p] of mine) n.pins[i] = plugIn(pr, env, p, nl.nodeOf.get(`@${p}`)?.kind || 'signal').slice(1);
  prune(pr, env);
  carryLabels(pr, env, before.sheet?.labels, (k) => (k.startsWith(`@${id}.`) ? k.slice(1) : k));
  relabel(before, pr, env);
}
const together = (pr, env, a, b) => { const n = netlist(pr, env).nodeOf; return !!n.get(a) && n.get(a) === n.get(b); };

// The label of a wire says where it goes: written again when that changed.
const KIND_NAME = { ribbon: mark('Ribbon cable'), dupont: mark('Dupont wire'), solder: mark('Soldered wire') };
function relabel(before, pr, env) {
  keepLabels(pr, env);
  const was = netlist(before, env), now = netlist(pr, env);
  const id = (w) => JSON.stringify([w.from, w.to]);
  const old = new Map(before.wires?.map((w, i) => [id(w), was.nodes.find((n) => n.wires.includes(i))]));
  pr.wires.forEach((w, i) => {
    const n = now.nodes.find((x) => x.wires.includes(i));
    if (!n || (w.label && String(old.get(id(w))?.pins) === String(n.pins))) return;
    const a = [w.from, w.to].map((r) => keyOf(pr, env, r)).find((k) => now.pins.has(k));
    const b = n.pins.find((k) => k !== a && now.pins.get(k).block !== now.pins.get(a).block) || n.pins.find((k) => k !== a);
    w.label = `${tr(KIND_NAME[w.kind] || mark('Wire'))} · ${pinName(now, a)} → ${n.symbol ? (n.kind === 'ground' ? tr('ground') : n.name) : b ? pinName(now, b) : tr('nothing')}`;
  });
}

// What a person would check on the sheet: [{ ok, text }]
export function checks(nl) {
  const out = [];
  const on = (p) => (nl.nodeOf.get(p.key)?.pins.length || 0) > 1;
  const bare = (p) => p.pin.replace(/_\d+$/, '');
  const alone = nl.blocks.filter((b) => b.pins.some((p) => p.role !== 'usb-c') && !b.pins.some(on));
  if (alone.length) out.push({ ok: false, text: tr('Not connected: {names}', { names: alone.map((b) => b.label).join(', ') }) });
  for (const b of nl.blocks) {
    if (alone.includes(b)) continue;
    // GND, GND_2, GND_3 are one ground inside the module: one of them is enough
    const twin = (p) => b.pins.some((q) => q.role === 'ground' && on(q) && bare(q) === bare(p));
    const need = b.pins.filter((p) => !on(p) && ((p.role === 'ground' && !twin(p)) || (p.role === 'power' && b.category !== 'boards') || p.role === 'return'
      || (b.kind === 'passives' && b.pins.length === 2) || b.symbol)); // a resistor needs both its legs, a transistor all three
    if (need.length) out.push({ ok: false, text: tr('{name}: {pins} not connected', { name: b.label, pins: need.map((p) => p.pin).join(', ') }) });
  }
  if (nl.blocks.length && !out.length) out.push({ ok: true, text: tr('Every part is connected') });
  return out;
}
