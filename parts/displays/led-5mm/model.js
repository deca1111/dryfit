// LED, 5 mm, clear.
// The usual size of a 5 mm LED; the legs are cut to 8 mm. The photo only shows that the lens is
// clear.
import { THREE, MAT, std, mesh, box, cyl, anchor } from '../../common.js';

const LIGHT = { white: 0xfff4d8, red: 0xff2a1a, green: 0x2fe070, blue: 0x3a7bff, yellow: 0xffc21a };

// onBoard: soldered on a perfboard, its legs cut under it
export function build({ color = 'white', onBoard = false } = {}) {
  const g = new THREE.Group(), anchors = {}, y = 8, foot = onBoard ? 4 : 0, light = LIGHT[color] ?? LIGHT.white;
  // its own material: each LED lights alone
  const LENS = std(0xf2efdc, { roughness: 0.2, transparent: true, opacity: 0.7, emissive: light, emissiveIntensity: 0 });
  g.add(cyl(2.9, 1, LENS, 0, y + 0.5, 0, 24), cyl(2.5, 5, LENS, 0, y + 3.5, 0, 24));
  g.add(mesh(new THREE.SphereGeometry(2.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), LENS, 0, y + 6, 0));
  g.add(box(0.5, 3, 0.5, MAT.tin, -1.27, y + 2.6, 0), box(1.6, 2.4, 0.5, MAT.tin, 0.7, y + 2.6, 0));
  for (const [p, x] of [['A', -1.27], ['K', 1.27]]) {
    g.add(box(0.5, y - foot, 0.5, MAT.tin, x, (y + foot) / 2, 0));
    anchors[p] = { ...anchor(x, 1.2, 0, Math.sign(x), 0, 0), housing: false };
  }
  // level: 0 (off) to 1
  const dark = LENS.color.clone(), bright = new THREE.Color(light);
  const setLight = (level) => { LENS.color.lerpColors(dark, bright, level); LENS.emissiveIntensity = level * 0.6; LENS.opacity = 0.7 + 0.25 * level; };
  return { group: g, anchors, setLight };
}
