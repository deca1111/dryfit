// The build guide, its content: what to do at the workbench, step by step, worked
// out from the project and the variant on screen. Only data in, data out (no
// scene, no page), so it runs in Node too: tests/guide.test.mjs. The page is
// js/guide.js, its drawings js/guide-draw.js.
//
//   guidePlan({ project, env, cables, openings, inside, optionsOf }) → { board, steps }
//     env       the same as js/wiring.js, its layout being the variant's board
//     cables    ink.cables({ detail: true })
//     openings  [{ text, id }]: what goes through a wall of the enclosure
//     inside    [{ id, label }]: the parts to put in their place, in the scene
//     optionsOf (id) => the options of a part in this variant (else the project's)
//   steps: [{ id, title, lead, side, tasks }]
//   task: { id, title, note, group, … } and what its picture needs:
//     part / pic        (gather) what to draw
//     focus             { items, comp, wires, holes: [{ h, tone, name }], lit: [holes], trace: [wires] } on the board
//     expect            { tone: 'silent' | 'beep' | 'volts', text }: what the multimeter must say
//     wires             [{ a, b, color }], a and b being ends: { hole, part, pin, text }
// The id of a task holds what it is made of (its holes, its pins): when the design
// changes, a task that is no longer the same is no longer ticked.
import { netlist, keyOf } from './wiring.js';
import { tr, trn, mark, listText } from './i18n.js';
import { mountOf, pinHoles, wiresUnder, wireKind, netOfHole, turned, bandsOf } from '../parts/prototyping/perfboard/layout.js';

const PITCH = 2.54;
const plain = (name = '') => name.replace(/^the /i, '').replace(/^./, (c) => c.toUpperCase());
const pinsText = (n) => trn(n, '{n} pin', '{n} pins');
const list = listText;
const inHoles = (p, a, q, b) => tr('{p} in {a}, {q} in {b}', { p, a: holeName(a), q, b: holeName(b) });
const cm = (mm) => `${Math.max(1, Math.ceil(mm / 10))} cm`;
const hex = (c) => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c || '#c9cdd1');

// A1 is the top left hole, seen from the component side
export function holeName([c, r]) {
  let name = '';
  for (let k = c + 1; k > 0; k = Math.floor((k - 1) / 26)) name = String.fromCharCode(65 + ((k - 1) % 26)) + name;
  return `${name}${r + 1}`;
}
const NAMED = { [mark('black')]: '#1d1d1f', [mark('white')]: '#f2f2f2', [mark('grey')]: '#8a8d91', [mark('red')]: '#d62c1a', [mark('orange')]: '#e67e22', [mark('yellow')]: '#f1c40f', [mark('green')]: '#27ae60', [mark('turquoise')]: '#1fb5c4', [mark('blue')]: '#2f80ed', [mark('purple')]: '#8e44ad', [mark('brown')]: '#6b3a1e', [mark('pink')]: '#e98bb0' };
const rgb = (c) => [1, 3, 5].map((i) => parseInt(hex(c).slice(i, i + 2), 16));
export function colorName(c) {
  const d = (a, b) => rgb(a).reduce((s, v, i) => s + (v - rgb(b)[i]) ** 2, 0);
  return Object.keys(NAMED).reduce((best, n) => (d(NAMED[n], c) < d(NAMED[best], c) ? n : best));
}

// what is soldered on the board, from the flattest to the tallest: a tall one
// first would hold the board up when it is turned over
const FLAT_FIRST = { resistor: 0, 'ceramic-cap': 1, header: 2, socket: 3, module: 4 };
const COMPONENT = { resistor: tr('Resistor'), 'ceramic-cap': tr('Capacitor') };

export function guidePlan({ project, env, cables = [], openings = [], inside = [], optionsOf = (id) => project.parts[id].options }) {
  const def = env.boardId ? project.parts[env.boardId] : null, layout = def && env.layout;
  const board = layout ? readBoard(def, layout, env) : null;
  const nl = netlist(project, env);
  const label = (id) => project.parts[id]?.label || env.meta(project.parts[id]?.part)?.name || id;
  const roleOf = (id, pin) => env.meta(project.parts[id]?.part)?.pins?.[pin]?.role;
  // the end of a cable: a hole of the board, or a pin of a part
  function endOf(ref) {
    const key = keyOf(project, env, ref);
    if (key?.[0] === '@') {
      const hole = board?.holes[key.slice(1)], [item, pin] = split(key.slice(1));
      return { hole, item, pin, text: hole ? holeName(hole) : plain(def.items[item]?.name) };
    }
    return { part: ref[0], pin: ref[1], text: `${label(ref[0])} ${ref[1]}` };
  }
  const cords = cables.map((c) => cord(c));
  function cord(c) {
    const wires = c.ends.map(([a, b], i) => {
      let ends = [endOf(a), endOf(b)];
      if (ends[0].hole || ends[0].item) ends = ends.reverse(); // the board on the right
      return { a: ends[0], b: ends[1], color: hex(c.colors?.[i]) };
    });
    if (wires.every((w) => w.b.hole)) wires.sort((p, q) => p.b.hole[0] - q.b.hole[0] || p.b.hole[1] - q.b.hole[1]);
    const plugs = c.buy ? (/one plug/.test(c.buy) ? 1 : 2) : 0;
    const size = c.buy?.match(/(\d+) cm \(/)?.[1];
    const [w] = wires, ribbon = c.type === 'ribbon';
    const what = ribbon ? (plugs ? tr('Ribbon cable, its own connector on the part, female plugs on the board') : tr('Ribbon cable, its own connector on the part, soldered on the board')) : plugs === 2 ? tr('Dupont wires, a female plug at each end') : plugs ? tr('Dupont wires, one plug, the other end stripped') : tr('Wire, stripped at both ends');
    return {
      wires, plugs, size, ribbon, mm: c.mm, what, cut: Number(c.cut?.match(/\d+/)?.[0]) || null,
      title: wires.length > 1 ? trn(wires.length, '{name}, {n} wire', '{name}, {n} wires', { name: c.name }) : tr('{a} to {b}', { a: w.a.text, b: w.b.text }),
      id: `c:${wires.map((x) => `${endId(x.a)}>${endId(x.b)}`).sort().join('+')}`,
      note: ribbon && !plugs ? tr('{cm} long at least', { cm: cm(c.mm) }) : plugs ? (size ? tr('{size} cm long at least', { size }) : tr('{cm}: too long for a Dupont wire, it needs an extension', { cm: cm(c.mm) })) : tr('Cut {length} cm of {color} wire', { length: Number(c.cut?.match(/\d+/)?.[0]) || Math.ceil(c.mm / 10 + 1), color: tr(colorName(w.color)) }),
    };
  }
  const cell = Object.keys(project.parts).find((id) => Object.values(env.meta(project.parts[id].part)?.pins || {}).some((p) => p.role === 'battery+') && /cell|holder|batter/i.test(project.parts[id].part));

  const steps = [gather()];
  if (board) steps.push(place());
  if (board && !board.pcb) steps.push(under()); // a made board comes with its tracks
  if (cords.length) steps.push(cabling());
  const t = test();
  if (t.tasks.length) steps.push(t);
  if (inside.length) steps.push(assemble());
  return { board, steps };

  // ---------------------------------------------------------------- 1. on the bench
  function gather() {
    const tasks = [], alike = new Map();
    const add = (group, id, title, note, more) => tasks.push({ group, id: `g:${id}`, title, note, ...more });
    const partRow = (part, name, options = {}) => {
      const key = `${part} ${JSON.stringify(options)}`;
      if (alike.has(key)) { const t = alike.get(key); t.count++; t.id = `g:${key}×${t.count}`; return; }
      const m = env.meta(part);
      const notes = Object.entries(options).filter(([k, v]) => m.options?.[k] && v && v !== 'none' && k !== 'mount').map(([k, v]) => m.options[k].labels?.[v] || String(v));
      const said = m.name.toLowerCase(), same = name.toLowerCase().split(/\s+/).every((w) => said.includes(w));
      add(tr('Parts'), key, m.name, notes.join('. ') || (same ? '' : name), { count: 1, part, options });
      alike.set(key, tasks.at(-1));
    };
    for (const [id, p] of Object.entries(project.parts)) {
      if (id !== env.boardId && env.meta(p.part)?.category !== 'reference') partRow(p.part, label(id), optionsOf(id));
    }
    if (board) {
      const G = board.pcb ? tr('For the circuit board') : tr('For the perfboard'), rows = new Map();
      for (const it of board.items) if (it.kind === 'module') partRow(it.part, it.label, it.options);
      if (board.pcb) add(G, `pcb ${board.w}×${board.d}`, tr('Circuit board, made for this build'), tr('{w} × {d} mm. Its files come from a PCB tool, not from dryfit', { w: Math.round(board.w * 10) / 10, d: Math.round(board.d * 10) / 10 }), { count: 1, pic: { board: true } });
      else add(G, `board ${board.cols}×${board.rows}`, tr('Perfboard, 2.54 mm'), layout.mm ? tr('{cols} × {rows} holes, a {list} mm board', { cols: board.cols, rows: board.rows, list: layout.mm.join(' × ') }) : tr('{cols} × {rows} holes, cut it to {w} × {d} mm', { cols: board.cols, rows: board.rows, w: Math.round(board.w), d: Math.round(board.d) }), { count: 1, pic: { board: true } });
      const count = (id, title, note, more) => { if (rows.has(id)) rows.get(id).count++; else { add(G, id, title, note, { count: 1, ...more }); rows.set(id, tasks.at(-1)); } };
      for (const s of board.solder) {
        if (s.type === 'socket') for (const r of s.rows) count(`socket ${s.low ? 'low ' : ''}${r.length}`, `${s.low ? tr('Low female header') : tr('Female header')}, ${pinsText(r.length)}`, s.low ? tr('5 mm high, so the module can be taken out') : tr('So the module can be taken out'), { pic: { socket: r.length } });
        else if (s.type === 'header') count(`header ${s.conn} ${s.rows[0].length}`, `${s.conn === 'jst' ? tr('JST PH connector') : tr('Pin header')}, ${pinsText(s.rows[0].length)}`, s.conn === 'jst' ? tr('Side entry, pins 2 mm apart') : s.conn === 'angle' ? tr('Right-angled') : tr('Straight'), { pic: { header: s.rows[0].length } });
        else if (COMPONENT[s.type]) count(`${s.type} ${s.value || s.item}`, `${COMPONENT[s.type]}${s.value ? `, ${s.value}` : ''}`, s.value ? (s.type === 'resistor' && s.bands ? bandText(s.bands) : '') : tr('No value in the project ({hint})', { hint: s.hint }), { pic: { component: s.type, value: s.value } });
      }
      for (const t of rows.values()) t.id += `×${t.count}`;
    }
    const W = tr('Wire and cables');
    for (const c of cords.filter((x) => x.plugs || x.ribbon)) {
      add(W, `${c.id} ${c.size}`, c.title, `${c.what}, ${c.note}`, { count: 1, pic: { wires: c.wires.map((w) => w.color), plugs: c.ribbon ? 1 : c.plugs } });
    }
    const leads = cords.filter((x) => !x.plugs && !x.ribbon);
    if (leads.length) {
      const by = new Map();
      for (const c of leads) by.set(colorName(c.wires[0].color), (by.get(colorName(c.wires[0].color)) || 0) + (c.cut || Math.ceil(c.mm / 10 + 1)));
      add(W, `leads ${[...by].join(' ')}`, tr('Wire to solder between the parts'), trn(leads.length, '{what}, in {n} piece', '{what}, in {n} pieces', { what: list([...by].map(([k, v]) => tr('{n} cm of {color}', { n: v, color: tr(k) }))) }), { pic: { wires: [...new Set(leads.map((c) => c.wires[0].color))], plugs: 0 } });
    }
    const jumpers = board && !board.pcb ? board.wires : [], thin = jumpers.filter((w) => w.kind === 'insulated'), flat = jumpers.filter((w) => w.kind === 'bare');
    const total = (a) => a.reduce((s, w) => s + w.cut, 0);
    if (thin.length) add(W, `thin ${total(thin)}`, tr('Thin insulated wire, for under the board'), trn(thin.length, '{length} in all, in {n} piece', '{length} in all, in {n} pieces', { length: cm(total(thin)) }), { pic: { wires: [...new Set(thin.map((w) => w.color))].slice(0, 6), plugs: 0 } });
    if (flat.length) add(W, `flat ${total(flat)}`, tr('Bare wire, for under the board'), tr('{cm}: tinned wire, or the cut legs of the resistors', { cm: cm(total(flat)) }), { pic: { wires: ['#c9cdd1'], plugs: 0 } });
    const tools = board || leads.length ? tr('Soldering iron, solder, cutters, wire stripper, multimeter') : tr('Multimeter');
    if (tasks.length) add(tr('Tools'), 'tools', tools, board && !board.pcb ? tr('And a permanent marker, for the corner of the board') : '', {});
    return { id: 'gather', title: tr('Gather'), lead: tasks.length ? tr('Everything the build uses, laid out at its real size. Tick what you have in front of you.') : tr('No part in this project yet. Add some on the desk (A), and the guide writes itself from them.'), tasks };
  }

  // ---------------------------------------------------------------- 2. the component side
  function place() {
    const tasks = board.pcb ? [] : [{ id: `p:corner ${board.cols}×${board.rows}`, title: tr('Mark the corner of A1, on both faces'), note: tr('Holes are named from it: a letter for the column, a number for the row. Turned over, the board is mirrored, and the mark tells you where you are.'), focus: { holes: [{ h: [0, 0], tone: 'mark' }] } }];
    for (const s of board.solder) {
      const holes = s.rows.flat().map((p) => p.hole), ids = holes.map(holeName).join(' ');
      const spans = list(s.rows.map((r) => (r.length > 1 ? tr('{a} to {b}', { a: holeName(r[0].hole), b: holeName(r.at(-1).hole) }) : holeName(r[0].hole))));
      const first = s.rows[0][0], last = s.rows.at(-1).at(-1);
      const pins = inHoles(first.pin, first.hole, last.pin, last.hole);
      const focus = { items: [s.item], comp: s.k, lit: COMPONENT[s.type] ? holes : [first.hole, last.hole] };
      if (COMPONENT[s.type]) tasks.push({ id: `p:${s.type} ${s.value || ''} ${ids}`, title: `${COMPONENT[s.type]}${s.value ? ` ${s.value}` : ''}, ${spans}`, note: `${s.itemLabel}. ${s.type === 'resistor' ? tr('Either way round. Bend its legs, push it flat, solder underneath, cut the legs.') : tr('Either way round.')}`, focus });
      else if (s.type === 'header') tasks.push({ id: `p:header ${s.conn} ${ids}`, title: `${s.conn === 'jst' ? tr('JST PH connector') : tr('Pin header')}, ${spans}`, note: `${s.itemLabel}, ${pinsText(s.rows[0].length)}, ${s.conn === 'jst' ? tr('flat on the board, its opening toward the edge. Check which side is + before you solder it.') : s.conn === 'angle' ? tr('right-angled, its pins out of the board.') : tr('the short side through the board.')} ${tr('Solder one pin, straighten it, then the others.')}`, focus });
      else if (s.type === 'socket') tasks.push({ id: `p:socket ${ids}`, title: tr('Female headers, {spans}', { spans }), note: tr('For the {itemLabel}: {pins}. Plug the module in while you solder them, they stay straight.', { itemLabel: s.itemLabel, pins }), focus });
      else tasks.push({ id: `p:module ${s.part} ${ids}`, title: `${s.itemLabel}, ${spans}`, note: `${s.flush ? tr('Flat against the board, no plastic between them') : s.note || tr('Soldered on its own pins')}${tr(': {pins}.', { pins })}${s.face ? ` ${plain(s.face)}.` : ''}`, focus });
    }
    return { id: 'place', title: tr('Place'), side: 'top', lead: tr('The component side, from the flattest to the tallest: the board stays level when you turn it over to solder.'), tasks };
  }

  // ---------------------------------------------------------------- 3. the solder side
  function under() {
    const flat = (w) => w.kind !== 'insulated';
    const tasks = [...board.wires.filter(flat), ...board.wires.filter((w) => !flat(w))].map((w) => ({
      id: w.id, group: flat(w) ? tr('Flat on the board') : tr('Insulated, over the others'), color: w.color, wire: true,
      title: tr('{a} to {b}', { a: holeName(w.ha), b: holeName(w.hb) }), net: w.net,
      cut: w.kind === 'bridge' ? mark('solder') : `${w.cut} mm`,
      note: `${tr(w.net)}. ${w.kind === 'bridge' ? tr('Side by side: a drop of solder joins them.') : w.kind === 'bare' ? tr('Cut {cut} mm of bare wire, or use a cut leg.', { cut: w.cut }) : tr('Cut {cut} mm of insulated wire, strip 4 mm at each end.', { cut: w.cut })}`,
      focus: { wires: [w.id], holes: [{ h: w.ha, name: true, color: w.color }, { h: w.hb, name: true, color: w.color }] },
    }));
    return { id: 'wires', title: tr('Wire underneath'), side: 'under', lead: tasks.length ? tr('The solder side, mirrored as you see it with the board turned over. The mark of A1 is now on the right.') : tr('Nothing to wire under the board: connect the pins on the blueprint first.'), tasks };
  }

  // ---------------------------------------------------------------- 4. what leaves the board
  function cabling() {
    const order = [...cords.filter((c) => !c.plugs && !c.ribbon), ...cords.filter((c) => c.plugs || c.ribbon)];
    const soldered = (c) => !c.plugs && !c.ribbon;
    const tasks = order.map((c) => ({
      id: c.id, title: c.title, group: soldered(c) ? tr('Soldered') : tr('With plugs'), wires: c.wires, color: c.wires.length === 1 ? c.wires[0].color : null,
      note: `${soldered(c) ? '' : `${c.what}, `}${c.note}.`, cut: soldered(c) ? c.note.match(/\d+ cm/)?.[0] : c.size ? `${c.size} cm` : '',
      focus: { holes: c.wires.filter((w) => w.b.hole).map((w) => ({ h: w.b.hole, name: c.wires.length < 3, color: w.color })), items: [...new Set(c.wires.map((w) => w.b.item).filter(Boolean))], quiet: true },
    }));
    return { id: 'cables', title: tr('Cables'), side: 'top', lead: cell ? tr('What joins the parts together. The cell stays out until the first power, at the end of the next step.') : tr('What joins the parts together. Nothing is powered yet.'), tasks };
  }

  // ---------------------------------------------------------------- 5. before the smoke
  function test() {
    const tasks = [];
    const plugged = new Set(cords.filter((c) => c.plugs || c.ribbon).flatMap((c) => c.wires.flatMap((w) => [w.a, w.b])).filter((e) => e.part).map((e) => `${e.part}.${e.pin}`));
    // where a probe can go, for each connection
    const nodes = nl.nodes.map((n) => {
      const seen = new Set(), ends = [];
      for (const k of [...n.links, ...n.pins]) {
        const end = k[0] === '@' ? board?.holes[k.slice(1)] && { hole: board.holes[k.slice(1)], text: holeName(board.holes[k.slice(1)]) } : !(plugged.has(k) && board) && { part: split(k)[0], pin: split(k)[1], text: `${label(split(k)[0])} ${split(k)[1]}` };
        if (end && !seen.has(end.text)) { seen.add(end.text); ends.push(end); }
      }
      ends.sort((a, b) => (b.hole ? 1 : 0) - (a.hole ? 1 : 0) || (a.hole ? a.hole[0] - b.hole[0] || a.hole[1] - b.hole[1] : 0));
      return { ...n, ends };
    }).filter((n) => n.ends.length);
    const traceOf = (...ns) => { const at = new Set(ns.flatMap((n) => n.ends.filter((e) => e.hole).map((e) => e.text))); return board ? board.wires.filter((w) => at.has(holeName(w.ha)) && at.has(holeName(w.hb))).map((w) => w.id) : []; };
    const probes = (black, red, trace) => ({ trace, holes: [...(black.hole ? [{ h: black.hole, tone: 'black', name: true }] : []), ...red.filter((e) => e.hole).map((e) => ({ h: e.hole, tone: 'red', name: true }))] });
    const between = (black, red, ...ns) => ({ focus: probes(black, red, traceOf(...ns)), ...(black.hole || red.some((e) => e.hole) ? {} : { wires: red.map((e) => ({ a: black, b: e, color: '#d62c1a' })) }) });

    const loose = board ? board.items.filter((i) => i.kind === 'module' && i.mount.startsWith('socket')) : [], fixed = board ? board.items.filter((i) => i.kind === 'module' && !i.mount.startsWith('socket')) : [];
    const ground = nodes.filter((n) => n.kind === 'ground').sort((a, b) => b.ends.length - a.ends.length)[0];
    const supplies = nodes.filter((n) => n.kind === 'power' && (!board || n.ends[0].hole));
    const probe = (black, red) => tr('Black probe on {black}, red on {red}.', { black, red });
    const SILENT = { tone: 'silent', text: tr('no beep') }, BEEP = { tone: 'beep', text: tr('beep') };
    const OFF = tr('Nothing powered: multimeter on the beep');
    const out = [...loose.map((i) => i.label), ...(cell ? [mark('the cell')] : []), ...(cords.some((c) => c.plugs || c.ribbon) ? [mark('the plugs')] : [])];
    if (ground || nodes.some((n) => n.ends.length > 1)) {
      const soldered = trn(fixed.length, '{names} is soldered: through a chip the meter shows a value, only a beep is a short.', '{names} are soldered: through a chip the meter shows a value, only a beep is a short.', { names: list(fixed.map((i) => i.label)) });
      if (out.length) tasks.push({ id: `t:out ${out.join()}`, group: OFF, title: tr('Take out {list}', { list: list(out.map((x) => tr(x))) }), note: `${tr('The USB cables too: a measure on a powered board means nothing.')}${fixed.length ? ` ${soldered}` : ''}` });
      const pairs = [];
      if (ground) for (const s of supplies) pairs.push([s, ground]);
      supplies.forEach((a, i) => supplies.slice(i + 1).forEach((b) => pairs.push([a, b])));
      for (const [a, b] of pairs) tasks.push({ id: `t:short ${a.ends[0].text}/${b.ends[0].text}`, group: OFF, expect: SILENT, title: list([tr(a.name), b.name.toLowerCase() === 'ground' ? tr('ground') : tr(b.name)]), note: `${probe(b.ends[0].text, a.ends[0].text)} ${b === ground ? tr('A beep here is a short: do not power anything until it is found. A capacitor may chirp once.') : tr('They must not touch.')}`, ...between(b.ends[0], [a.ends[0]], a, b) });
      if (board) for (const row of board.rowsOf) {
        const own = row.map((p) => nl.nodeOf.get(`@${p.key}`)), same = [];
        if (!own.some(Boolean)) continue;
        for (let k = 1; k < row.length; k++) if (own[k] && own[k] === own[k - 1]) same.push(list([holeName(row[k - 1].hole), holeName(row[k].hole)]));
        if (same.length === row.length - 1) continue;
        const a = holeName(row[0].hole), z = holeName(row.at(-1).hole);
        tasks.push({ id: `t:row ${a}-${z}`, group: OFF, expect: SILENT, title: tr('{a} to {z}, neighbours', { a, z }), note: `${tr('{name}: slide the two probes along, one hole apart. A beep is a drop of solder too many.', { name: row[0].item })}${same.length ? ` ${tr('{list} are joined on purpose.', { list: list(same) })}` : ''}`, focus: { trace: [], holes: row.map((p, k) => ({ h: p.hole, tone: k % 2 ? 'red' : 'black', name: k === 0 || k === row.length - 1 })) } });
      }
      const rank = { ground: 0, power: 1, signal: 2 };
      for (const n of nodes.filter((x) => x.ends.length > 1).sort((a, b) => !!b.ends[0].hole - !!a.ends[0].hole || rank[a.kind] - rank[b.kind])) {
        const [first, ...rest] = n.ends;
        tasks.push({ id: `t:join ${n.ends.map((e) => e.text).join()}`, group: OFF, expect: BEEP, title: first.hole ? tr(n.name) : list([first.text, rest[0].text]), note: rest.length > 1 ? tr('Black probe on {black}, red on {red}, one after the other.', { black: first.text, red: list(rest.map((e) => e.text)) }) : probe(first.text, rest[0].text), ...between(first, rest, n) });
      }
    }
    // the first power: what the battery feeds, through the switches
    const fed = new Set(nodes.filter((n) => n.pins.some((k) => { const p = nl.pins.get(k); return p.role === 'battery+' || p.role === 'power-out'; })).map((n) => n.id));
    const viaSwitch = new Set();
    for (let grown = true; grown;) {
      grown = false;
      for (const b of nl.blocks) if (b.category === 'switches' && b.pins.length === 2) {
        const [a, z] = b.pins.map((p) => nl.nodeOf.get(p.key)?.id);
        for (const [x, y] of [[a, z], [z, a]]) if (fed.has(x) && y && !fed.has(y) && nodes.find((n) => n.id === y)?.kind !== 'ground') { fed.add(y); viaSwitch.add(y); grown = true; }
      }
    }
    const ON = tr('First power: multimeter on volts');
    const volts = (n) => Number(n.name.match(/(\d+(?:[.,]\d+)?)\s*V\b/)?.[1]?.replace(',', '.')) || null;
    if (ground) {
      const last = [];
      const measure = (n, text, note, name = tr(n.name)) => tasks.push({ id: `t:volts ${n.name} ${n.ends[0].text}`, group: ON, expect: { tone: 'volts', text }, title: name, note: `${probe(ground.ends[0].text, n.ends[0].text)} ${note}`.trim(), ...between(ground.ends[0], [n.ends[0]], ground, n) });
      const lion = cell && /18650|li-?ion|li-?po/i.test(project.parts[cell].part), pouch = cell && /li-?po/i.test(project.parts[cell].part); // a pouch has a plug, no holder
      const live = nodes.filter((n) => fed.has(n.id) && !volts(n));
      // where the board gets it; before a switch, where it can be measured with the board still off
      const atBoard = live.filter((n) => !board || n.ends[0].hole), before = live.filter((n) => viaSwitch.size && !viaSwitch.has(n.id) && n.pins.some((k) => nl.pins.get(k).role === 'power-out') && !n.ends[0].hole);
      if (cell && (atBoard.length || before.length)) {
        const range = lion ? tr('{a} to {b} V', { a: '3.0', b: '4.2' }) : tr('the voltage of the battery'), charger = Object.values(project.parts).some((p) => /tp4056/i.test(p.part));
        tasks.push({ id: `t:cell ${cell}`, group: ON, title: pouch ? (viaSwitch.size ? tr('Connect the battery, the right way round, switch off') : tr('Connect the battery, the right way round')) : viaSwitch.size ? tr('Put the cell in, the right way round, switch off') : tr('Put the cell in, the right way round'), note: `${pouch ? tr('Its red wire on the +, whatever the shape of the plug: makers do not all wire it the same way.') : tr('Its + on the + of the holder.')} ${tr('Check it twice: this is the one mistake that burns parts.')}`, wires: cords.flatMap((c) => c.wires).filter((w) => [w.a, w.b].some((e) => e.part === cell)) });
        const sign = tr('A minus sign means it is reversed: take the cell out at once.'), asleep = charger ? ` ${tr('Nothing at all? Plug the charger in once, its protection wakes up.')}` : '';
        for (const n of before) measure(n, range, `${tr('The switch is still off, the board has no power.')} ${sign}${asleep}`, n.ends[0].text);
        for (const n of atBoard) measure(n, range, `${viaSwitch.has(n.id) ? `${tr('Switch on.')} ` : ''}${before.length ? '' : sign + asleep}`);
        const usb = board?.items.find((i) => i.kind === 'module' && i.pins.some((p) => /^(5V|VBUS|VUSB)$/i.test(p.name) && fed.has(nl.nodeOf.get(`@${i.id}.${p.name}`)?.id)));
        if (usb) last.push({ id: `t:usb ${usb.id}`, group: ON, title: viaSwitch.size ? tr('Switch off before you plug the USB of the {label}', { label: usb.label }) : tr('Cell out before you plug the USB of the {label}', { label: usb.label }), note: viaSwitch.size ? tr('Its 5 V pin is on the line of the battery: with the switch on, the USB can push 5 V into the cell. Every time, not only today.') : tr('Its 5 V pin is on the line of the battery: with the cell in, the USB can push 5 V into the cell. Every time, not only today.'), focus: { items: [usb.id] }, side: 'top' });
      }
      if (loose.length) tasks.push({ id: `t:plug ${loose.map((i) => i.id).join()}`, group: ON, title: tr('Power off, then plug {list} in', { list: list(loose.map((i) => i.label)) }), note: loose.map((i) => `${i.label}: ${inHoles(i.pins[0].name, i.pins[0].hole, i.pins.at(-1).name, i.pins.at(-1).hole)}`).join('. ') + '.', focus: { items: loose.map((i) => i.id) }, side: 'top' });
      for (const n of supplies.filter(volts)) measure(n, tr('{a} to {b} V', { a: (volts(n) * 0.95).toFixed(1), b: (volts(n) * 1.05).toFixed(1) }), tr('With the power on.'));
      tasks.push(...last);
    }
    return { id: 'test', title: tr('Test'), side: 'under', lead: tr('Before the battery, not after. Two minutes with a multimeter save the parts.'), tasks };
  }

  // ---------------------------------------------------------------- 6. in the box
  function assemble() {
    return { id: 'assemble', title: tr('Assemble'), lead: tr('The scene as you designed it, filling up as you tick. Drag to turn it around, and take any line first: the order is yours.'), paper: tr('Where everything sits, as it was designed.'),
      tasks: [
        ...openings.map((o) => ({ id: `a:open ${o.id}`, group: tr('Openings to make'), title: tr('Opening for {label}', { label: label(o.id) }), note: `${o.text}.`, look: o.id })),
        ...inside.map((p) => ({ id: `a:in ${p.id}`, group: tr('In place'), title: p.label, note: '', look: p.id })),
      ] };
  }
}

const split = (key) => { const k = key.indexOf('.'); return [key.slice(0, k), key.slice(k + 1)]; };
const endId = (e) => e.text;
const BAND = [[0x111111, mark('black')], [0x6b3a1e, mark('brown')], [0xc0281c, mark('red')], [0xe07a1c, mark('orange')], [0xe8c81e, mark('yellow')], [0x1e8f3a, mark('green')], [0x2456b8, mark('blue')], [0x7a3fa0, mark('violet')], [0x8a8d91, mark('grey')], [0xf2f2f2, mark('white')], [0xc9a24a, mark('gold')]];
export const bandText = (bands) => plain(bands.map((b) => tr(BAND.find(([c]) => c === b)?.[1] || '?')).join(', '));

// The board as it is built: what is soldered on it, hole by hole, and its wires
function readBoard(def, layout, env) {
  const info = env.describe(def.items, layout), H = pinHoles(layout, info), nets = def.nets || [];
  const { cols, rows } = layout;
  const [w, d] = layout.mm || [(cols - 1) * PITCH + 4, (rows - 1) * PITCH + 4];
  const items = [], solder = [], rowsOf = [];
  for (const [id, it] of Object.entries(info)) {
    const place = layout.items?.[id], at = place?.at;
    if (!at) continue;
    const text = it.label || plain(it.name) || id;
    const pins = Object.keys(it.pinOffsets).map((name) => ({ name, hole: H[`${id}.${name}`] }));
    const mount = it.kind === 'module' ? mountOf(env.meta(it.part).footprint, place) : null, conn = it.kind === 'header' ? place.conn || 'dupont' : null;
    const item = { id, kind: it.kind, part: it.part, options: it.options, label: text, at, w: it.w, h: it.h, pins, mount, conn, comps: [] };
    items.push(item);
    const asRow = (names) => names.map((pin) => ({ pin, hole: H[`${id}.${pin}`], key: `${id}.${pin}`, item: text }));
    const base = { item: id, itemLabel: text, part: it.part };
    if (it.kind === 'module') {
      const fp = env.meta(it.part).footprint, rs = fp.rows.map((r) => asRow(r.pins));
      rowsOf.push(...rs);
      solder.push({ ...base, type: mount.startsWith('socket') ? 'socket' : 'module', low: mount === 'socket-low', flush: mount === 'flush', note: fp.note, rows: rs, face: fp.faces?.find(([v]) => v === (place.face || fp.faces[0][0]))?.[1] });
    } else if (it.kind === 'header') {
      rowsOf.push(asRow(it.pins));
      if (conn !== 'solder') solder.push({ ...base, type: 'header', conn, rows: [asRow(it.pins)] });
    } else if (it.kind === 'passives') (it.parts || []).forEach((p, k) => {
      const ends = [p.from, p.to].map((h) => { const [i, j] = turned(h, ...it.size, it.rot); return [at[0] + i, at[1] + j]; });
      const value = p.value || (it.parts.length === 1 ? it.value : null) || null;
      const bands = p.bands || (value ? bandsOf(value) : null);
      item.comps.push({ type: p.type, ends, value, bands });
      solder.push({ ...base, type: p.type, k, value, bands, hint: it.silkscreen?.text || text, rows: [ends.map((hole) => ({ hole }))] });
    });
  }
  solder.sort((a, b) => FLAT_FIRST[a.type] - FLAT_FIRST[b.type]);
  const owner = netOfHole(H, nets);
  const wires = wiresUnder(layout, H, nets).wires.filter((x) => holeName(x.ha) !== holeName(x.hb)).map((x) => {
    const kind = wireKind(x, owner), n = nets[x.net];
    const mm = Math.hypot(x.ha[0] - x.hb[0], x.ha[1] - x.hb[1]) * PITCH;
    return { id: `w:${[holeName(x.ha), holeName(x.hb)].sort().join('-')}`, ha: x.ha, hb: x.hb, kind, net: n?.name || mark('Wire'), mm,
      color: hex(def.netColors?.[n?.net]), cut: kind === 'bridge' ? 0 : Math.ceil((mm + (kind === 'bare' ? 4 : 10)) / 5) * 5 };
  });
  return { cols, rows, w, d, mm: layout.mm || null, pcb: !!layout.pcb, items, solder, wires, holes: H, rowsOf };
}

// What was done and is no longer in the plan: { wires: ['A1 to B2', …] } by step.
// done: { task id: its title }. Only what is soldered has to be undone by hand.
export function leftovers(plan, done) {
  const known = new Set(plan.steps.flatMap((s) => s.tasks.map((t) => t.id)));
  const step = { p: 'place', w: 'wires', c: 'cables' };
  return Object.entries(done).filter(([id]) => step[id[0]] && id[1] === ':' && !known.has(id) && !id.startsWith('p:corner')).map(([id, title]) => ({ id, title, step: step[id[0]] }));
}
