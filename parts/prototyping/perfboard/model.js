// A 2.54 mm perfboard with what is mounted on it, and the wiring underneath.
//
// build({ layout, items, nets, netColors }, lib)
//   layout   size and placement (a variant's "board"): { cols, rows, mm?: [w, d],
//            standoff?: {len, side}, items: { itemId: { at: [col, row], mount?, conn? } } }
//   items    what can be mounted, by id (see ITEM KINDS below); an item that has
//            no position in the layout is not mounted
//   nets     what is tied together under the board:
//            [{ net: 'gnd', name: 'Ground', pins: ['esp.GND', 'sensor.GND', ...] }]
//   netColors  colour of each net kind, for the insulated jumpers
//
// ITEM KINDS (positions inside an item are in holes, from its top-left hole):
//   module    a library part on its pin rows: { kind, part, name }
//             its footprint (pin rows, size, body position) comes from its part.json;
//             layout option mount: 'socket' (female headers, removable, default) or 'solder'
//   header    a row of pins for an off-board cable: { kind, name, pins: [...], dir: 'x'|'z',
//             silkscreen: { text, width, size } }
//             layout option conn: 'dupont' (straight, default), 'angle' (right-angle) or 'solder'
//   passives  through-hole resistors and capacitors: { kind, name, size: [w, h],
//             parts: [{ type: 'resistor'|'ceramic-cap', from: [i, j], to: [i, j], bands? }],
//             pins: { name: [i, j] }, silkscreen: { text, size } }
//   pads      solder pads for wires: { kind, name, pins: { name: [i, j] }, silkscreen: { name: text } }
// Items may also carry label / labelY (the tag shown in the scene); the board ignores them.
//
// Wire anchors are named '<itemId>.<pin>' (e.g. 'screen.BUSY', 'power.VIN').
import { THREE, MAT, PITCH, std, mesh, box, cyl, anchor, solderBlob, textPlane } from '../../common.js';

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

// ---------------------------------------------------------------- items
// Size in holes and every named pin → hole offset, for each item.
export function describeItems(items, lib) {
  const out = {};
  for (const [id, it] of Object.entries(items)) {
    let size, pins = {};
    if (it.kind === 'module') {
      const fp = lib.meta(it.part).footprint;
      if (!fp) throw new Error(`perfboard: part ${it.part} has no footprint in its part.json`);
      size = fp.size;
      for (const row of fp.rows) row.pins.forEach((p, k) => {
        pins[p] = row.dir === 'z' ? [row.at[0], row.at[1] + k] : [row.at[0] + k, row.at[1]];
      });
    } else if (it.kind === 'header') {
      const n = it.pins.length;
      size = it.dir === 'z' ? [1, n] : [n, 1];
      it.pins.forEach((p, k) => { pins[p] = it.dir === 'z' ? [0, k] : [k, 0]; });
    } else if (it.kind === 'passives' || it.kind === 'pads') {
      pins = { ...it.pins };
      const offs = Object.values(pins);
      size = it.size || [Math.max(...offs.map((o) => o[0])) + 1, Math.max(...offs.map((o) => o[1])) + 1];
    } else throw new Error(`perfboard: item ${id} has an unknown kind: ${it.kind}`);
    out[id] = { ...it, w: size[0], h: size[1], pinOffsets: pins };
  }
  return out;
}

// Every named pin on the board → its hole [i, j].
function pinHoles(l, info) {
  const H = {};
  for (const [id, it] of Object.entries(info)) {
    const at = l.items?.[id]?.at;
    if (!at) continue;
    for (const [p, [di, dj]] of Object.entries(it.pinOffsets)) H[`${id}.${p}`] = [at[0] + di, at[1] + dj];
  }
  return H;
}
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
    if (l.items[id].conn === 'angle' && edgeOut(l, at, it.dir).gap > 0) {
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
function boardTexture(l, w, d, G) {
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

function femaleHeader(n, cx, y0, cz, axis = 'x') {
  const g = new THREE.Group();
  const [w, d] = axis === 'x' ? [n * PITCH, PITCH] : [PITCH, n * PITCH];
  g.add(box(w, 8.5, d, MAT.plastic, cx, y0 + 4.25, cz));
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * PITCH;
    g.add(box(0.9, 0.05, 0.9, MAT.hole, axis === 'x' ? cx + o : cx, y0 + 8.52, axis === 'x' ? cz : cz + o));
  }
  return g;
}

// A module on its pin rows: female headers (socket) or soldered on its own pins.
function moduleItem(id, it, at, l, G, T, lib) {
  const g = new THREE.Group();
  const fp = lib.meta(it.part).footprint;
  const socket = (l.items[id]?.mount || 'socket') === 'socket';
  for (const row of fp.rows) {
    const n = row.pins.length;
    const along = (row.dir === 'z' ? row.at[1] : row.at[0]) + (n - 1) / 2;
    const cx = G.x(at[0] + (row.dir === 'z' ? row.at[0] : along));
    const cz = G.z(at[1] + (row.dir === 'z' ? along : row.at[1]));
    const [w, d] = row.dir === 'z' ? [PITCH, n * PITCH] : [n * PITCH, PITCH];
    g.add(socket ? femaleHeader(n, cx, T, cz, row.dir || 'x') : box(w, 2.5, d, MAT.plastic, cx, T + 1.25, cz));
  }
  const built = lib.build(it.part);
  const off = fp.body.offsetMm || [0, 0];
  built.group.position.set(G.x(at[0] + fp.body.at[0]) + off[0], T + (socket ? 8.5 : 2.5), G.z(at[1] + fp.body.at[1]) + off[1]);
  g.add(built.group);
  return { group: g, built };
}

// Header for an off-board cable: straight Dupont, right-angle, or wires soldered in.
function header(id, it, origin, l, G, T, anchors) {
  const g = new THREE.Group();
  const n = it.pins.length, axis = it.dir || 'x', type = l.items[id]?.conn || 'dupont';
  const holes = it.pins.map((_, k) => (axis === 'x' ? [origin[0] + k, origin[1]] : [origin[0], origin[1] + k]));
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
  } else {
    holes.forEach(([i, j], k) => {
      g.add(solderBlob(G.x(i), T, G.z(j)));
      anchors[name(k)] = { ...anchor(G.x(i), T + 0.8, G.z(j), 0, 1, 0), housing: false };
    });
  }
  return g;
}

const BANDS_1M = [0x6b3a1e, 0x111111, 0x1e8f3a, 0xc9a24a]; // brown, black, green, gold
function resistor(G, i1, i2, j, T, bands = BANDS_1M) {
  const g = new THREE.Group();
  const x1 = G.x(i1), x2 = G.x(i2), z = G.z(j);
  const cx = (x1 + x2) / 2, y = T + 1.6;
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

function ceramicCap(G, i1, i2, j, T) {
  const g = new THREE.Group();
  const x1 = G.x(i1), x2 = G.x(i2), z = G.z(j);
  const disc = cyl(2.3, 1.3, MAT.capDisc, (x1 + x2) / 2, T + 4.8, z, 24);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  for (const x of [x1, x2]) g.add(cyl(0.25, 3, MAT.tin, x, T + 1.5, z, 8));
  return g;
}

// Under-board wiring, computed from the nets: each net is chained from
// pin to nearest pin. Short straight runs that cross no other pin use bare
// tinned wire, the rest insulated jumpers in the net colour.
function buildUnderside(l, G, H, nets, netColors) {
  const g = new THREE.Group();
  const owner = new Map();
  const live = nets.map((n) => ({ ...n, pins: n.pins.filter((p) => H[p]) }));
  live.forEach((n, idx) => n.pins.forEach((p) => owner.set(H[p].join(','), n.net + idx)));
  const tin = std(0xc9cdd1, { metalness: 0.9, roughness: 0.3 });
  const mats = [tin];
  const netMat = {};
  for (const [k, c] of Object.entries(netColors)) { netMat[k] = std(c, { roughness: 0.45 }); mats.push(netMat[k]); }
  let length = 0, idx = 0;
  const used = new Set();

  live.forEach((n, ni) => {
    if (!n.pins.length) return;
    const left = [...n.pins];
    const chain = [left.shift()];
    while (left.length) {
      const last = H[chain[chain.length - 1]];
      let best = 0, bd = Infinity;
      left.forEach((p, k) => {
        const d = Math.abs(H[p][0] - last[0]) + Math.abs(H[p][1] - last[1]);
        if (d < bd) { bd = d; best = k; }
      });
      chain.push(left.splice(best, 1)[0]);
    }
    for (let k = 1; k < chain.length; k++) {
      const pa = chain[k - 1], pb = chain[k];
      const ha = H[pa], hb = H[pb];
      if (ha[0] === hb[0] && ha[1] === hb[1]) continue;
      used.add(ha.join(',')).add(hb.join(','));
      const a = new THREE.Vector3(G.x(ha[0]), 0, G.z(ha[1]));
      const b = new THREE.Vector3(G.x(hb[0]), 0, G.z(hb[1]));
      const straight = ha[0] === hb[0] || ha[1] === hb[1];
      const span = Math.abs(ha[0] - hb[0]) + Math.abs(ha[1] - hb[1]);
      let clear = straight && span <= 4;
      if (clear) {
        const si = Math.sign(hb[0] - ha[0]), sj = Math.sign(hb[1] - ha[1]);
        for (let s = 1; s < span; s++) {
          const o = owner.get(`${ha[0] + si * s},${ha[1] + sj * s}`);
          if (o && o !== n.net + ni) clear = false;
        }
      }
      let m;
      if (clear) {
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
        m = mesh(new THREE.TubeGeometry(curve, 48, 0.42, 8, false), netMat[n.net] || tin);
        length += curve.getLength();
      }
      m.userData.underside = `${n.name}: ${pinLabel(pa)} ↔ ${pinLabel(pb)}`;
      m.userData.net = n.net;
      m.userData.bare = clear;
      g.add(m);
    }
  });
  for (const h of used) {
    const [i, j] = h.split(',').map(Number);
    g.add(solderBlob(G.x(i), -0.05, G.z(j), true, tin));
  }
  const setXray = (on) => {
    mats.forEach((m) => { m.depthTest = !on; m.needsUpdate = true; });
    g.traverse((o) => { if (o.isMesh) o.renderOrder = on ? 10 : 0; });
  };
  return { group: g, length, setXray };
}

// ---------------------------------------------------------------- the board
export function build({ layout: l, items = {}, nets = [], netColors = {} } = {}, lib) {
  const g = new THREE.Group();
  g.position.y = BOARD_LIFT;
  const T = BOARD_T;
  const { w, d } = boardSize(l);
  const G = grid(l);
  const info = describeItems(items, lib);
  const tex = boardTexture(l, w, d, G);
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  const bottom = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const side = std(0x24563a, { roughness: 0.6 });
  g.add(mesh(new THREE.BoxGeometry(w, T, d), [side, side, top, bottom, side, side], 0, T / 2, 0));
  // standoffs: under the board (default), or on the component side when the
  // board hangs upside down from a screwed bottom plate
  const so = { len: BOARD_LIFT, side: 'under', ...(l.standoff || {}) };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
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
        const angle = l.items[id].conn === 'angle', o = edgeOut(l, at, it.dir || 'x');
        if (it.dir === 'z') { if (!(angle && o.dx < 0)) lab(sk.text, i - 1, j + (n - 1) / 2, sk.width, sk.size ?? 1.3, Math.PI / 2); }
        else if (!(angle && o.dz < 0)) lab(sk.text, i + (n - 1) / 2, j - 0.95, sk.width, sk.size ?? 1.4);
      }
    } else if (it.kind === 'passives') {
      for (const p of it.parts) {
        if (p.type === 'resistor') bg.add(resistor(G, i + p.from[0], i + p.to[0], j + p.from[1], T, p.bands));
        else if (p.type === 'ceramic-cap') bg.add(ceramicCap(G, i + p.from[0], i + p.to[0], j + p.from[1], T));
      }
      if (it.silkscreen) lab(it.silkscreen.text, i + (it.w - 1) / 2, j + it.h + 0.3, it.w, it.silkscreen.size ?? 1.2);
    } else if (it.kind === 'pads') {
      const ci = i + 2.2 < l.cols - 1 ? i + 2 : i - 2; // labels beside the pads
      for (const [pin, [di, dj]] of Object.entries(it.pins)) {
        bg.add(solderBlob(G.x(i + di), T, G.z(j + dj)));
        anchors[`${id}.${pin}`] = anchor(G.x(i + di), T + 0.8, G.z(j + dj), 0, 1, 0);
        if (it.silkscreen?.[pin]) lab(it.silkscreen[pin], ci, j + dj, 3.2, 1.2);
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

  const under = buildUnderside(l, G, pinHoles(l, info), nets, netColors);
  g.add(under.group);

  for (const [id, bg] of Object.entries(blocks)) bg.traverse((o) => { if (o.isMesh) o.userData.blockId = id; });

  const boardMats = [top, bottom, side];
  const setXray = (on) => {
    boardMats.forEach((m) => { m.transparent = on; m.opacity = on ? 0.22 : 1; m.depthWrite = !on; m.needsUpdate = true; });
    under.setXray(on);
  };
  const itemInfo = Object.fromEntries(Object.entries(info).map(([id, it]) => [id, { name: it.name, kind: it.kind, w: it.w, h: it.h }]));
  return {
    group: g, anchors, modules, blocks, xray: under.group, setXray,
    report: { ...report, wireLen: under.length, w, d, items: itemInfo },
  };
}
