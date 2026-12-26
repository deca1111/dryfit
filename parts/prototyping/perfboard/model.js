// A 2.54 mm perfboard with what is mounted on it, and the wiring underneath.
//
// build({ layout, items, nets, netColors }, lib)
//   layout   size and placement (a variant's "board"): { cols, rows, mm?: [w, d],
//            standoff?: {len, side}, pcb?: true (a made circuit board: tracks, no grid of holes), items: { itemId: { at: [col, row], rot?, mount?, conn? } },
//            runs?: [[end, end], …] }; rot: quarter turns, clockwise from above;
//            runs: the wires drawn by hand underneath (see layout.js)
//   items    what can be mounted, by id (see ITEM KINDS below); an item that has
//            no position in the layout is not mounted
//   nets     what is tied together under the board:
//            [{ net: 'gnd', name: 'Ground', pins: ['esp.GND', 'sensor.GND', ...] }]
//   netColors  colour of each net kind, for the insulated jumpers
//
// ITEM KINDS (positions inside an item are in holes, from its top-left hole):
//   module    a library part on its pin rows: { kind, part, name, options? }
//             its footprint (pin rows, size, body position) comes from its part.json;
//             layout options: mount 'socket' (female headers, 8.5 mm high, removable, default),
//             'socket-low' (the same, 5 mm high: the pins of the module may need a trim),
//             'solder' (on its own pins) or 'flush' (flat against the board, no plastic
//             between them: the lowest and the stiffest); face, when the footprint has `faces` (its header can be
//             soldered on either face): 'over' (the model turned over) or 'flat'
//             a footprint with `legs` is a component soldered on its own legs (no choice of
//             mount), one with `ownHeader` a module whose model has its header already;
//             its model is built with onBoard: true
//   header    a row of pins for an off-board cable: { kind, name, pins: [...], dir: 'x'|'z',
//             silkscreen: { text, width, size } }
//             layout option conn: 'dupont' (straight, default), 'angle' (right-angle), 'solder'
//             or 'jst' (JST PH side entry, for a battery; its pins are 2 mm apart: for a made board)
//   passives  through-hole resistors and capacitors: { kind, name, size: [w, h],
//             parts: [{ type: 'resistor'|'ceramic-cap', from: [i, j], to: [i, j], value?, bands? }],
//             pins: { name: [i, j] }, silkscreen: { text, size } }
//   pads      solder pads for wires: { kind, name, pins: { name: [i, j] }, silkscreen: { name: text } }
// Items may also carry label / labelY (the tag shown in the scene); the board ignores them.
//
// Wire anchors are named '<itemId>.<pin>' (e.g. 'screen.BUSY', 'power.VIN').
import { THREE, MAT, PITCH, std, mesh, box, cyl, anchor, solderBlob, textPlane } from '../../common.js';
import { describeItems, mountOf, pinHoles, turned, wiresUnder, bandsOf, netOfHole, wireKind } from './layout.js';
export * from './layout.js';

export const BOARD_T = 1.6;
export const BOARD_LIFT = 6;
export const cloneLayout = (l) => JSON.parse(JSON.stringify(l));

export function boardSize(l) {
  if (l.mm) return { w: l.mm[0], d: l.mm[1] }; // a real off-the-shelf board (wider margins)
  return { w: (l.cols - 1) * PITCH + 4, d: (l.rows - 1) * PITCH + 4 };
}
function grid(l) {
  const x0 = -((l.cols - 1) * PITCH) / 2, z0 = -((l.rows - 1) * PITCH) / 2;
  return { x: (i) => x0 + i * PITCH, z: (j) => z0 + j * PITCH, x0, z0 };
}
export function holeAt(l, x, z) {
  const G = grid(l);
  return [Math.round((x - G.x0) / PITCH), Math.round((z - G.z0) / PITCH)];
}
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

const pinLabel = (key) => { const k = key.indexOf('.'); return `${key.slice(k + 1)} (${key.slice(0, k)})`; };

// Items that stick out of the board or overlap, and right-angle headers away from an edge.
export function validate(l, info) {
  const warnings = [], bad = new Set(), occ = new Map(), pairs = new Set();
  for (const [id, it] of Object.entries(info)) {
    const at = l.items?.[id]?.at;
    if (!at) continue;
    const [i, j] = at;
    if (i < 0 || j < 0 || i + it.w > l.cols || j + it.h > l.rows) {
      bad.add(id);
      warnings.push(`${it.name} sticks out of the board.`);
    }
    for (let a = i; a < i + it.w; a++) for (let b = j; b < j + it.h; b++) {
      const k = `${a},${b}`, other = occ.get(k);
      if (other && other !== id) { bad.add(id); bad.add(other); pairs.add([other, id].sort().join('|')); }
      else occ.set(k, id);
    }
  }
  for (const p of pairs) {
    const [a, b] = p.split('|');
    warnings.push(`${info[a].name} overlaps ${lower(info[b].name)}.`);
  }
  for (const [id, it] of Object.entries(info)) {
    const at = l.items?.[id]?.at;
    if (it.kind !== 'header' || !at) continue;
    const { conn } = l.items[id];
    if (conn === 'jst' && !l.pcb) warnings.push(`${it.name} is a JST PH: its pins are 2 mm apart, it needs a made circuit board.`);
    if (conn === 'jst' && edgeOut(l, at, it.dir).gap > 1) warnings.push(`${it.name} opens toward the board, not over its edge: its plug may not go in.`);
    if (conn === 'angle' && edgeOut(l, at, it.dir).gap > 0) {
      warnings.push(`${it.name} is right-angled but not at the board edge: its plugs pass over the board.`);
    }
  }
  return { warnings, bad };
}

// For a right-angle header: which board edge (perpendicular to the row) is closest.
function edgeOut(l, [i, j], axis) {
  if (axis === 'x') {
    const top = j, bottom = l.rows - 1 - j;
    return top <= bottom ? { dx: 0, dz: -1, gap: top } : { dx: 0, dz: 1, gap: bottom };
  }
  const left = i, right = l.cols - 1 - i;
  return left <= right ? { dx: -1, dz: 0, gap: left } : { dx: 1, dz: 0, gap: right };
}

// ---------------------------------------------------------------- geometry
function boardTexture(l, w, d, G, used) {
  const s = 16; // px per mm
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(d * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d6a45';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let k = 0; k < (w * d) / 1.2; k++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
    ctx.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 1);
  }
  for (let i = 0; i < l.cols; i++) for (let j = 0; j < l.rows; j++) {
    if (l.pcb && !used.has(`${i},${j}`)) continue; // a made board has only the holes it needs
    const x = (G.x(i) + w / 2) * s, y = (G.z(j) + d / 2) * s;
    ctx.fillStyle = '#cfd3d0';
    ctx.beginPath();
    ctx.arc(x, y, 0.85 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.arc(x, y, 0.42 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export const SOCKET_H = { socket: 8.5, 'socket-low': 5 };
export function femaleHeader(n, cx, y0, cz, axis = 'x', h = SOCKET_H.socket) {
  const g = new THREE.Group();
  const [w, d] = axis === 'x' ? [n * PITCH, PITCH] : [PITCH, n * PITCH];
  g.add(box(w, h, d, MAT.plastic, cx, y0 + h / 2, cz));
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * PITCH;
    g.add(box(0.9, 0.05, 0.9, MAT.hole, axis === 'x' ? cx + o : cx, y0 + h + 0.02, axis === 'x' ? cz : cz + o));
  }
  return g;
}

// A module on its pin rows: female headers (socket) or soldered on its own pins.
function moduleItem(id, it, at, l, G, T, lib) {
  const g = new THREE.Group();
  const fp = lib.meta(it.part).footprint;
  const mount = mountOf(fp, l.items[id]), socket = SOCKET_H[mount], flush = mount === 'flush' || (mount === 'solder' && !!(fp.legs || fp.ownHeader));
  for (const row of fp.rows) {
    const n = row.pins.length, ends = [it.pinOffsets[row.pins[0]], it.pinOffsets[row.pins[n - 1]]];
    const cx = G.x(at[0] + (ends[0][0] + ends[1][0]) / 2), cz = G.z(at[1] + (ends[0][1] + ends[1][1]) / 2);
    if (flush) continue;
    const axis = (row.dir === 'z') !== (it.rot % 2 === 1) ? 'z' : 'x';
    const [w, d] = axis === 'z' ? [PITCH, n * PITCH] : [n * PITCH, PITCH];
    g.add(socket ? femaleHeader(n, cx, T, cz, axis, socket) : box(w, 2.5, d, MAT.plastic, cx, T + 1.25, cz));
  }
  const built = lib.build(it.part, { ...(it.options || {}), onBoard: true });
  let off = fp.body.offsetMm || [0, 0], bodyAt = fp.body.at;
  if (it.over) { off = [off[0], -off[1]]; bodyAt = [bodyAt[0], it.size[1] - 1 - bodyAt[1]]; }
  for (let k = 0; k < it.rot; k++) off = [-off[1], off[0]];
  const body = turned(bodyAt, ...it.size, it.rot);
  // seatMm: the height, in the model, of the lower and upper faces of its PCB
  // flushMm: the height, in the model, of what touches the board when it lies flat on it
  const [seat, high] = fp.body.seatMm || [0, 0], low = flush ? fp.body.flushMm ?? seat : seat;
  built.group.position.set(G.x(at[0] + body[0]) + off[0], T + (socket || (flush ? 0 : 2.5)) + (it.over ? high : -low), G.z(at[1] + body[1]) + off[1]);
  built.group.rotation.order = 'YXZ';
  if (it.over) built.group.rotation.x = Math.PI;
  if (it.rot) built.group.rotation.y = -it.rot * Math.PI / 2;
  g.add(built.group);
  return { group: g, built };
}

// Header for an off-board cable: straight Dupont, right-angle, or wires soldered in.
function header(id, it, origin, l, G, T, anchors) {
  const g = new THREE.Group();
  const n = it.pins.length, axis = it.dir || 'x', type = l.items[id]?.conn || 'dupont';
  const holes = it.pins.map((p) => [origin[0] + it.pinOffsets[p][0], origin[1] + it.pinOffsets[p][1]]);
  const cx = G.x(axis === 'x' ? origin[0] + (n - 1) / 2 : origin[0]);
  const cz = G.z(axis === 'x' ? origin[1] : origin[1] + (n - 1) / 2);
  const along = axis === 'x' ? [n * PITCH, PITCH] : [PITCH, n * PITCH];
  const name = (k) => `${id}.${it.pins[k]}`;
  if (type === 'dupont') {
    g.add(box(along[0], 2.5, along[1], MAT.plastic, cx, T + 1.25, cz));
    holes.forEach(([i, j], k) => {
      const top = T + 2.5 + 6, bottom = -2.5;
      g.add(box(0.64, top - bottom, 0.64, MAT.gold, G.x(i), (top + bottom) / 2, G.z(j)));
      anchors[name(k)] = { ...anchor(G.x(i), T + 2.5, G.z(j), 0, 1, 0), housing: true };
    });
  } else if (type === 'angle') {
    const o = edgeOut(l, origin, axis);
    const py = T + 1.4;
    const bw = axis === 'x' ? along[0] : 2.5, bd = axis === 'x' ? 2.5 : along[1];
    g.add(box(bw, 2.54, bd, MAT.plastic, cx + o.dx * 1.6, T + 1.27, cz + o.dz * 1.6));
    holes.forEach(([i, j], k) => {
      const x = G.x(i), z = G.z(j);
      g.add(box(0.64, py + 2.5, 0.64, MAT.gold, x, (py - 2.5) / 2, z));
      const len = 8.8;
      g.add(box(o.dx ? len : 0.64, 0.64, o.dz ? len : 0.64, MAT.gold, x + (o.dx * len) / 2, py, z + (o.dz * len) / 2));
      anchors[name(k)] = { ...anchor(x + o.dx * 2.9, py, z + o.dz * 2.9, o.dx, 0, o.dz), housing: true };
    });
  } else if (type === 'jst') {
    // S2B-PH-K: 5.9 wide, 7.6 deep, 4.8 high (its place around the pins: estimated)
    const o = edgeOut(l, origin, axis), W = 3.9 + 2 * (n - 1), mid = 2.45;
    g.add(box(o.dx ? 7.6 : W, 4.8, o.dz ? 7.6 : W, MAT.white, cx + o.dx * mid, T + 2.4, cz + o.dz * mid));
    g.add(box(o.dx ? 0.1 : W - 1.4, 3.4, o.dz ? 0.1 : W - 1.4, MAT.hole, cx + o.dx * (mid + 3.8), T + 2.5, cz + o.dz * (mid + 3.8)));
    holes.forEach((_, k) => {
      const s = (k - (n - 1) / 2) * 2;
      anchors[name(k)] = { ...anchor(cx + (o.dx ? o.dx * (mid + 3.9) : s), T + 2.5, cz + (o.dz ? o.dz * (mid + 3.9) : s), o.dx, 0, o.dz), housing: false };
    });
  } else {
    holes.forEach(([i, j], k) => {
      g.add(solderBlob(G.x(i), T, G.z(j)));
      anchors[name(k)] = { ...anchor(G.x(i), T + 0.8, G.z(j), 0, 1, 0), housing: false };
    });
  }
  return g;
}

const BANDS_1M = [0x6b3a1e, 0x111111, 0x1e8f3a, 0xc9a24a]; // brown, black, green, gold
// a component on two holes, whichever way they lie: drawn along x, then turned
function between(G, a, b, draw) {
  const pa = [G.x(a[0]), G.z(a[1])], pb = [G.x(b[0]), G.z(b[1])];
  const g = draw(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / 2);
  g.position.set((pa[0] + pb[0]) / 2, 0, (pa[1] + pb[1]) / 2);
  g.rotation.y = -Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
  return g;
}
export function resistor(half, T, bands) {
  const g = new THREE.Group();
  const x1 = -half, x2 = half, z = 0;
  const cx = 0, y = T + 1.6;
  bands ||= BANDS_1M;
  const body = cyl(1.1, 6.2, MAT.resistor, cx, y, z, 20);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  bands.forEach((c, k) => {
    const dx = [-2, -0.9, 0.2, 2.1][k];
    const band = cyl(1.16, 0.55, std(c, { roughness: 0.4, metalness: c === 0xc9a24a ? 0.8 : 0 }), cx + dx, y, z, 20);
    band.rotation.z = Math.PI / 2;
    g.add(band);
  });
  for (const [xa, xb] of [[x1, cx - 3.1], [cx + 3.1, x2]]) {
    const lead = cyl(0.25, Math.abs(xb - xa), MAT.tin, (xa + xb) / 2, y, z, 8);
    lead.rotation.z = Math.PI / 2;
    g.add(lead);
  }
  for (const x of [x1, x2]) g.add(cyl(0.25, y - T + 0.2, MAT.tin, x, T + (y - T) / 2, z, 8));
  return g;
}

export function ceramicCap(half, T) {
  const g = new THREE.Group();
  const x1 = -half, x2 = half, z = 0;
  const disc = cyl(2.3, 1.3, MAT.capDisc, 0, T + 4.8, z, 24);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  for (const x of [x1, x2]) g.add(cyl(0.25, 3, MAT.tin, x, T + 1.5, z, 8));
  return g;
}

// The wires under the board (layout.js says which): short straight ones that
// cross no other pin are bare tinned wire, the rest insulated jumpers in the net
// colour.
function buildUnderside(l, G, H, nets, netColors) {
  const g = new THREE.Group();
  const owner = netOfHole(H, nets);
  const tin = std(0xc9cdd1, { metalness: 0.9, roughness: 0.3 });
  const track = std(0x4aa56c, { roughness: 0.5 });
  const mats = [tin, track];
  const netMat = {};
  for (const [k, c] of Object.entries(netColors)) { netMat[k] = std(c, { roughness: 0.45 }); mats.push(netMat[k]); }
  let length = 0, idx = 0;
  const used = new Set();
  const { wires, hand, issues } = wiresUnder(l, H, nets);

  for (const wire of wires) {
    const { ha, hb } = wire, n = nets[wire.net];
    if (ha[0] === hb[0] && ha[1] === hb[1]) continue;
    used.add(ha.join(',')).add(hb.join(','));
    const a = new THREE.Vector3(G.x(ha[0]), 0, G.z(ha[1]));
    const b = new THREE.Vector3(G.x(hb[0]), 0, G.z(hb[1]));
    const clear = wireKind(wire, owner) !== 'insulated';
    let m;
    if (l.pcb) { // a track: a flat strip
      const len = a.distanceTo(b);
      m = box(len + 0.8, 0.06, 0.8, track, (a.x + b.x) / 2, -0.03, (a.z + b.z) / 2);
      m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      length += len;
    } else if (clear) {
      a.y = b.y = -0.45;
      m = mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 2, 0.3, 8, false), tin);
      length += a.distanceTo(b);
    } else {
      const depth = -1.6 - (idx++ % 4) * 0.55;
      const pts = [
        a.clone().setY(0), a.clone().setY(-1.0), a.clone().lerp(b, 0.2).setY(depth * 0.9),
        a.clone().lerp(b, 0.5).setY(depth), a.clone().lerp(b, 0.8).setY(depth * 0.9),
        b.clone().setY(-1.0), b.clone().setY(0),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      m = mesh(new THREE.TubeGeometry(curve, 48, 0.42, 8, false), netMat[n?.net] || tin);
      length += curve.getLength();
    }
    const label = (end) => (Array.isArray(end) ? 'a bare hole' : pinLabel(end));
    m.userData.underside = `${n?.name || 'Wire'}: ${label(wire.a)} ↔ ${label(wire.b)}`;
    m.userData.net = n?.net;
    m.userData.bare = clear;
    m.userData.run = wire;
    g.add(m);
  }
  for (const h of used) {
    const [i, j] = h.split(',').map(Number);
    g.add(solderBlob(G.x(i), -0.05, G.z(j), true, tin));
  }
  const setXray = (on) => {
    mats.forEach((m) => { m.depthTest = !on; m.needsUpdate = true; });
    g.traverse((o) => { if (o.isMesh) o.renderOrder = on ? 10 : 0; });
  };
  return { group: g, length, setXray, wires, hand, issues };
}

// ---------------------------------------------------------------- the board
export function build({ layout: l, items = {}, nets = [], netColors = {} } = {}, lib) {
  const g = new THREE.Group();
  g.position.y = BOARD_LIFT;
  const T = BOARD_T;
  const { w, d } = boardSize(l);
  const G = grid(l);
  const info = describeItems(items, lib, l);
  const holes = pinHoles(l, info);
  const tex = boardTexture(l, w, d, G, new Set(Object.values(holes).map((h) => h.join(','))));
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  const bottom = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const side = std(0x24563a, { roughness: 0.6 });
  g.add(mesh(new THREE.BoxGeometry(w, T, d), [side, side, top, bottom, side, side], 0, T / 2, 0));
  // standoffs: under the board (default), or on the component side when the
  // board hangs upside down from a screwed bottom plate
  const so = { len: BOARD_LIFT, side: 'under', ...(l.standoff || {}) };
  if (so.len > 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const y = so.side === 'over' ? T + so.len / 2 : -so.len / 2;
    g.add(mesh(new THREE.CylinderGeometry(1.9, 1.9, so.len, 6), MAT.brass, sx * (w / 2 - 2), y, sz * (d / 2 - 2)));
  }

  const report = validate(l, info);
  const blocks = {}, modules = {}, anchors = {};

  // a few silkscreen labels, only where they fit on the board
  const lab = (txt, ci, cj, wHoles, size = 1.4, rot = 0) => {
    const half = wHoles / 2;
    const fits = rot ? cj - half >= -0.5 && cj + half <= l.rows - 0.5 && ci >= 0 && ci <= l.cols - 1
      : ci - half >= -0.5 && ci + half <= l.cols - 0.5 && cj >= 0 && cj <= l.rows - 1;
    if (!fits) return;
    const t = textPlane([txt], wHoles * PITCH, 2.6, { size, color: '#f4f1e6' });
    t.position.set(G.x(ci), T + 0.02, G.z(cj));
    if (rot) t.rotation.z = rot;
    g.add(t);
  };

  for (const [id, it] of Object.entries(info)) {
    const at = l.items?.[id]?.at;
    if (!at) continue;
    const [i, j] = at;
    const bg = new THREE.Group();
    g.add(bg);
    blocks[id] = bg;
    if (it.kind === 'module') {
      const m = moduleItem(id, it, at, l, G, T, lib);
      bg.add(m.group);
      modules[id] = m.built;
    } else if (it.kind === 'header') {
      bg.add(header(id, it, at, l, G, T, anchors));
      // label beside the row (above it for a row along x, left of it along z),
      // unless a right-angle header's plastic sits on that side
      const sk = it.silkscreen;
      if (sk) {
        const n = it.pins.length;
        const angle = ['angle', 'jst'].includes(l.items[id].conn), o = edgeOut(l, at, it.dir || 'x');
        if (it.dir === 'z') { if (!(angle && o.dx < 0)) lab(sk.text, i - 1, j + (n - 1) / 2, sk.width, sk.size ?? 1.3, Math.PI / 2); }
        else if (!(angle && o.dz < 0)) lab(sk.text, i + (n - 1) / 2, j - 0.95, sk.width, sk.size ?? 1.4);
      }
    } else if (it.kind === 'passives') {
      for (const p of it.parts) {
        const [a, b] = [p.from, p.to].map((h) => { const o = turned(h, ...it.size, it.rot); return [i + o[0], j + o[1]]; });
        if (p.type === 'resistor') bg.add(between(G, a, b, (half) => resistor(half, T, p.bands || (p.value && bandsOf(p.value)))));
        else if (p.type === 'ceramic-cap') bg.add(between(G, a, b, (half) => ceramicCap(half, T)));
      }
      if (it.silkscreen) lab(it.silkscreen.text, i + (it.w - 1) / 2, j + it.h + 0.3, Math.max(it.w, 3), it.silkscreen.size ?? 1.2);
    } else if (it.kind === 'pads') {
      const ci = i + 2.2 < l.cols - 1 ? i + 2 : i - 2; // labels beside the pads
      for (const [pin, [di, dj]] of Object.entries(it.pinOffsets)) {
        bg.add(solderBlob(G.x(i + di), T, G.z(j + dj)));
        anchors[`${id}.${pin}`] = anchor(G.x(i + di), T + 0.8, G.z(j + dj), 0, 1, 0);
        if (it.silkscreen?.[pin]) { if (it.w > it.h) lab(it.silkscreen[pin], i + di, j - 0.95, 2, 1.1); else lab(it.silkscreen[pin], ci, j + dj, 3.2, 1.2); }
      }
    }
  }

  // red overlay on items that stick out or overlap
  const badMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const id of report.bad) {
    const { w: bw, h: bh } = info[id];
    const [i, j] = l.items[id].at;
    const o = new THREE.Mesh(new THREE.PlaneGeometry(bw * PITCH, bh * PITCH), badMat);
    o.rotation.x = -Math.PI / 2;
    o.position.set(G.x(i + (bw - 1) / 2), T + 0.08, G.z(j + (bh - 1) / 2));
    o.renderOrder = 5;
    g.add(o);
  }

  const under = buildUnderside(l, G, holes, nets, netColors);
  report.warnings.push(...under.issues.map((x) => x.text));
  g.add(under.group);

  for (const [id, bg] of Object.entries(blocks)) bg.traverse((o) => { if (o.isMesh) o.userData.blockId = id; });

  const boardMats = [top, bottom, side];
  const setXray = (on) => {
    boardMats.forEach((m) => { m.transparent = on; m.opacity = on ? 0.22 : 1; m.depthWrite = !on; m.needsUpdate = true; });
    under.setXray(on);
  };
  const itemInfo = Object.fromEntries(Object.entries(info).map(([id, it]) => [id, { name: it.name, kind: it.kind, w: it.w, h: it.h }]));
  return {
    group: g, anchors, modules, blocks, xray: under.group, setXray, holes, under,
    // the centre of a hole, on the component side, in the board's own space
    holePoint: (i, j) => new THREE.Vector3(G.x(i), T, G.z(j)),
    report: { ...report, wireLen: under.length, w, d, items: itemInfo },
  };
}
