// Adjustable boost converter, XL6019.
// Measured on a photo, scaled on the breadboard (165 mm): the board (50 × 27 mm) and the place
// of its components. From the datasheet of the chip: the input range. Estimated: the heights.
import { THREE, MAT, std, box, rbox, cyl, anchor, textPlane } from '../../common.js';

const RED = std(0xb9201f, { roughness: 0.45 }), BLUE = std(0x1f6fc0, { roughness: 0.45 }), COIL = std(0x2b2d30, { roughness: 0.7 });

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 2;
  g.add(box(50, 1.6, 27, RED, 0, y + 0.8, 0));
  for (const x of [-22, 22]) for (const z of [-10.8, 10.8]) g.add(cyl(2.3, 1.64, MAT.silver, x, y + 0.8, z, 22), cyl(1.6, 1.68, MAT.hole, x, y + 0.8, z, 22));
  const T = y + 1.6;
  const text = (s, x, z, size = 1.5) => { const t = textPlane([s], 8, 2.2, { size }); t.position.set(x, T + 0.03, z); g.add(t); };
  text('OUT-', -16.6, 7.6);
  text('IN-', 18.4, 7.6);
  // the terminals: output on the left, input on the right
  for (const [name, s] of [['OUT', -1], ['IN', 1]]) {
    g.add(rbox(7.6, 10, 10.2, 0.5, BLUE, s * 20.4, T + 5, -1.6));
    for (const [sign, z] of [['+', -4.1], ['-', 0.9]]) {
      g.add(cyl(1.9, 0.1, MAT.hole, s * 20, T + 10.02, z, 18), cyl(1.6, 0.12, MAT.silver, s * 20, T + 10.05, z, 18), box(0.1, 3.4, 3.2, MAT.hole, s * 24.22, T + 3, z));
      anchors[name + sign] = { ...anchor(s * 24.4, T + 3, z, s, 0, 0), housing: false };
    }
  }
  for (const [label, x] of [['100 50V', -10.5], ['220 35V', 11]]) { // capacitors
    g.add(box(8.3, 1, 8.3, MAT.plastic, x, T + 0.5, -8), cyl(4, 9.4, MAT.silver, x, T + 5.7, -8, 32));
    const t = textPlane(label.split(' '), 6, 5, { size: 1.8, color: '#22262a' });
    t.position.set(x, T + 10.43, -8);
    g.add(t);
  }
  g.add(box(4.8, 10, 9.5, BLUE, -1, T + 5, -7.5), cyl(1.1, 0.5, MAT.brass, -1, T + 10.2, -4.5, 16)); // the trimmer
  g.add(box(9.2, 4.4, 10, MAT.chip, -9.2, T + 2.3, 7.4), box(1.4, 1.2, 10, MAT.tin, -14.4, T + 0.7, 7.4)); // the XL6019
  const t = textPlane(['XL6019E1'], 8.4, 2, { size: 1.6, color: '#a9adb2' });
  t.position.set(-9.2, T + 4.53, 7.4);
  g.add(t);
  for (let k = 0; k < 5; k++) g.add(box(3.6, 0.5, 0.9, MAT.tin, -3, T + 0.6, 4 + k * 1.7));
  g.add(rbox(10, 5, 10, 1.8, COIL, 9.5, T + 2.5, 7.2), cyl(3.9, 0.2, MAT.chip, 9.5, T + 5.05, 7.2, 30)); // the coil
  g.add(box(4.6, 2, 2.6, MAT.chip, -2.4, T + 1, 0.2), box(2.4, 1.8, 4.4, MAT.chip, 4.4, T + 0.9, -7));
  for (const x of [-14, -11.4, -8.8, 6]) g.add(box(1.3, 0.8, 2.4, MAT.ceramic, x, T + 0.4, 0));
  for (const x of [-21, 21]) for (const z of [-4.1, 0.9]) g.add(cyl(0.6, y, MAT.tin, x, y / 2, z, 10));
  return { group: g, anchors };
}
