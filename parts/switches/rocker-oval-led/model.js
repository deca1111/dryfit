// Oval rocker switch with LED, standing on its centre blade.
// From the outline drawing of the ASW-20D (in part.json), the model of the real one by its shop
// page; photos of it agree within 1 mm. From the photos: the LED, the sleeve of
// the centre blade, the label underneath, which names the blades in their order. Estimated:
// the curve of the corners, the travel of the rocker, which end the label is at.
import { THREE, MAT, std, mesh, box, cyl, anchor, led, textPlane } from '../../common.js';

const COLORS = { red: 0xff2a1a, green: 0x22ff55, blue: 0x2a6bff, amber: 0xffa000, white: 0xffffff };
const ROCKER = std(0x101012, { roughness: 0.4 });
const COPPER = std(0xb8734a, { metalness: 0.9, roughness: 0.35 });
const PIVOT = 37, NECK = 28; // heights: the axis of the rocker, the underside of the body

// an oval slab, standing on y
function oval(l, w, r, h, mat, y) {
  const s = new THREE.Shape(), a = l / 2 - r, b = w / 2 - r;
  s.absarc(a, b, r, 0, Math.PI / 2);
  s.absarc(-a, b, r, Math.PI / 2, Math.PI);
  s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5);
  s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, mat, 0, y, 0);
}

export function build({ color = 'blue' } = {}) {
  const g = new THREE.Group(), anchors = {};
  // the blades: the two short ones end 19 mm under the body, the centre one 28
  for (const [pin, x, y] of [['EARTH', -3.6, 9], ['LOAD', 0, 0], ['SUPPLY', 3.6, 9]]) {
    g.add(box(0.8, 19 - y, 6.3, COPPER, x, (19 + y) / 2, 0));
    const hole = cyl(1.5, 0.84, MAT.hole, x, y + 4, 0, 20);
    hole.rotation.z = Math.PI / 2;
    g.add(hole);
    anchors[pin] = { ...anchor(x, y + 1.5, 0, Math.sign(x), x ? 0 : -1, 0), housing: false };
  }
  g.add(box(3, 7, 7, MAT.plastic, 0, 15.5, 0)); // sleeve of the centre blade
  g.add(cyl(6, 9, MAT.plastic, 0, NECK - 4.5, 0, 32)); // M12 × 0.75 neck
  g.add(mesh(new THREE.CylinderGeometry(8.1, 8.1, 4.5, 40), MAT.holder, 0, NECK - 2.25, 0)); // nut
  g.add(oval(31, 19.5, 8.5, 10, MAT.plastic, NECK), oval(27.6, 16.6, 7.4, 0.05, MAT.hole, NECK + 10));
  const screw = cyl(1.7, 0.1, MAT.hole, 0, 34.5, 9.75, 20);
  screw.rotation.x = Math.PI / 2;
  g.add(screw);

  g.add(box(5.8, 0.1, 10.5, MAT.white, -11, NECK - 0.05, 0)); // its label, under the body
  const names = textPlane(['EARTH', 'LOAD', 'SUPPLY'], 10, 6, { size: 1.4, color: '#222222' });
  names.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  names.position.set(-11, NECK - 0.12, 0);
  g.add(names);

  const rocker = new THREE.Group();
  rocker.position.y = PIVOT;
  const light = led(COLORS[color] || COLORS.blue);
  light.color.set(0xb9bcc0); // a clear lens when off
  const lens = mesh(new THREE.SphereGeometry(1.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), light, -8.7, 5.9, 0);
  lens.scale.y = 0.5;
  rocker.add(oval(26.2, 15.2, 6.8, 5.9, ROCKER, 0), lens);
  g.add(rocker);
  const setOn = (v, lit = false) => { // v: 0 off, 1 on (its LED goes down), and between
    rocker.rotation.z = 0.2 * v - 0.1;
    light.emissiveIntensity = lit ? 2.5 : 0;
  };
  setOn(false);
  return { group: g, anchors, setOn };
}
