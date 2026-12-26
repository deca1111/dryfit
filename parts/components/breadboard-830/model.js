// Breadboard, 830 holes.
// Known: the usual 830-hole board, 165 × 55 × 8.5 mm, 2.54 mm pitch. On a photo: the colours of
// the rails, the numbers, the tabs.
import { THREE, MAT, PITCH, std, box, cyl, anchor } from '../../common.js';

const WHITE = std(0xefefea, { roughness: 0.55 }), W = 165, D = 55, H = 8.5;
const RAILS = [-24.2, -21.66, 21.66, 24.2], COLS = [-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((k) => s * (3.81 + k * PITCH)));
const railX = (k) => (k + Math.floor(k / 5) - 29) * PITCH, colX = (k) => (k - 31) * PITCH;

// the holes, the lines and the numbers: one picture on top
function face() {
  const s = 12, c = document.createElement('canvas');
  c.width = W * s; c.height = D * s;
  const x = c.getContext('2d');
  x.scale(s, s);
  x.translate(W / 2, D / 2);
  const line = (color, z) => { x.fillStyle = color; x.fillRect(-77, z - 0.25, 154, 0.5); };
  line('#3d8fd1', -26.3); line('#d13a3a', -19.6); line('#3d8fd1', 19.6); line('#d13a3a', 26.3);
  x.fillStyle = '#cfcfc8';
  for (const z of [-17.8, 17.8]) x.fillRect(-W / 2, z - 0.15, W, 0.3);
  x.fillRect(-W / 2, -1.4, W, 2.8); // the groove
  const hole = (a, z) => { x.fillStyle = '#d8d8d2'; x.fillRect(a - 0.85, z - 0.85, 1.7, 1.7); x.fillStyle = '#2b2b2b'; x.fillRect(a - 0.5, z - 0.5, 1, 1); };
  for (const z of RAILS) for (let k = 0; k < 50; k++) hole(railX(k), z);
  for (const z of COLS) for (let k = 0; k < 63; k++) hole(colX(k), z);
  x.fillStyle = '#444'; x.font = '1.7px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let n = 1; n <= 63; n += n === 1 ? 4 : 5) for (const z of [-16.2, 16.2]) x.fillText(n, colX(n - 1), z);
  'jihgf'.split('').forEach((l, k) => { for (const e of [-81, 81]) x.fillText(l, e, -3.81 - (4 - k) * PITCH); });
  'edcba'.split('').forEach((l, k) => { for (const e of [-81, 81]) x.fillText(l, e, 3.81 + k * PITCH); });
  x.font = 'bold 3px Arial';
  for (const e of [-80, 80]) for (const [t, col, z] of [['−', '#3d8fd1', -24.2], ['+', '#d13a3a', -21.2], ['−', '#3d8fd1', 21.2], ['+', '#d13a3a', 24.4]]) { x.fillStyle = col; x.fillText(t, e, z); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = H + 0.02;
  return m;
}

export function build() {
  const g = new THREE.Group();
  g.add(box(W, H, D, WHITE, 0, H / 2, 0), face());
  for (const x of [-60, 0, 60]) g.add(box(5, 3, 1.6, WHITE, x, 3, D / 2 + 0.8)); // the tabs that lock boards together
  const up = (x, z) => ({ ...anchor(x, H, z, 0, 1, 0) });
  return { group: g, anchors: { VBAT: up(railX(20), RAILS[1]), GND: up(railX(29), RAILS[0]), '5V': up(railX(29), RAILS[3]), '3V3': up(colX(45), COLS[9]) } };
}
