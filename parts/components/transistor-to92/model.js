// Transistor, NPN, TO-92.
// The usual size of a TO-92 case, legs spread to 2.54 mm. Generic: no given reference, the
// order of the legs is only an example.
import { THREE, MAT, mesh, box, anchor, textPlane } from '../../common.js';

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 6;
  // a cylinder with a flat, at the front
  const s = new THREE.Shape(), a = 0.72;
  s.absarc(0, 0, 2.4, -Math.PI / 2 + a, (3 * Math.PI) / 2 - a, false);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
  g.add(mesh(geo, MAT.plastic, 0, y, 0));
  const t = textPlane(['NPN'], 3, 1.4, { size: 1.2, color: '#b9bdc2' });
  t.rotation.x = 0;
  t.position.set(0, y + 2.6, 1.83);
  g.add(t);
  for (const [p, x] of [['C', -2.54], ['B', 0], ['E', 2.54]]) {
    g.add(box(0.45, y, 0.45, MAT.tin, x, y / 2, 0));
    if (x) g.add(box(1.5, 0.45, 0.45, MAT.tin, x - Math.sign(x) * 0.7, y - 0.3, 0));
    anchors[p] = { ...anchor(x, 0.8, 0, Math.sign(x), 0, x ? 0 : 1), housing: false };
  }
  return { group: g, anchors };
}
