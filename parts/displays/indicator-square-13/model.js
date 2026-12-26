// Square indicator light, 13 mm.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// lens (13 mm). Estimated: the heights, the body, the tabs.
import { THREE, MAT, mesh, box, rbox, cyl, anchor } from '../../common.js';

const TINT = { red: [0xa3101c, 0xff3b30], green: [0x0a6a3a, 0x2fd070] };

export function build({ color = 'red' } = {}) {
  const g = new THREE.Group(), anchors = {}, [dark, bright] = TINT[color] || TINT.red;
  const lens = new THREE.MeshStandardMaterial({ color: dark, roughness: 0.2, transparent: true, opacity: 0.75, emissive: bright, emissiveIntensity: 0 });
  const core = new THREE.MeshStandardMaterial({ color: bright, roughness: 0.4, emissive: bright, emissiveIntensity: 0 });
  for (const [p, x] of [['+', -2.5], ['-', 2.5]]) {
    g.add(box(0.5, 6, 2.4, MAT.silver, x, 3, 0));
    anchors[p] = { ...anchor(x, 1.2, 0, Math.sign(x), 0, 0), housing: false };
  }
  g.add(cyl(4.5, 5, MAT.plastic, 0, 7.5, 0, 24), cyl(5.6, 15, MAT.plastic, 0, 17, 0, 28));
  g.add(mesh(new THREE.CylinderGeometry(7.6, 7.6, 2, 6), MAT.silver, 0, 19.5, 0)); // nut
  g.add(rbox(13, 1.6, 13, 0.6, lens, 0, 25.2, 0), rbox(11.5, 4, 11.5, 1, lens, 0, 27.6, 0), cyl(3, 2.4, core, 0, 27.4, 0, 20));
  // level: 0 (off) to 1
  const setLight = (level) => { lens.emissiveIntensity = level * 0.7; core.emissiveIntensity = level * 1.6; };
  return { group: g, anchors, setLight };
}
