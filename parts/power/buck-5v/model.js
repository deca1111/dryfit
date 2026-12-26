// 5 V buck converter, mini: input toward -X, components up.
// From photos of the two faces of a real one, without a ruler: scaled on the 1.27 mm pitch of
// its SO-8 (whose body then measures 4.9 × 3.9, as it should), so within about 3 %. Estimated:
// the thickness of the board and the heights, usual for these packages; the coil (3) is the
// tallest.
// Origin: centre of the PCB, on its underside.
import { THREE, MAT, PITCH, std, mesh, box, rbox, cyl, anchor, textPlane } from '../../common.js';

const L = 16.8, W = 11.6, T = 1.6;
const COIL = std(0x8b847d, { roughness: 0.7 }), CAP = std(0xb07a45, { roughness: 0.5 });
const PADS = { 'IN+': [-7, 4.1], 'IN-': [-7, -4], 'OUT+': [7, 4.1], 'OUT-': [7, -4.1] }; // the holes

// onBoard: on a perfboard, on four wires bent to reach its holes
export function build({ onBoard = false } = {}) {
  const g = new THREE.Group(), anchors = {};
  const on = (w, h, d, mat, x, z) => g.add(box(w, h, d, mat, x, T + h / 2, z));
  // a chip component, its two ends in metal; long: 'x' or 'z'
  const chip = (l, w, h, mat, x, z, long) => {
    const [a, b] = long === 'x' ? [l, w] : [w, l];
    on(a, h, b, MAT.tin, x, z);
    on(long === 'x' ? l * 0.6 : w + 0.04, h + 0.02, long === 'x' ? w + 0.04 : l * 0.6, mat, x, z);
  };
  g.add(rbox(L, T, W, 0.2, MAT.pcbBlack, 0, T / 2, 0));

  g.add(rbox(6.8, 3, 6.6, 0.5, COIL, 3, T + 1.5, 1.1)); // the coil, and its two feet
  on(3.6, 0.3, 8.6, MAT.tin, 2.6, 1);
  const mark = textPlane(['4R7'], 5, 3, { size: 2.6, color: '#3a3a40' });
  mark.position.set(2.7, T + 3.02, 1);
  mark.rotation.z = -Math.PI / 2;
  g.add(mark);
  on(4.9, 1.5, 3.9, MAT.chip, -3.5, -0.1); // the converter (SO-8)
  for (let k = 0; k < 4; k++) on(0.45, 0.4, 6.2, MAT.tin, -5.4 + k * 1.27, -0.1);
  chip(3.2, 1.65, 1.6, CAP, -7.7, 0.2, 'z'); // input capacitor, it passes the edge a little
  chip(2, 0.85, 0.85, MAT.grey, 7.15, 1.5, 'z'); // output capacitors
  chip(1.6, 0.85, 0.85, MAT.grey, 7.15, -1.2, 'z');
  chip(3.6, 1.4, 1.1, MAT.plastic, 4.1, -4.7, 'x'); // diode
  chip(1.6, 0.8, 0.8, CAP, -0.7, -4.1, 'z');
  chip(1.6, 0.8, 0.45, MAT.plastic, -1.85, 5.2, 'x');
  chip(1.6, 0.8, 0.8, CAP, -1.85, 4.25, 'x');
  chip(1.6, 0.8, 0.45, MAT.plastic, -3.4, 4.45, 'z');
  chip(1.6, 0.8, 0.45, MAT.plastic, -4.85, 4.1, 'x');

  const print = (text, w, x, z, size, under) => {
    const t = textPlane([text], w, size * 1.4, { size });
    t.position.set(x, under ? -0.02 : T + 0.02, z);
    if (under) t.rotation.x = Math.PI / 2;
    g.add(t);
  };
  print('⊕', 1.8, 5, 4.9, 1.3);
  print('⊖', 1.8, 5, -3.2, 1.3);
  for (const [pin, x, z] of [['IN+', -3.6, 3.9], ['IN-', -3.6, -3.9], ['OUT+', 3.2, 3.9], ['OUT-', 3.2, -3.9]]) print(pin, 4.6, x, z, 1.5, true);
  print('→', 7, 0, 1.2, 4.5, true);

  for (const [pin, [x, z]] of Object.entries(PADS)) {
    const s = Math.sign(x);
    g.add(box(2.3, T + 0.04, 1.9, MAT.tin, s * 7.26, T / 2, z)); // on both faces
    g.add(cyl(0.6, T + 0.08, MAT.hole, x, T / 2, z, 20), cyl(0.5, T + 0.08, MAT.hole, s * 8.2, T / 2, z, 16)); // the hole, the half hole
    if (onBoard) {
      const hx = s * 3 * PITCH, hz = Math.sign(z) * 1.5 * PITCH;
      const wire = new THREE.CatmullRomCurve3([[x, T + 0.6, z], [x, -0.3, z], [hx, -1.7, hz], [hx, -5, hz]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.1);
      g.add(mesh(new THREE.TubeGeometry(wire, 16, 0.3, 8), MAT.tin));
    }
    anchors[pin] = { ...anchor(x, T, z, s, 0.9, 0), housing: false };
  }
  return { group: g, anchors };
}
