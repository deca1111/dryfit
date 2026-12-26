// Inline fuse holder.
// Everything is estimated: a generic holder, 45 × 14 mm, no real one measured.
import { THREE, MAT, std, cyl, anchor } from '../../common.js';

const WIRE = std(0xc8261c, { roughness: 0.5 });

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 7;
  const along = (r, l, mat, x, seg = 28) => { const m = cyl(r, l, mat, x, y, 0, seg); m.rotation.z = Math.PI / 2; g.add(m); };
  along(6, 22, MAT.plastic, 5);
  along(7, 12, MAT.plastic, -11, 12); // the cap that twists off
  for (const s of [-1, 1]) {
    along(3, 3.5, MAT.plastic, s * 18);
    along(1.3, 3, WIRE, s * 21, 14);
  }
  anchors.IN = { ...anchor(-22.5, y, 0, -1, 0, 0), housing: false };
  anchors.OUT = { ...anchor(22.5, y, 0, 1, 0, 0), housing: false };
  return { group: g, anchors };
}
