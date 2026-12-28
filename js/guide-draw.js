// The drawings of the build guide (js/guide.js), as SVG text: no page and no scene
// here. The perfboard is drawn in millimetres, so the same drawing prints at its
// real size. Colours are classes, set in guide.css (on screen and on paper).
import { holeName } from './guide-plan.js';
import { tr } from './i18n.js';

const P = 2.54;
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const css = (n) => `#${n.toString(16).padStart(6, '0')}`;
const f = (v) => Math.round(v * 100) / 100;

// board: guidePlan().board. side: 'top' (components) or 'under' (solder side, mirrored).
// focus: what is being done. done: Set of the wires that are in place.
// placed: what is already soldered on the component side ('item' or 'item:k' for
// one component of a block), or 'all'.
// all: every wire at full strength (on paper). bare: no names, for the 1:1 print.
export function boardSvg(b, { side = 'top', focus = {}, done = new Set(), placed = 'all', all = false, bare = false, title = '' } = {}) {
  const under = side === 'under', m = bare ? 0.5 : 5.2;
  const x0 = (b.w - (b.cols - 1) * P) / 2, y0 = (b.d - (b.rows - 1) * P) / 2;
  const X = (c) => f(under ? b.w - x0 - c * P : x0 + c * P), Y = (r) => f(y0 + r * P);
  // names stay readable on a big board shown whole
  const fs = Math.max(1.5, Math.min(2.4, b.w / 48)), step = fs > P * 0.8 ? 2 : 1;
  const lit = [...(focus.holes || []).map((h) => h.h), ...(focus.lit || [])], litC = new Set(lit.map((h) => h[0])), litR = new Set(lit.map((h) => h[1]));
  const out = [`<svg class="g-board ${side}" viewBox="${-m} ${-m} ${f(b.w + 2 * m)} ${f(b.d + 2 * m)}" ${bare ? `style="width:${f(b.w + 2 * m)}mm;height:${f(b.d + 2 * m)}mm"` : ''} role="img" aria-label="${esc(title || (b.pcb ? (under ? tr('The circuit board, solder side') : tr('The circuit board, component side')) : under ? tr('The perfboard, solder side') : tr('The perfboard, component side')))}">`];
  out.push(`<rect class="pcb" x="0" y="0" width="${f(b.w)}" height="${f(b.d)}" rx="1"/>`);
  if (!bare) {
    const names = [];
    for (let c = 0; c < b.cols; c++) if (litC.has(c) || c % step === 0) for (const y of [-1.7, b.d + 1.7 + fs * 0.7]) names.push(`<text class="${litC.has(c) ? 'lit' : ''}" x="${X(c)}" y="${f(y)}" text-anchor="middle">${holeName([c, 0]).slice(0, -1)}</text>`);
    for (let r = 0; r < b.rows; r++) for (const [x, a] of [[-1.5, 'end'], [b.w + 1.5, 'start']]) names.push(`<text class="${litR.has(r) ? 'lit' : ''}" x="${f(x)}" y="${f(Y(r) + fs * 0.35)}" text-anchor="${a}">${r + 1}</text>`);
    out.push(`<g class="coords" font-size="${f(fs)}">${names.join('')}</g>`);
  }
  // the corner to mark: a triangle, so that it cannot be taken for a hole
  const cx = under ? b.w : 0, dir = under ? -1 : 1, t = Math.min(2.6, Math.max(1.6, x0 + 0.8));
  if (!b.pcb) out.push(`<path class="corner" d="M${f(cx)} 0h${dir * t}L${f(cx)} ${t}z"/>`);
  const pads = [], drills = [], used = b.pcb && new Set(Object.values(b.holes).map(String)); // a made board has only the holes it needs
  for (let c = 0; c < b.cols; c++) for (let r = 0; r < b.rows; r++) { if (used && !used.has(`${c},${r}`)) continue; const at = `M${X(c)} ${Y(r)}h0`; pads.push(at); drills.push(at); }
  out.push(`<path class="pads" d="${pads.join('')}"/><path class="drills" d="${drills.join('')}"/>`);
  const items = b.items.filter((i) => i.kind !== 'pads'), mine = new Set(focus.items || []);
  const wires = [...b.wires].sort((p, q) => rank(p) - rank(q));
  const isPlaced = (id, k) => placed === 'all' || placed.has(k === undefined ? id : `${id}:${k}`);
  function rank(w) { if (focus.trace?.includes(w.id)) return 2; return (focus.wires || []).includes(w.id) ? 2 : done.has(w.id) ? 1 : 0; }
  if (under) {
    // the parts are on the other face: their outline only
    for (const i of items) out.push(outline(i, 'ghost'));
    for (const w of wires) out.push(wire(w));
  } else {
    for (const i of items) if (!mine.has(i.id)) out.push(body(i, false));
    for (const i of items) if (mine.has(i.id)) out.push(body(i, true));
  }
  if (!bare) out.push(...labels());
  for (const h of focus.holes || []) out.push(target(h));
  out.push('</svg>');
  return out.join('');

  function box(i, grow = P / 2) {
    const a = X(under ? i.at[0] + i.w - 1 : i.at[0]);
    return { x: f(a - grow), y: f(Y(i.at[1]) - grow), w: f((i.w - 1) * P + 2 * grow), h: f((i.h - 1) * P + 2 * grow) };
  }
  function outline(i, cls) { const r = box(i); return `<rect class="${cls}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="0.6"/>`; }
  function wire(w) {
    const now = (focus.wires || []).includes(w.id), on = now || all || done.has(w.id);
    const line = (cls, extra = '') => `<line class="${cls}" x1="${X(w.ha[0])}" y1="${Y(w.ha[1])}" x2="${X(w.hb[0])}" y2="${Y(w.hb[1])}" ${extra}/>`;
    const joints = on ? [w.ha, w.hb].map((h) => `<circle class="joint" cx="${X(h[0])}" cy="${Y(h[1])}" r="0.72"/>`).join('') : '';
    const color = w.kind === 'insulated' ? w.color : '#d5d9dc';
    return `<g class="wire ${now ? 'now' : on ? 'in' : 'todo'} ${focus.trace ? (focus.trace.includes(w.id) ? 'traced' : 'dim') : ''}" data-wire="${esc(w.id)}">${now ? line('glow') : ''}${on ? line('edge') : ''}${line('core', `stroke="${esc(on ? color : w.color)}"`)}${joints}</g>`;
  }
  function body(i, now) {
    const cls = `part ${now ? 'now' : isPlaced(i.id) ? 'in' : 'other'}`, r = box(i);
    if (i.kind === 'passives') {
      return `<g data-item="${esc(i.id)}">${i.comps.map((c, k) => component(c, now && (focus.comp === undefined || focus.comp === k), isPlaced(i.id, k))).join('')}</g>`;
    }
    const row = (holes, sq) => { // a strip of pins
      const xs = holes.map((h) => X(h[0])), ys = holes.map((h) => Y(h[1])), g = P / 2 - 0.05;
      return `<rect class="strip" x="${f(Math.min(...xs) - g)}" y="${f(Math.min(...ys) - g)}" width="${f(Math.max(...xs) - Math.min(...xs) + 2 * g)}" height="${f(Math.max(...ys) - Math.min(...ys) + 2 * g)}" rx="0.3"/>`
        + holes.map((h) => `<rect class="${sq}" x="${f(X(h[0]) - 0.36)}" y="${f(Y(h[1]) - 0.36)}" width="0.72" height="0.72"/>`).join('');
    };
    if (i.kind === 'header') return `<g class="${cls}" data-item="${esc(i.id)}">${i.conn === 'solder' ? outline(i, 'solder-row') : row(i.pins.map((p) => p.hole), 'pin')}</g>`;
    const rows = new Map(); // the pins of a module, by strip
    const across = i.pins.filter((p) => p.hole[1] === i.pins[0].hole[1]).length > 1;
    for (const p of i.pins) { const k = across ? p.hole[1] : p.hole[0]; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(p.hole); }
    return `<g class="${cls}" data-item="${esc(i.id)}"><rect class="module" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="0.8"/>${[...rows.values()].map((h) => row(h, i.mount?.startsWith('socket') ? 'socket' : 'pin')).join('')}</g>`;
  }
  function component(c, now, there) {
    const [a, z] = c.ends.map((h) => [X(h[0]), Y(h[1])]), len = Math.hypot(z[0] - a[0], z[1] - a[1]);
    const ang = f(Math.atan2(z[1] - a[1], z[0] - a[0]) * 180 / Math.PI), L = Math.min(6.3, len * 0.72);
    const bands = (c.bands || []).map((col, k) => `<rect x="${f(len / 2 + [-0.34, -0.16, 0.02, 0.32][k] * L - 0.27)}" y="-1.1" width="0.55" height="2.2" fill="${css(col)}"/>`).join('');
    const shape = c.type === 'resistor' ? `<rect class="resistor" x="${f(len / 2 - L / 2)}" y="-1.1" width="${f(L)}" height="2.2" rx="0.9"/>${bands}` : `<ellipse class="cap" cx="${f(len / 2)}" cy="0" rx="2.3" ry="1.1"/>`;
    return `<g class="part comp ${now ? 'now' : there ? 'in' : 'other'}" transform="translate(${a[0]} ${a[1]}) rotate(${ang})"><line class="leg" x1="0" y1="0" x2="${f(len)}" y2="0"/>${shape}<circle class="joint" cx="0" cy="0" r="0.5"/><circle class="joint" cx="${f(len)}" cy="0" r="0.5"/></g>`;
  }
  // what a block is, in its middle; the names of its pins when it is being placed
  function labels() {
    const res = [];
    for (const i of items) {
      const r = box(i), now = mine.has(i.id) && !under;
      if (i.kind === 'module') res.push(name(r.x + r.w / 2, r.y + r.h / 2, i.label, Math.min(1.9, (r.w - 1) / (i.label.length * 0.56)), now ? 'now' : ''));
      if (!now || focus.quiet || i.kind === 'passives') continue;
      for (const p of i.pins) { // beside the pin, towards the free side
        const inRow = i.pins.filter((q) => q.hole[1] === p.hole[1]).length > 1;
        const up = p.hole[1] - i.at[1] >= i.h / 2, right = p.hole[0] - i.at[0] < i.w / 2;
        const [dx, dy, turn] = i.kind === 'module' ? (inRow ? [0, up ? -1.7 : 1.7, 1] : [right ? 1.7 : -1.7, 0, 0])
          : inRow ? [0, p.hole[1] < b.rows / 2 ? 1.7 : -1.7, 1] : [p.hole[0] < b.cols / 2 ? 1.7 : -1.7, 0, 0];
        const x = f(X(p.hole[0]) + dx), y = f(Y(p.hole[1]) + dy), out1 = turn ? dy < 0 : dx < 0;
        res.push(`<text class="pin-name" font-size="1.35" text-anchor="${turn ? (out1 ? 'start' : 'end') : out1 ? 'end' : 'start'}" transform="translate(${x} ${y})${turn ? ' rotate(-90)' : ''}" dy="0.47">${esc(p.name)}</text>`);
      }
    }
    return res;
  }
  function name(x, y, text, size, cls) { const w = text.length * size * 0.6 + 1.2; return `<rect class="name-back" x="${f(x - w / 2)}" y="${f(y - size * 0.85)}" width="${f(w)}" height="${f(size * 1.7)}" rx="0.5"/><text class="block-name ${cls}" x="${f(x)}" y="${f(y + size * 0.35)}" font-size="${f(size)}" text-anchor="middle">${esc(text)}</text>`; }
  function target({ h, tone = '', color, name: named }) {
    const x = X(h[0]), y = Y(h[1]), text = holeName(h), w = text.length * 1.15 + 1.1, up = h[1] > 0;
    const ty = up ? y - 3.1 : y + 3.1, tx = Math.min(Math.max(x, w / 2 + 0.2), b.w - w / 2 - 0.2);
    return `<g class="target ${tone}"><circle class="halo" cx="${x}" cy="${y}" r="1.45"/><circle class="ring" cx="${x}" cy="${y}" r="1.45" ${color ? `style="stroke:${esc(color)}"` : ''}/>${named ? `<rect class="tag" x="${f(tx - w / 2)}" y="${f(ty - 1.15)}" width="${f(w)}" height="2.3" rx="0.6"/><text class="tag-t" x="${f(tx)}" y="${f(ty + 0.66)}" font-size="1.85" text-anchor="middle">${text}</text>` : ''}</g>`;
  }
}

// The wires of a cable, from pin to pin: names at both ends, one line per wire
export function wiresSvg(wires) {
  const rh = 30, w = 420, h = wires.length * rh, room = 112;
  const txt = (e) => (e.hole ? holeName(e.hole) : e.pin || e.text);
  return `<svg class="g-wires" viewBox="0 0 ${w} ${h}" style="max-height:${h * 1.35}px" role="img" aria-label="${esc(wires.map((x) => tr('{a} to {b}', { a: x.a.text, b: x.b.text })).join(', '))}">${wires.map((x, k) => {
    const y = k * rh + rh / 2;
    return `<text x="${room - 12}" y="${y + 5.5}" text-anchor="end">${esc(txt(x.a))}</text><text x="${w - room + 12}" y="${y + 5.5}">${esc(txt(x.b))}${x.b.hole && x.b.pin ? `<tspan class="soft" dx="7">${esc(x.b.pin)}</tspan>` : ''}</text>
      <line class="edge" x1="${room}" y1="${y}" x2="${w - room}" y2="${y}"/><line x1="${room}" y1="${y}" x2="${w - room}" y2="${y}" stroke="${esc(x.color)}" stroke-width="5" stroke-linecap="round"/>`;
  }).join('')}</svg>`;
}
