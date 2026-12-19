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
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

// =====================================================================
// Perfboard (the home-made motherboard) + ESP32-C3 sitting on it
// =====================================================================
export const BOARD = { w: 70, d: 50, t: 1.6, cols: 27, rows: 19, lift: 6 };
const hx = (i) => -((BOARD.cols - 1) * PITCH) / 2 + i * PITCH;
const hz = (j) => -((BOARD.rows - 1) * PITCH) / 2 + j * PITCH;

// ESP32-C3 Super Mini pin rows as they land on the perfboard.
export const ESP_FRONT = ['5V', 'GND', '3V3', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0']; // row j=10
export const ESP_BACK = ['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21']; // row j=4
function espHole(name) {
  let k = ESP_FRONT.indexOf(name);
  if (k >= 0) return [2 + k, 10];
  k = ESP_BACK.indexOf(name);
  return [2 + k, 4];
}

function boardTexture() {
  const s = 16; // px per mm
  const c = document.createElement('canvas');
  c.width = BOARD.w * s;
  c.height = BOARD.d * s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d6a45';
  ctx.fillRect(0, 0, c.width, c.height);
  // subtle fibre noise
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
    ctx.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 1);
  }
  for (let i = 0; i < BOARD.cols; i++) {
    for (let j = 0; j < BOARD.rows; j++) {
      const x = (hx(i) + BOARD.w / 2) * s;
      const y = (hz(j) + BOARD.d / 2) * s;
      ctx.fillStyle = '#cfd3d0';
      ctx.beginPath();
      ctx.arc(x, y, 0.85 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      ctx.arc(x, y, 0.42 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // corner mounting holes
  for (const [mx, my] of [[3, 3], [BOARD.w - 3, 3], [3, BOARD.d - 3], [BOARD.w - 3, BOARD.d - 3]]) {
    ctx.fillStyle = '#d9c27a';
    ctx.beginPath();
    ctx.arc(mx * s, my * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(mx * s, my * s, 1.5 * s, 0, Math.PI * 2);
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
  for (let k = 0; k < n; k++) {
    g.add(box(0.9, 0.05, 0.9, MAT.hole, cx + (k - (n - 1) / 2) * PITCH, y0 + 8.52, cz));
  }
  return g;
}

function maleHeader(n, axis, cx, y0, cz) {
  const g = new THREE.Group();
  const along = (k) => (k - (n - 1) / 2) * PITCH;
  if (axis === 'x') g.add(box(n * PITCH, 2.5, PITCH, MAT.plastic, cx, y0 + 1.25, cz));
  else g.add(box(PITCH, 2.5, n * PITCH, MAT.plastic, cx, y0 + 1.25, cz));
  for (let k = 0; k < n; k++) {
    const px = axis === 'x' ? cx + along(k) : cx;
    const pz = axis === 'x' ? cz : cz + along(k);
    // pin runs from under the board to 6 mm above the plastic
    const bottom = -2.5, top = y0 + 2.5 + 6;
    g.add(box(0.64, top - bottom, 0.64, MAT.gold, px, (top + bottom) / 2, pz));
  }
  return g;
}

function resistor(i1, i2, j, T) {
  const g = new THREE.Group();
  const x1 = hx(i1), x2 = hx(i2), z = hz(j);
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
    const len = Math.abs(xb - xa);
    const lead = cyl(0.25, len, MAT.tin, (xa + xb) / 2, y, z, 8);
    lead.rotation.z = Math.PI / 2;
    g.add(lead);
  }
  for (const x of [x1, x2]) g.add(cyl(0.25, y - T + 0.2, MAT.tin, x, T + (y - T) / 2, z, 8));
  return g;
}

function ceramicCap(i1, i2, j, T) {
  const g = new THREE.Group();
  const x1 = hx(i1), x2 = hx(i2), z = hz(j);
  const disc = cyl(2.3, 1.3, MAT.capDisc, (x1 + x2) / 2, T + 4.8, z, 24);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  for (const x of [x1, x2]) g.add(cyl(0.25, 3, MAT.tin, x, T + 1.5, z, 8));
  return g;
}

function solderBlob(x, y, z, down = false) {
  const geo = new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const m = mesh(geo, MAT.tin, x, y, z);
  if (down) m.rotation.x = Math.PI;
  return m;
}

// Under-board wiring, shown in "X-ray" mode. Bare tinned wire for the
// rails, insulated jumpers (which may cross) for the signals.
const NET_COLOR = {
  gnd: 0x3a3d42, v33: 0xe67e22, vin: 0xd62c1a, spi: 0x1fb5c4,
  i2c: 0x2ecc71, adc: 0xa66bd3, btn: 0x3d8bfd,
};
export const UNDERSIDE = [
  // bare rails and short straps
  { a: [0, 18], b: [26, 18], net: 'gnd', bare: true, name: 'Rail de masse (GND)' },
  { a: [4, 12], b: [25, 12], net: 'v33', bare: true, name: 'Rail 3,3 V' },
  { a: espHole('GND'), b: [3, 18], net: 'gnd', bare: true, name: 'GND de l’ESP → rail' },
  { a: espHole('3V3'), b: [4, 12], net: 'v33', bare: true, name: '3V3 de l’ESP → rail' },
  { a: [25, 9], b: [25, 12], net: 'v33', bare: true, name: 'VDD capteur → rail 3,3 V' },
  { a: [15, 13], b: [15, 15], net: 'adc', bare: true, name: 'Point milieu du pont diviseur' },
  { a: [15, 15], b: [17, 15], net: 'adc', bare: true, name: 'Condensateur ↔ point milieu' },
  { a: [11, 15], b: [11, 18], net: 'gnd', bare: true, name: 'R2 → masse' },
  { a: [18, 15], b: [18, 18], net: 'gnd', bare: true, name: 'Condensateur → masse' },
  // insulated jumpers: screen header (j=1, i=10..17) → ESP
  { a: [10, 1], b: espHole('GPIO10'), net: 'spi', name: 'BUSY → GPIO10' },
  { a: [11, 1], b: espHole('GPIO3'), net: 'spi', name: 'RES → GPIO3' },
  { a: [12, 1], b: espHole('GPIO1'), net: 'spi', name: 'D/C → GPIO1' },
  { a: [13, 1], b: espHole('GPIO7'), net: 'spi', name: 'CS → GPIO7' },
  { a: [14, 1], b: espHole('GPIO4'), net: 'spi', name: 'SCL (horloge SPI) → GPIO4' },
  { a: [15, 1], b: espHole('GPIO6'), net: 'spi', name: 'SDA (données SPI) → GPIO6' },
  { a: [16, 1], b: [16, 18], net: 'gnd', name: 'GND écran → rail' },
  { a: [17, 1], b: [17, 12], net: 'v33', name: 'VCC écran → rail 3,3 V' },
  // sensor header (i=25, j=6..9)
  { a: [25, 6], b: espHole('GPIO21'), net: 'i2c', name: 'SCL capteur → GPIO21' },
  { a: [25, 8], b: espHole('GPIO20'), net: 'i2c', name: 'SDA capteur → GPIO20' },
  { a: [25, 7], b: [26, 18], net: 'gnd', name: 'GND capteur → rail' },
  // power in, divider, button
  { a: [0, 16], b: espHole('5V'), net: 'vin', name: 'Batterie (après interrupteur) → 5V de l’ESP' },
  { a: [0, 16], b: [11, 13], net: 'vin', name: 'Batterie → haut du pont diviseur' },
  { a: [15, 13], b: espHole('GPIO0'), net: 'adc', name: 'Point milieu → GPIO0 (mesure batterie)' },
  { a: [24, 16], b: espHole('GPIO5'), net: 'btn', name: 'Bouton → GPIO5 (réveil)' },
];

function buildUnderside() {
  const g = new THREE.Group();
  const holes = new Set();
  UNDERSIDE.forEach((l, idx) => {
    const a = new THREE.Vector3(hx(l.a[0]), 0, hz(l.a[1]));
    const b = new THREE.Vector3(hx(l.b[0]), 0, hz(l.b[1]));
    holes.add(l.a.join(',')).add(l.b.join(','));
    let m;
    if (l.bare) {
      a.y = b.y = -0.45;
      const curve = new THREE.LineCurve3(a, b);
      m = mesh(new THREE.TubeGeometry(curve, 2, 0.3, 8, false), MAT.tin);
    } else {
      const depth = -1.8 - (idx % 4) * 0.55;
      const mid = a.clone().lerp(b, 0.5);
      mid.y = depth;
      const pts = [
        a.clone().setY(0),
        a.clone().setY(-1.0),
        a.clone().lerp(b, 0.2).setY(depth * 0.9),
        mid,
        a.clone().lerp(b, 0.8).setY(depth * 0.9),
        b.clone().setY(-1.0),
        b.clone().setY(0),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      m = mesh(new THREE.TubeGeometry(curve, 48, 0.42, 8, false), std(NET_COLOR[l.net], { roughness: 0.45 }));
    }
    m.userData.underside = l.name;
    g.add(m);
  });
  for (const h of holes) {
    const [i, j] = h.split(',').map(Number);
    g.add(solderBlob(hx(i), -0.05, hz(j), true));
  }
  return g;
}

export function buildBoard() {
  const g = new THREE.Group();
  g.position.y = BOARD.lift;
  const T = BOARD.t;
  const tex = boardTexture();
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  const bottom = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const side = std(0x24563a, { roughness: 0.6 });
  const mats = [side, side, top, bottom, side, side];
  g.add(mesh(new THREE.BoxGeometry(BOARD.w, T, BOARD.d), mats, 0, T / 2, 0));

  // brass standoffs so there is room for the wiring underneath
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(1.9, 1.9, BOARD.lift, 6), MAT.brass,
      sx * (BOARD.w / 2 - 3), -BOARD.lift / 2, sz * (BOARD.d / 2 - 3)));
  }

  // ESP32-C3 on two 1x8 female headers
  for (const j of [4, 10]) g.add(femaleHeader(8, hx(5.5), T, hz(j)));
  const esp = buildEsp();
  esp.group.position.set(hx(5.5) - 1.2, T + 8.5, hz(7));
  g.add(esp.group);

  // connectors for the screen ribbon and the sensor wires
  g.add(maleHeader(8, 'x', hx(13.5), T, hz(1)));
  g.add(maleHeader(4, 'z', hx(25), T, hz(7.5)));

  // battery-voltage divider: 2 x 1 MΩ + 100 nF
  const divider = new THREE.Group();
  divider.add(resistor(11, 15, 13, T), resistor(11, 15, 15, T), ceramicCap(17, 18, 15, T));
  g.add(divider);

  for (const [i, j] of [[0, 16], [0, 18], [24, 16], [24, 18]]) g.add(solderBlob(hx(i), T, hz(j)));

  // silkscreen-ish labels drawn on the board
  const lab = (txt, x, z, w = 12, size = 1.5) => {
    const t = textPlane([txt], w, 3, { size, color: '#f4f1e6' });
    t.position.set(x, T + 0.02, z);
    g.add(t);
  };
  lab('ÉCRAN', hx(13.5), hz(-0.1) + 0.2, 14);
  lab('CAPTEUR', hx(23), hz(4.6), 14);
  lab('BAT+', hx(2), hz(16), 8, 1.3);
  lab('GND', hx(2), hz(18), 8, 1.3);
  lab('BTN', hx(22), hz(16), 8, 1.3);
  lab('GND', hx(22), hz(18), 8, 1.3);
  lab('2×1 MΩ + 100 nF', hx(14), hz(16.6), 22, 1.3);

  const xray = buildUnderside();
  xray.visible = false;
  g.add(xray);

  const anchors = {};
  for (let k = 0; k < 8; k++) anchors['scr' + k] = A(hx(10 + k), T + 2.5, hz(1), 0, 1, 0);
  for (let k = 0; k < 4; k++) anchors['sen' + k] = A(hx(25), T + 2.5, hz(6 + k), 0, 1, 0);
  anchors.vin = A(hx(0), T + 0.8, hz(16), 0, 1, 0);
  anchors.gnd = A(hx(0), T + 0.8, hz(18), 0, 1, 0);
  anchors.btn = A(hx(24), T + 0.8, hz(16), 0, 1, 0);
  anchors.btngnd = A(hx(24), T + 0.8, hz(18), 0, 1, 0);

  return { group: g, anchors, esp, divider, xray, boardMats: [top, bottom, side] };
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
  const W = 89.5, D = 38;
  g.add(rbox(W, 1.2, D, 0.8, MAT.pcbBlack, 0, H0 + 0.6, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (W / 2 - 3.2), z = sz * (D / 2 - 3.2);
    g.add(mesh(new THREE.CylinderGeometry(1.9, 1.9, H0, 6), MAT.brass, x, H0 / 2, z));
    g.add(cyl(2.1, 1.0, MAT.silver, x, H0 + 1.7, z, 16));
  }
  g.add(rbox(79, 1.0, 36.6, 0.5, MAT.glass, -2.5, H0 + 1.2 + 0.5, 0));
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
  g.add(box(3.5, 0.25, 15, MAT.kapton, 38.6, H0 + 1.35, 0)); // flex tail of the panel
  const t = textPlane(['WeAct', '2.9″ EPD'], 6.5, 9, { size: 1.3, color: '#cfcfcf' });
  t.rotation.z = Math.PI / 2;
  t.position.set(42.3, H0 + 1.22, 0);
  g.add(t);
  // locking ribbon connector under the PCB, facing the motherboard (+Z)
  const cz = D / 2 - 4.5;
  g.add(box(11.5, 3, 4.5, MAT.beige, 0, H0 - 1.5, cz));
  const anchors = {};
  for (let k = 0; k < 8; k++) anchors['c' + k] = A((k - 3.5) * 1.25, H0 - 1.6, cz + 2.25, 0, 0, 1);
  return { group: g, anchors };
}

// =====================================================================
// AHT20 + BMP280 purple module, header pins pointing up
// =====================================================================
export function buildSensor() {
  const g = new THREE.Group();
  const H0 = 2.5;
  g.add(rbox(16, 1.2, 11.5, 0.6, MAT.pcbPurple, 0, H0 + 0.6, 0));
  g.add(box(4 * PITCH, H0, PITCH, MAT.plastic, 0, H0 / 2, 3.6));
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * PITCH;
    g.add(box(0.64, H0 + 1.2 + 6, 0.64, MAT.gold, x, (H0 + 1.2 + 6) / 2, 3.6));
  }
  g.add(box(3, 1, 3, MAT.chip, -3, H0 + 1.7, -1.8)); // AHT20
  const bmp = box(2, 0.95, 2.5, MAT.silver, 3, H0 + 1.68, -1.8); // BMP280 metal lid
  g.add(bmp, box(0.4, 0.05, 0.4, MAT.hole, 3.4, H0 + 2.17, -2.4));
  for (const x of [-5.6, 5.6]) g.add(cyl(1.1, 1.3, MAT.hole, x, H0 + 0.62, -3.6, 16));
  const t = textPlane(['SCL GND SDA VDD'], 12, 2, { size: 1.05, color: '#f2eafc' });
  t.position.set(0, H0 + 1.22, 1.3);
  g.add(t);
  const t2 = textPlane(['AHT20+BMP280'], 9, 2, { size: 0.95, color: '#f2eafc' });
  t2.position.set(0, H0 + 1.22, -4.6);
  g.add(t2);
  const anchors = {};
  for (let k = 0; k < 4; k++) anchors['p' + k] = A((k - 1.5) * PITCH, H0 + 1.2, 3.6, 0, 1, 0);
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
