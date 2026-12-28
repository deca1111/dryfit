// 4-digit LED display, 0.56".
// From listings of 0.56" boards: 66 × 28 mm, digits of 14.2 mm. On a photo: the holes, the
// dots, the marking. Estimated: the heights, the order of the four pins.
import { THREE, MAT, PITCH, std, box, cyl, anchor, textPlane } from '../../common.js';

const FACE = std(0x15161a, { roughness: 0.35 }), OFF = new THREE.Color(0xd9cfca), ON = new THREE.Color(0xff2a1a);
const BESIDE = new THREE.Color(0x4a3f3d); // off beside lit ones: the eye sees it dark
// a segment lights alone: its own material
const segment = () => std(OFF, { roughness: 0.5, emissive: ON, emissiveIntensity: 0 });
const light = (m, on, off) => { m.color.copy(on ? ON : off); m.emissiveIntensity = on ? 0.9 : 0; };

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 3.5;
  g.add(box(66, 1.6, 28, MAT.pcbBlack, 0, y + 0.8, 0));
  for (const x of [-30.4, 30.4]) for (const z of [-11.4, 11.4]) g.add(cyl(1.6, 1.64, MAT.hole, x, y + 0.8, z, 18));
  g.add(box(50.3, 7.4, 19, MAT.white, 0, y + 5.3, -1.5), box(50.3, 0.6, 19, FACE, 0, y + 9.3, -1.5));
  const T = y + 9.62, seg = (w, d, x, z) => { const m = box(w, 0.05, d, segment(), x - z * 0.14, T, z - 1.5); if (d > w) m.rotation.y = -0.14; g.add(m); return m.material; };
  const dot = (x, z) => { const m = cyl(0.65, 0.05, segment(), x, T, z, 14); g.add(m); return m.material; };
  const digits = []; // per digit, in the order of the driver: a (top), b, c, d (bottom), e, f, g (middle), its dot
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * 12.7 - 0.6;
    const flat = (z) => seg(5.4, 1.2, x, z), side = (s, z) => seg(1.2, 5, x + s * 3.4, z);
    digits.push([flat(-6.4), side(1, -3.2), side(1, 3.2), flat(6.4), side(-1, 3.2), side(-1, -3.2), flat(0), dot(x + 5.4, 5.2)]);
  }
  const colon = [-4, 1].map((z) => dot(0, z));
  const t = textPlane(['4-Digit LED Display'], 26, 2.6, { size: 1.7 });
  t.position.set(0, y + 1.63, 11.4);
  g.add(t);
  ['CLK', 'DIO', 'VCC', 'GND'].forEach((p, k) => {
    const z = (k - 1.5) * PITCH;
    for (const x of [-30.4, 30.4]) g.add(cyl(0.95, 1.66, MAT.gold, x, y + 0.8, z, 14)); // the same four holes at both ends
    anchors[p] = { ...anchor(-30.6, y + 1.7, z, -1, 0.3, 0), housing: false };
  });
  g.add(box(10, 1.7, 7.5, MAT.chip, 0, y - 0.9, 0), box(3, 3.5, 3, MAT.plastic, 18, 1.75, 0), box(3, 3.5, 3, MAT.plastic, -18, 1.75, 0)); // the driver, behind; the solder side stands on two bumps
  // masks: one byte per digit, a segment per bit
  const setSegments = (masks, colonOn) => {
    const off = colonOn || masks.some(Boolean) ? BESIDE : OFF;
    digits.forEach((segs, k) => segs.forEach((m, i) => light(m, masks[k] >> i & 1, off)));
    colon.forEach((m) => light(m, colonOn, off));
  };
  return { group: g, anchors, setSegments };
}
