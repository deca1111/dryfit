// LED, 5 mm, clear.
// The usual size of a 5 mm LED; the legs are cut to 8 mm. The photo only shows that the lens is
// clear.
import { THREE, MAT, mesh, box, cyl, anchor } from '../../common.js';

const LENS = new THREE.MeshStandardMaterial({ color: 0xf2efdc, roughness: 0.2, transparent: true, opacity: 0.7 });

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 8;
  g.add(cyl(2.9, 1, LENS, 0, y + 0.5, 0, 24), cyl(2.5, 5, LENS, 0, y + 3.5, 0, 24));
  g.add(mesh(new THREE.SphereGeometry(2.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), LENS, 0, y + 6, 0));
  g.add(box(0.5, 3, 0.5, MAT.tin, -1.27, y + 2.6, 0), box(1.6, 2.4, 0.5, MAT.tin, 0.7, y + 2.6, 0));
  for (const [p, x] of [['A', -1.27], ['K', 1.27]]) {
    g.add(box(0.5, y, 0.5, MAT.tin, x, y / 2, 0));
    anchors[p] = { ...anchor(x, 1.2, 0, Math.sign(x), 0, 0), housing: false };
  }
  return { group: g, anchors };
}
