// LCD 16×2, blue, I2C backpack.
// From a listing: the board (80 × 36 mm) and its overall height (about 18 mm; 19.7 here).
// Estimated: the frame (71.5 × 24.5 mm), the characters, the place of the adapter. The side of
// the 4-pin header is seen on a photo.
// params.texture: what the glass shows (behavior.js); without it, sixteen empty characters a line.
import { THREE, MAT, PITCH, std, box, rbox, cyl, anchor } from '../../common.js';

const GREEN = std(0x1d5a3a, { roughness: 0.45 }), FRAME = std(0x111214, { roughness: 0.4, metalness: 0.3 });
const GLASS = std(0x1b1f5e, { roughness: 0.15 }), CELL = std(0x262b74, { roughness: 0.2 });

export function build({ texture } = {}) {
  const g = new THREE.Group(), anchors = {}, y = 11;
  g.add(box(80, 1.6, 36, GREEN, 0, y + 0.8, 0));
  for (const x of [-37.5, 37.5]) for (const z of [-15.5, 15.5]) g.add(cyl(1.6, 1.64, MAT.hole, x, y + 0.8, z, 18));
  g.add(rbox(71.5, 7, 24.5, 0.6, FRAME, 0, y + 5.1, 0));
  g.add(box(64.5, 0.2, 16, GLASS, 0, y + 8.7, 0));
  if (texture) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(64.5, 16), new THREE.MeshStandardMaterial({ map: texture, color: 0x8c8c8c, roughness: 0.35, envMapIntensity: 0.4, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.6 }));
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, y + 8.83, 0);
    g.add(face);
  } else for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) g.add(box(2.95, 0.05, 5.55, CELL, (c - 7.5) * 3.55, y + 8.83, (r - 0.5) * 5.95));
  // the I2C adapter, behind the upper edge
  g.add(box(41.5, 1.6, 19, MAT.pcbBlack, -14, 6, -6));
  g.add(box(40.6, 3.4, 2.5, MAT.plastic, -14, 8.5, -15));
  g.add(box(10, 2.2, 7.5, MAT.chip, -14, 4.1, -6));
  g.add(rbox(6.5, 4.8, 6.5, 0.3, std(0x2563b8), 0, 2.8, -5), cyl(1.6, 0.3, MAT.white, 0, 0.3, -5, 16)); // contrast
  ['GND', 'VCC', 'SDA', 'SCL'].forEach((p, k) => {
    const z = -6 + (k - 1.5) * PITCH;
    g.add(box(2.5, 2.5, 2.5, MAT.plastic, -33.5, 4, z), box(9, 0.64, 0.64, MAT.gold, -38.5, 4, z));
    anchors[p] = anchor(-36.5, 4, z, -1, 0, 0);
  });
  return { group: g, anchors };
}
