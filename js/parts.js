// 3D models of every part, built from simple primitives at real size.
// Unit: 1 scene unit = 1 mm. Y is up. Each builder returns
// { group, anchors, ... } where anchors are wire attachment points
// ({ p: local position, d: direction the wire leaves in }).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const PITCH = 2.54;

const std = (color, o = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });

export const MAT = {
  pcbBlack: std(0x17191c, { roughness: 0.45 }),
  pcbBlue: std(0x1f55a8, { roughness: 0.4 }),
  pcbPurple: std(0x5b2c8f, { roughness: 0.4 }),
  gold: std(0xd9b04e, { metalness: 1, roughness: 0.3 }),
  silver: std(0xd2d5d8, { metalness: 1, roughness: 0.22 }),
  tin: std(0xc3c7cb, { metalness: 0.9, roughness: 0.35 }),
  brass: std(0xc9a24a, { metalness: 1, roughness: 0.35 }),
  plastic: std(0x18181a, { roughness: 0.6 }),
  holder: std(0x121214, { roughness: 0.7 }),
  chip: std(0x232427, { roughness: 0.35 }),
  hole: std(0x070708, { roughness: 1 }),
  white: std(0xf3f3ef, { roughness: 0.3 }),
  grey: std(0x8a8d91, { roughness: 0.5 }),
  ceramic: std(0xe8e6df, { roughness: 0.5 }),
  beige: std(0xeee3c9, { roughness: 0.6 }),
  kapton: std(0xc9861c, { roughness: 0.35, metalness: 0.2 }),
  glass: std(0xf5f5f1, { roughness: 0.12 }),
  redCap: std(0xc8261c, { roughness: 0.35 }),
  resistor: std(0xd8c49c, { roughness: 0.5 }),
  capDisc: std(0xd9a03a, { roughness: 0.45 }),
};

// ---------- small helpers ----------
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const rbox = (w, h, d, r, mat, x, y, z) =>
  mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat, x, y, z);
const cyl = (r, h, mat, x, y, z, seg = 24) =>
  mesh(new THREE.CylinderGeometry(r, r, h, seg), mat, x, y, z);
const A = (x, y, z, dx, dy, dz) => ({
  p: new THREE.Vector3(x, y, z),
  d: new THREE.Vector3(dx, dy, dz).normalize(),
});
const led = (color) =>
  new THREE.MeshStandardMaterial({ color: 0x333333, emissive: color, emissiveIntensity: 0, roughness: 0.3 });

// Flat text decal (silkscreen, labels). w/h in mm, size = font height in mm.
export function textPlane(lines, w, h, { size = 1.6, color = '#ffffff', weight = 'bold' } = {}) {
  const s = 24;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * s);
  c.height = Math.ceil(h * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size * s}px system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = size * s * 1.25;
  const y0 = c.height / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, y0 + i * lh));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

// =====================================================================
// Perfboard (the home-made motherboard), built from a layout: the board
// size in holes, the hole each block sits on, and how things are mounted.
// =====================================================================
export const BOARD_T = 1.6;
export const BOARD_LIFT = 6;

// Footprint of each block, in holes (w along X, h along Z).
export const BLOCKS = {
  esp: { w: 8, h: 7, name: 'L’ESP32-C3' },
  screen: { w: 8, h: 1, name: 'Le connecteur de l’écran' },
  sensor: { w: 1, h: 4, name: 'Le connecteur du capteur' },
  divider: { w: 8, h: 3, name: 'Le pont diviseur' },
  power: { w: 1, h: 3, name: 'Les pastilles d’alimentation' },
  button: { w: 1, h: 3, name: 'Les pastilles du bouton' },
};

export const PROTO_LAYOUT = {
  cols: 27, rows: 19, espMount: 'socket', screenConn: 'dupont', sensorConn: 'dupont',
  blocks: { esp: [2, 4], screen: [10, 1], sensor: [25, 6], divider: [11, 13], power: [0, 16], button: [24, 16] },
};
export const COMPACT_LAYOUT = {
  cols: 18, rows: 11, espMount: 'solder', screenConn: 'angle', sensorConn: 'solder',
  blocks: { esp: [0, 2], screen: [9, 0], sensor: [17, 3], divider: [9, 4], power: [9, 8], button: [12, 8] },
};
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

// ESP32-C3 Super Mini pin rows, USB toward -X.
export const ESP_BACK = ['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21'];
export const ESP_FRONT = ['5V', 'GND', '3V3', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0'];
const SCREEN_PINS = ['BUSY', 'RES', 'D/C', 'CS', 'SCL', 'SDA', 'GND', 'VCC'];
const SENSOR_PINS = ['SCL', 'GND', 'SDA', 'VDD'];

// Every named pin on the board → its hole [i, j].
function pinHoles(l) {
  const b = l.blocks, H = {};
  ESP_BACK.forEach((n, k) => (H['esp.' + n] = [b.esp[0] + k, b.esp[1]]));
  ESP_FRONT.forEach((n, k) => (H['esp.' + n] = [b.esp[0] + k, b.esp[1] + 6]));
  SCREEN_PINS.forEach((n, k) => (H['screen.' + n] = [b.screen[0] + k, b.screen[1]]));
  SENSOR_PINS.forEach((n, k) => (H['sensor.' + n] = [b.sensor[0], b.sensor[1] + k]));
  const [di, dj] = b.divider;
  Object.assign(H, {
    'div.top': [di, dj], 'div.mid': [di + 4, dj], 'div.r2': [di, dj + 2],
    'div.r2b': [di + 4, dj + 2], 'div.c1': [di + 6, dj + 2], 'div.c2': [di + 7, dj + 2],
  });
  H['power.VIN'] = [...b.power];
  H['power.GND'] = [b.power[0], b.power[1] + 2];
  H['button.BTN'] = [...b.button];
  H['button.GND'] = [b.button[0], b.button[1] + 2];
  return H;
}
function pinLabel(key) {
  const [blk, pin] = key.split('.');
  return {
    esp: `${pin} de l’ESP`, screen: `${pin} écran`, sensor: `${pin} capteur`,
    div: { top: 'haut du pont', mid: 'milieu du pont', r2: 'bas de R2', r2b: 'R2', c1: 'condensateur', c2: 'condensateur' }[pin],
    power: pin === 'VIN' ? 'BAT+' : 'GND alim', button: pin === 'BTN' ? 'bouton' : 'GND bouton',
  }[blk];
}

// What must be tied together under the board.
const NETS = [
  { net: 'gnd', name: 'Masse', pins: ['power.GND', 'esp.GND', 'screen.GND', 'sensor.GND', 'div.r2', 'div.c2', 'button.GND'] },
  { net: 'v33', name: '3,3 V', pins: ['esp.3V3', 'screen.VCC', 'sensor.VDD'] },
  { net: 'vin', name: 'Batterie', pins: ['power.VIN', 'esp.5V', 'div.top'] },
  { net: 'adc', name: 'Mesure batterie', pins: ['div.mid', 'div.r2b', 'div.c1', 'esp.GPIO0'] },
  { net: 'spi', name: 'BUSY', pins: ['screen.BUSY', 'esp.GPIO10'] },
  { net: 'spi', name: 'RES', pins: ['screen.RES', 'esp.GPIO3'] },
  { net: 'spi', name: 'D/C', pins: ['screen.D/C', 'esp.GPIO1'] },
  { net: 'spi', name: 'CS', pins: ['screen.CS', 'esp.GPIO7'] },
  { net: 'spi', name: 'Horloge SPI', pins: ['screen.SCL', 'esp.GPIO4'] },
  { net: 'spi', name: 'Données SPI', pins: ['screen.SDA', 'esp.GPIO6'] },
  { net: 'i2c', name: 'SCL I²C', pins: ['sensor.SCL', 'esp.GPIO21'] },
  { net: 'i2c', name: 'SDA I²C', pins: ['sensor.SDA', 'esp.GPIO20'] },
  { net: 'btn', name: 'Réveil', pins: ['button.BTN', 'esp.GPIO5'] },
];
export const NET_COLOR = {
  gnd: 0x2b2d31, v33: 0xe67e22, vin: 0xd62c1a, spi: 0x1fb5c4, i2c: 0x2ecc71, adc: 0xa66bd3, btn: 0x3d8bfd,
};

// Out-of-board and overlapping blocks.
export function validate(l) {
  const warnings = [], bad = new Set(), occ = new Map(), pairs = new Set();
  for (const [id, [i, j]] of Object.entries(l.blocks)) {
    const { w, h, name } = BLOCKS[id];
    if (i < 0 || j < 0 || i + w > l.cols || j + h > l.rows) {
      bad.add(id);
      warnings.push(`${name} ${name.startsWith('Les ') ? 'dépassent' : 'dépasse'} de la carte.`);
    }
    for (let a = i; a < i + w; a++) for (let b = j; b < j + h; b++) {
      const k = `${a},${b}`, other = occ.get(k);
      if (other && other !== id) { bad.add(id); bad.add(other); pairs.add([other, id].sort().join('|')); }
      else occ.set(k, id);
    }
  }
  for (const p of pairs) {
    const [a, b] = p.split('|');
    warnings.push(`${BLOCKS[a].name} ${BLOCKS[a].name.startsWith('Les ') ? 'chevauchent' : 'chevauche'} ${BLOCKS[b].name.toLowerCase()}.`);
  }
  for (const [id, n, axis, type] of [['screen', 8, 'x', l.screenConn], ['sensor', 4, 'z', l.sensorConn]]) {
    if (type === 'angle' && edgeOut(l, l.blocks[id], axis).gap > 0) {
      warnings.push(`${BLOCKS[id].name} est coudé mais pas au bord : ses fiches passent au-dessus de la carte.`);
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

function femaleHeader(n, cx, y0, cz) {
  const g = new THREE.Group();
  g.add(box(n * PITCH, 8.5, PITCH, MAT.plastic, cx, y0 + 4.25, cz));
  for (let k = 0; k < n; k++) g.add(box(0.9, 0.05, 0.9, MAT.hole, cx + (k - (n - 1) / 2) * PITCH, y0 + 8.52, cz));
  return g;
}

// Header for an off-board cable: straight Dupont, right-angle, or wires soldered in.
function connector(l, G, n, axis, origin, type, prefix, anchors, T) {
  const g = new THREE.Group();
  const holes = [...Array(n)].map((_, k) => (axis === 'x' ? [origin[0] + k, origin[1]] : [origin[0], origin[1] + k]));
  const cx = G.x(axis === 'x' ? origin[0] + (n - 1) / 2 : origin[0]);
  const cz = G.z(axis === 'x' ? origin[1] : origin[1] + (n - 1) / 2);
  const along = axis === 'x' ? [n * PITCH, PITCH] : [PITCH, n * PITCH];
  if (type === 'dupont') {
    g.add(box(along[0], 2.5, along[1], MAT.plastic, cx, T + 1.25, cz));
    holes.forEach(([i, j], k) => {
      const top = T + 2.5 + 6, bottom = -2.5;
      g.add(box(0.64, top - bottom, 0.64, MAT.gold, G.x(i), (top + bottom) / 2, G.z(j)));
      anchors[prefix + k] = { ...A(G.x(i), T + 2.5, G.z(j), 0, 1, 0), housing: true };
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
      anchors[prefix + k] = { ...A(x + o.dx * 2.9, py, z + o.dz * 2.9, o.dx, 0, o.dz), housing: true };
    });
  } else {
    holes.forEach(([i, j], k) => {
      g.add(solderBlob(G.x(i), T, G.z(j)));
      anchors[prefix + k] = { ...A(G.x(i), T + 0.8, G.z(j), 0, 1, 0), housing: false };
    });
  }
  return g;
}

function resistor(G, i1, i2, j, T) {
  const g = new THREE.Group();
  const x1 = G.x(i1), x2 = G.x(i2), z = G.z(j);
  const cx = (x1 + x2) / 2, y = T + 1.6;
  const body = cyl(1.1, 6.2, MAT.resistor, cx, y, z, 20);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  // 1 MΩ: brown, black, green, gold
  [[0x6b3a1e, -2], [0x111111, -0.9], [0x1e8f3a, 0.2], [0xc9a24a, 2.1]].forEach(([c, dx]) => {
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

function solderBlob(x, y, z, down = false, mat = MAT.tin) {
  const geo = new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const m = mesh(geo, mat, x, y, z);
  if (down) m.rotation.x = Math.PI;
  return m;
}

// Under-board wiring, computed from the nets: each net is chained from
// pin to nearest pin. Short straight runs that cross no other pin use bare
// tinned wire, the rest insulated jumpers in the net colour.
function buildUnderside(l, G) {
  const g = new THREE.Group();
  const H = pinHoles(l);
  const owner = new Map();
  NETS.forEach((n, idx) => n.pins.forEach((p) => owner.set(H[p].join(','), n.net + idx)));
  const tin = std(0xc9cdd1, { metalness: 0.9, roughness: 0.3 });
  const mats = [tin];
  const netMat = {};
  for (const [k, c] of Object.entries(NET_COLOR)) { netMat[k] = std(c, { roughness: 0.45 }); mats.push(netMat[k]); }
  let length = 0, idx = 0;
  const used = new Set();

  NETS.forEach((n, ni) => {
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
        m = mesh(new THREE.TubeGeometry(curve, 48, 0.42, 8, false), netMat[n.net]);
        length += curve.getLength();
      }
      m.userData.underside = `${n.name} : ${pinLabel(pa)} ↔ ${pinLabel(pb)}`;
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

export function buildBoard(l) {
  const g = new THREE.Group();
  g.position.y = BOARD_LIFT;
  const T = BOARD_T;
  const { w, d } = boardSize(l);
  const G = grid(l);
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

  const report = validate(l);
  const blocks = {};
  const mk = (id) => { const bg = new THREE.Group(); g.add(bg); blocks[id] = bg; return bg; };
  const anchors = {};
  const b = l.blocks;

  // ESP32-C3: on female headers (removable) or soldered on its pins (lower)
  const eb = mk('esp');
  const espH = l.espMount === 'socket' ? 8.5 : 2.5;
  for (const j of [b.esp[1], b.esp[1] + 6]) {
    eb.add(l.espMount === 'socket'
      ? femaleHeader(8, G.x(b.esp[0] + 3.5), T, G.z(j))
      : box(8 * PITCH, 2.5, PITCH, MAT.plastic, G.x(b.esp[0] + 3.5), T + 1.25, G.z(j)));
  }
  const esp = buildEsp();
  esp.group.position.set(G.x(b.esp[0] + 3.5) - 1.2, T + espH, G.z(b.esp[1] + 3));
  eb.add(esp.group);

  mk('screen').add(connector(l, G, 8, 'x', b.screen, l.screenConn, 'scr', anchors, T));
  mk('sensor').add(connector(l, G, 4, 'z', b.sensor, l.sensorConn, 'sen', anchors, T));

  const divider = mk('divider');
  const [di, dj] = b.divider;
  divider.add(resistor(G, di, di + 4, dj, T), resistor(G, di, di + 4, dj + 2, T), ceramicCap(G, di + 6, di + 7, dj + 2, T));

  for (const [id, names] of [['power', ['vin', 'gnd']], ['button', ['btn', 'btngnd']]]) {
    const pb = mk(id);
    const [i, j] = b[id];
    names.forEach((n, k) => {
      pb.add(solderBlob(G.x(i), T, G.z(j + 2 * k)));
      anchors[n] = A(G.x(i), T + 0.8, G.z(j + 2 * k), 0, 1, 0);
    });
  }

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
  for (const [id, a, c] of [['power', 'BAT+', 'GND'], ['button', 'BTN', 'GND']]) {
    const [i, j] = b[id];
    const ci = i + 2.2 < l.cols - 1 ? i + 2 : i - 2;
    lab(a, ci, j, 3.2, 1.2);
    lab(c, ci, j + 2, 3.2, 1.2);
  }
  if (b.screen[1] >= 1 && l.screenConn !== 'angle') lab('ÉCRAN', b.screen[0] + 3.5, b.screen[1] - 0.95, 5);
  if (b.sensor[0] >= 1) lab('CAPTEUR', b.sensor[0] - 1, b.sensor[1] + 1.5, 6, 1.3, Math.PI / 2);
  lab('2×1 MΩ + 100 nF', b.divider[0] + 3.5, b.divider[1] + 3.3, 8, 1.2);

  // red overlay on blocks that stick out or overlap
  const badMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const id of report.bad) {
    const { w: bw, h: bh } = BLOCKS[id];
    const [i, j] = b[id];
    const o = new THREE.Mesh(new THREE.PlaneGeometry(bw * PITCH, bh * PITCH), badMat);
    o.rotation.x = -Math.PI / 2;
    o.position.set(G.x(i + (bw - 1) / 2), T + 0.08, G.z(j + (bh - 1) / 2));
    o.renderOrder = 5;
    g.add(o);
  }

  const under = buildUnderside(l, G);
  g.add(under.group);

  for (const [id, bg] of Object.entries(blocks)) bg.traverse((o) => { if (o.isMesh) o.userData.blockId = id; });

  const boardMats = [top, bottom, side];
  const setXray = (on) => {
    boardMats.forEach((m) => { m.transparent = on; m.opacity = on ? 0.22 : 1; m.depthWrite = !on; m.needsUpdate = true; });
    under.setXray(on);
  };
  return {
    group: g, anchors, esp, divider, blocks, xray: under.group, setXray,
    report: { ...report, wireLen: under.length, w, d },
  };
}

// =====================================================================
// ESP32-C3 Super Mini (USB-C toward -X)
// =====================================================================
export function buildEsp() {
  const g = new THREE.Group();
  g.add(rbox(22.5, 1, 18, 0.6, MAT.pcbBlack, 0, 0.5, 0));
  g.add(rbox(7.3, 3.2, 8.9, 1.2, MAT.silver, -11.25 + 3.2, 1 + 1.6, 0));
  g.add(box(0.2, 1.3, 6.6, MAT.hole, -11.25 - 0.45, 2.6, 0));
  g.add(box(5, 0.85, 5, MAT.chip, 2, 1.42, 0));
  g.add(box(3.2, 0.8, 2.5, MAT.silver, -2.5, 1.4, 5));
  g.add(box(1.6, 1.0, 6, MAT.ceramic, 9.6, 1.5, 0)); // chip antenna
  for (const z of [-6.3, 6.3]) {
    g.add(box(3.4, 0.7, 2.4, MAT.silver, -4.5, 1.35, z));
    g.add(box(1.5, 0.6, 1.1, MAT.white, -4.5, 1.95, z));
  }
  const ledBlue = box(1.2, 0.5, 0.7, led(0x3a7bff), 6, 1.25, 6.4);
  const ledRed = box(1.2, 0.5, 0.7, led(0xff2a1a), 6, 1.25, -6.4);
  g.add(ledBlue, ledRed);
  const t = textPlane(['C3 SuperMini'], 9, 2.4, { size: 1.15, color: '#d9d9d9' });
  t.position.set(5, 1.02, 3.5);
  g.add(t);
  return { group: g, anchors: {}, ledBlue, ledRed };
}

// =====================================================================
// WeAct 2.9" e-paper module, on 6 mm standoffs, face up
// =====================================================================
export function buildScreen(epTexture) {
  const g = new THREE.Group();
  const H0 = 6;
  const W = 92, D = 40; // measured on the real WeAct module
  g.add(rbox(W, 1.2, D, 0.8, MAT.pcbBlack, 0, H0 + 0.6, 0));
  const standoffs = []; // only for the bench: in a case, the module is screwed by its corner holes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (W / 2 - 3.2), z = sz * (D / 2 - 3.2);
    const so = mesh(new THREE.CylinderGeometry(1.9, 1.9, H0, 6), MAT.brass, x, H0 / 2, z);
    standoffs.push(so);
    g.add(so);
    g.add(cyl(2.1, 1.0, MAT.silver, x, H0 + 1.7, z, 16));
  }
  g.add(rbox(77, 1.0, 36.6, 0.5, MAT.glass, 0.5, H0 + 1.2 + 0.5, 0)); // panel stops before the 2 × 4 pads
  const active = new THREE.Mesh(
    new THREE.PlaneGeometry(66.9, 29.1),
    new THREE.MeshStandardMaterial({
      map: epTexture, roughness: 0.9, emissive: 0xffffff, emissiveMap: epTexture, emissiveIntensity: 0.28,
    })
  );
  active.rotation.x = -Math.PI / 2;
  active.position.set(-3.5, H0 + 2.21, 0);
  active.receiveShadow = true;
  g.add(active);
  g.add(box(3.5, 0.25, 15, MAT.kapton, 39.6, H0 + 1.35, 0)); // flex tail of the panel
  const t = textPlane(['WeAct', '2.9″ EPD'], 6.5, 4.6, { size: 1.1, color: '#cfcfcf' }); // stays on the PCB
  t.rotation.z = Math.PI / 2;
  t.position.set(43.6, H0 + 1.22, 0);
  g.add(t);
    // back side, at the end opposite the panel flex (as on the real module):
  // 8-pin side-entry connector (2 mm pitch) whose wires leave flat along the
  // back toward the middle, and the 2 × 4 through-hole pads (2.54 mm) at the very end
  const x0 = -W / 2, white = std(0xf2efe6, { roughness: 0.6 });
  g.add(box(5, 4.5, 18, white, x0 + 21.5, H0 - 2.25, 0)); // connector body
  g.add(box(6, 3.6, 16.4, white, x0 + 27, H0 - 2.1, 0)); // plug, wires out toward +x
  const anchors = {};
  for (let k = 0; k < 8; k++) anchors['c' + k] = { ...A(x0 + 30, H0 - 2.1, (k - 3.5) * 2, 1, 0, 0), housing: false };
  for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) {
    g.add(cyl(0.85, 1.3, MAT.tin, x0 + 3.3 + c * 2.54, H0 + 0.6, (r - 1.5) * 2.54, 12));
  }
  return { group: g, anchors, standoffs };
}

// =====================================================================
// AHT20 + BMP280 purple module, header pins pointing up (+y) and the sensor
// chips on the other face (-y), as soldered on the real one: against a wall,
// the chips face the vents and the pins point inward
// =====================================================================
export function buildSensor() {
  // Relevé sur le vrai module (photos) : PCB 14 × 14, connecteur 4 broches le long
  // d'un bord, 2 trous Ø 2 à mi-hauteur (entraxe ≈ 10,5), les deux puces près du bord opposé.
  const g = new THREE.Group();
  const C = 1; // chip height, under the PCB
  const pcb = C, top = C + 1.2, hb = top + 2.5; // PCB, header plastic on the pin side
  const HZ = 5.6; // header row, near the +z edge
  g.add(rbox(14, 1.2, 14, 0.6, MAT.pcbPurple, 0, pcb + 0.6, 0));
  g.add(box(4 * PITCH, 2.5, PITCH, MAT.plastic, 0, top + 1.25, HZ));
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * PITCH;
    g.add(box(0.64, hb + 6 - pcb + 0.4, 0.64, MAT.gold, x, (hb + 6 + pcb - 0.4) / 2, HZ));
  }
  g.add(box(3, C, 3, MAT.chip, -1.8, C / 2, -3.6)); // AHT20
  const bmp = box(2, 0.95, 2.5, MAT.silver, 1.8, 0.95 / 2, -3.6); // BMP280 metal lid
  g.add(bmp);
  for (const x of [-5.25, 5.25]) g.add(cyl(1, 1.3, MAT.hole, x, pcb + 0.62, 0, 16));
  const t = textPlane(['SCL GND SDA VDD'], 10.5, 2, { size: 1.0, color: '#f2eafc' });
  t.position.set(0, top + 0.02, 3.4);
  g.add(t);
  const t2 = textPlane(['AHT20+BMP280'], 9, 2, { size: 0.95, color: '#f2eafc' });
  t2.position.set(0, top + 0.02, -3);
  g.add(t2);
  const anchors = {};
  for (let k = 0; k < 4; k++) anchors['p' + k] = A((k - 1.5) * PITCH, hb, HZ, 0, 1, 0);
  return { group: g, anchors };
}

// =====================================================================
// TP4056 USB-C charger with DW01 protection (USB toward -X)
// =====================================================================
export function buildCharger() {
  const g = new THREE.Group();
  g.add(rbox(28, 1.2, 17, 0.5, MAT.pcbBlue, 0, 0.6, 0));
  g.add(rbox(7.3, 3.2, 8.9, 1.2, MAT.silver, -14 + 3.0, 1.2 + 1.6, 0));
  g.add(box(0.2, 1.3, 6.6, MAT.hole, -14 - 0.65, 2.8, 0));
  g.add(box(5, 1.5, 4, MAT.chip, 1, 1.95, 0)); // TP4056 (SOP-8)
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
    g.add(box(0.4, 0.3, 1.0, MAT.tin, 1 - 1.9 + k * 1.27, 1.35, s * 2.4));
  }
  g.add(box(2.9, 1, 1.6, MAT.chip, 7.6, 1.7, -4.5)); // DW01
  g.add(box(3, 1, 3, MAT.chip, 7.6, 1.7, 3.8)); // 8205A dual MOSFET
  for (const [x, z] of [[-4, -6], [-1.5, -6], [5, 6.5], [4, -1]]) g.add(box(1.6, 0.5, 0.8, MAT.chip, x, 1.45, z));
  const ledRed = box(1.6, 0.6, 0.8, led(0xff2a1a), -6.2, 1.5, 5.6);
  const ledBlue = box(1.6, 0.6, 0.8, led(0x3a7bff), -6.2, 1.5, -5.6);
  g.add(ledRed, ledBlue);
  const pads = [['outplus', 6.6, 'OUT+'], ['bplus', 2.3, 'B+'], ['bminus', -2.3, 'B-'], ['outminus', -6.6, 'OUT-']];
  const anchors = {};
  for (const [name, z, txt] of pads) {
    g.add(box(2.4, 0.1, 2.4, MAT.tin, 12.6, 1.25, z));
    g.add(solderBlob(12.6, 1.25, z));
    const t = textPlane([txt], 5, 2, { size: 1.1, color: '#f4f4f4' });
    t.position.set(9.6, 1.22, z);
    g.add(t);
    anchors[name] = A(12.6, 1.9, z, 1, 0.9, 0);
  }
  const t = textPlane(['TP4056'], 7, 2, { size: 1.2, color: '#e9f0ff' });
  t.position.set(1, 1.22, -5.5);
  g.add(t);
  anchors.usb = A(-14.7, 2.8, 0, -1, 0, 0);
  return { group: g, anchors, ledRed, ledBlue };
}

// =====================================================================
// 18650 cell in a standard black holder (along X)
// =====================================================================
class Helix extends THREE.Curve {
  constructor(r, len, turns) { super(); this.r = r; this.len = len; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(t * this.len - this.len / 2, Math.cos(a) * this.r, Math.sin(a) * this.r);
  }
}

function cellTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 512, 0);
  grd.addColorStop(0, '#16857d'); grd.addColorStop(0.5, '#22a99f'); grd.addColorStop(1, '#16857d');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = '#0f5f59';
  ctx.fillRect(0, 0, 512, 60);
  ctx.save();
  ctx.translate(256, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 120px system-ui, Arial';
  ctx.fillText('LiitoKala', 0, -10);
  ctx.font = 'bold 56px system-ui, Arial';
  ctx.fillText('34B · 3400 mAh · 3,7 V', 0, 80);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildBattery() {
  const g = new THREE.Group();
  const L = 77, W = 21;
  g.add(box(L, 1.5, W, MAT.holder, 0, 0.75, 0));
  for (const s of [-1, 1]) g.add(box(L, 9, 1.5, MAT.holder, 0, 4.5, s * (W / 2 - 0.75)));
  for (const s of [-1, 1]) g.add(box(2.5, 16, W, MAT.holder, s * (L / 2 - 1.25), 8, 0));
  const cy = 10.5;
  const spring = mesh(new THREE.TubeGeometry(new Helix(4, 6, 5), 120, 0.45, 8, false), MAT.silver, -L / 2 + 2.5 + 3, cy, 0);
  g.add(spring);
  g.add(box(0.6, 9, 9, MAT.silver, L / 2 - 2.5 - 0.3, cy, 0));
  const cell = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(9, 9, 65, 48, 1, true),
    new THREE.MeshStandardMaterial({ map: cellTexture(), roughness: 0.35 }));
  cell.add(body);
  cell.add(cyl(9, 0.4, MAT.silver, 0, -32.6, 0, 48));
  cell.add(cyl(8.6, 0.4, MAT.white, 0, 32.5, 0, 48));
  cell.add(cyl(3.6, 1.4, MAT.silver, 0, 33.2, 0, 32));
  cell.rotation.z = -Math.PI / 2; // +Y of the cylinder → +X
  cell.position.set(2.5, cy, 0);
  g.add(cell);
  for (const [s, txt] of [[1, '+'], [-1, '−']]) {
    const t = textPlane([txt], 4, 4, { size: 3.5, color: '#bdbdbd' });
    t.position.set(s * (L / 2 - 1.25), 16.02, 0);
    g.add(t);
  }
  const anchors = {
    plus: A(L / 2, 3, 4, 1, 0, 0),
    minus: A(-L / 2, 3, 4, -1, 0, 0),
  };
  return { group: g, anchors };
}

// =====================================================================
// KCD11 rocker switch, standing on its two solder tabs
// =====================================================================
export function buildSwitch() {
  const g = new THREE.Group();
  for (const x of [-3.5, 3.5]) g.add(box(0.5, 6, 4.8, MAT.silver, x, 3, 0));
  g.add(box(12.6, 9, 8, MAT.plastic, 0, 10.5, 0));
  g.add(rbox(15, 2, 10, 0.6, MAT.plastic, 0, 16, 0));
  const rocker = new THREE.Group();
  rocker.position.y = 17;
  rocker.add(rbox(11, 3, 6.8, 0.8, std(0x0e0e0f, { roughness: 0.3 }), 0, 1.3, 0));
  const on = box(0.8, 0.1, 3.4, MAT.white, 3, 2.85, 0);
  const off = mesh(new THREE.TorusGeometry(1.3, 0.3, 8, 20), MAT.white, -3, 2.85, 0);
  off.rotation.x = Math.PI / 2;
  rocker.add(on, off);
  g.add(rocker);
  const setOn = (v) => { rocker.rotation.z = v ? -0.2 : 0.2; };
  setOn(true);
  const anchors = { t1: A(-3.5, 1.5, 0, -1, 0, 0), t2: A(3.5, 1.5, 0, 1, 0, 0) };
  return { group: g, anchors, setOn };
}

// =====================================================================
// PBS-110 7 mm momentary push button (panel mount)
// =====================================================================
export function buildButton() {
  const g = new THREE.Group();
  for (const x of [-2, 2]) g.add(box(0.5, 5, 2.4, MAT.silver, x, 2.5, 0));
  g.add(cyl(3.5, 8, MAT.plastic, 0, 9, 0, 24));
  for (let k = 0; k < 6; k++) g.add(cyl(3.62, 0.35, MAT.plastic, 0, 6 + k * 1.1, 0, 24)); // thread
  g.add(mesh(new THREE.CylinderGeometry(5.6, 5.6, 2, 6), MAT.silver, 0, 10.2, 0));
  g.add(cyl(4.6, 1.2, MAT.plastic, 0, 13.6, 0, 24));
  const cap = cyl(2.9, 3.4, MAT.redCap, 0, 15.9, 0, 24);
  g.add(cap);
  const anchors = { t1: A(-2, 1, 0, -1, 0, 0), t2: A(2, 1, 0, 1, 0, 0) };
  return { group: g, anchors, cap };
}

// =====================================================================
// A mug: draggable heat (or cold) source
// =====================================================================
function steamTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function buildMug() {
  const g = new THREE.Group();
  const R = 40, H = 95;
  const ceramic = std(0xf4f2ec, { roughness: 0.25 });
  g.add(mesh(new THREE.CylinderGeometry(R, R * 0.93, H, 64, 1, true), ceramic, 0, H / 2, 0));
  const inner = mesh(new THREE.CylinderGeometry(R - 4, R * 0.93 - 4, H - 3, 64, 1, true),
    std(0xefece5, { roughness: 0.3, side: THREE.BackSide }), 0, H / 2 + 1.5, 0);
  g.add(inner);
  const rim = mesh(new THREE.TorusGeometry(R - 2, 2, 12, 64), ceramic, 0, H, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  g.add(cyl(R * 0.93, 3, ceramic, 0, 1.5, 0, 64));
  const liquidMat = std(0x3b2412, { roughness: 0.15 });
  const liquid = cyl(R - 4.1, 1, liquidMat, 0, H - 14, 0, 64);
  g.add(liquid);
  const handle = mesh(new THREE.TorusGeometry(22, 5, 16, 40, Math.PI), ceramic, R - 3, H / 2, 0);
  handle.rotation.z = -Math.PI / 2;
  g.add(handle);
  const ice = [];
  const iceMat = new THREE.MeshStandardMaterial({ color: 0xe3f6ff, transparent: true, opacity: 0.7, roughness: 0.08 });
  for (const [x, z, r] of [[-12, 6, 0.3], [10, -8, 1.1], [6, 14, 2]]) {
    const cube = rbox(15, 12, 15, 2.5, iceMat, x, H - 14, z);
    cube.rotation.y = r;
    cube.visible = false;
    g.add(cube);
    ice.push(cube);
  }
  const steamMat = new THREE.SpriteMaterial({ map: steamTexture(), transparent: true, depthWrite: false, opacity: 0 });
  const steam = [];
  for (let k = 0; k < 5; k++) {
    const s = new THREE.Sprite(steamMat.clone());
    s.userData.phase = k / 5;
    g.add(s);
    steam.push(s);
  }
  let temp = 85;
  const setTemp = (T) => {
    temp = T;
    const cold = T < 10;
    liquidMat.color.set(cold ? 0x9fd6ea : T < 40 ? 0x6b4a2e : 0x3b2412);
    ice.forEach((c) => (c.visible = cold));
  };
  const update = (dt, time) => {
    const hot = THREE.MathUtils.clamp((temp - 45) / 40, 0, 1);
    steam.forEach((s) => {
      const f = (time * 0.12 + s.userData.phase) % 1;
      s.position.set(Math.sin(f * 6 + s.userData.phase * 9) * 8, H - 8 + f * 70, Math.cos(f * 5) * 6);
      const sc = 18 + f * 40;
      s.scale.set(sc, sc, 1);
      s.material.opacity = hot * 0.5 * Math.sin(f * Math.PI);
    });
  };
  setTemp(85);
  return { group: g, anchors: {}, setTemp, update, radius: R };
}
