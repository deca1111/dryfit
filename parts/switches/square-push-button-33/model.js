// Square illuminated push button, 33 mm, green.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// bezel (33.5 mm), the button. Estimated: the heights, and the contact holder, which was off in
// the photos.
import { THREE, MAT, std, mesh, box, rbox, cyl, anchor } from '../../common.js';

export function build() {
  const g = new THREE.Group(), anchors = {};
  const LENS = std(0x0c8a4c, { roughness: 0.25, transparent: true, opacity: 0.85, emissive: 0x2fe070, emissiveIntensity: 0 });
  const FACE = std(0x35c765, { roughness: 0.4, emissive: 0x2fe070, emissiveIntensity: 0 });
  // simplified: the contact and lamp holder
  g.add(rbox(18, 14, 14, 1, MAT.plastic, 0, 13, 0));
  for (const [p, x] of [['1', -7.5], ['2', -2.5], ['L+', 2.5], ['L-', 7.5]]) {
    g.add(box(2.8, 6.5, 0.5, MAT.silver, x, 3.25, 0));
    anchors[p] = { ...anchor(x, 1.5, 0.4, 0, 0, 1), housing: false };
  }
  g.add(cyl(12, 22, MAT.plastic, 0, 29, 0, 36)); // the threaded tube
  for (let k = 0; k < 6; k++) g.add(cyl(12.3, 0.5, MAT.plastic, 0, 21 + k * 2, 0, 36));
  for (const s of [-1, 1]) g.add(rbox(5, 5, 6, 0.8, MAT.white, s * 13, 20.5, 0)); // the white tabs of the holder
  g.add(cyl(16, 5, MAT.plastic, 0, 34, 0, 12)); // nut
  // the bezel: a frame with a bevel, then the button
  const bevel = mesh(new THREE.CylinderGeometry(20.5, 23.7, 4, 4, 1).rotateY(Math.PI / 4), MAT.plastic, 0, 43, 0); // turned in its geometry: its collision box stays square
  g.add(rbox(33.5, 1.4, 33.5, 0.6, MAT.plastic, 0, 40.6, 0), bevel);
  const cap = new THREE.Group(); // what goes down
  cap.add(rbox(25, 6, 25, 1, LENS, 0, 47, 0), rbox(22.5, 0.5, 22.5, 0.2, FACE, 0, 50.1, 0));
  g.add(cap);
  // its lamp (L+, L-); level: 0 (off) to 1
  const setLight = (level) => { LENS.emissiveIntensity = level * 0.5; FACE.emissiveIntensity = level; };
  return { group: g, anchors, cap, setLight };
}
