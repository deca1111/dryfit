// The desk and the green cutting mat on it, which can be made larger
// (js/mat-size.js). The grid is one 5 cm tile that repeats: a large mat costs no
// more memory or drawing time than a small one. Only the rows with the numbers and
// with the name are drawn for the size: two strips one square high.
//
//   const mat = cuttingMat({ canvasTex, title });  scene.add(mat.group);
//   mat.resize([w, d])  // mm
import * as THREE from 'three';
import { MAT } from './mat-size.js';

const PX = 5; // per mm
const TILE = 50, ROW = 10; // mm
const DESK = [2400, 1800]; // around a mat of the usual size

export function cuttingMat({ canvasTex, title }) {
  const group = new THREE.Group();

  // ---- the desk ----
  const wood = canvasTex(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#5c3f28';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = Math.sin(y * 0.05) * 10 + Math.sin(y * 0.013) * 14 + Math.random() * 8;
      ctx.fillStyle = `rgba(${v > 0 ? '255,220,180' : '20,10,5'},${Math.abs(v) / 120})`;
      ctx.fillRect(0, y, w, 2);
    }
  }, 3);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(...DESK), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.75 }));
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = -1;
  desk.receiveShadow = true;

  // ---- the mat ----
  const grid = canvasTex(TILE * PX, TILE * PX, (ctx, w, h) => {
    ctx.fillStyle = '#2a5a4a';
    ctx.fillRect(0, 0, w, h);
    for (let v = 0; v <= TILE; v += ROW) { // the line of the edges is shared with the next tile
      const thick = v % TILE === 0;
      ctx.fillStyle = thick ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.13)';
      ctx.fillRect(v * PX - (thick ? 1.5 : 0.75), 0, thick ? 3 : 1.5, h);
      ctx.fillRect(0, v * PX - (thick ? 1.5 : 0.75), w, thick ? 3 : 1.5);
    }
  }, 1);
  const edge = new THREE.MeshStandardMaterial({ color: 0x1f4337 });
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [edge, edge, new THREE.MeshStandardMaterial({ map: grid, roughness: 0.85 }), edge, edge, edge]);
  sheet.position.y = -0.5;
  sheet.receiveShadow = true;
  group.add(desk, sheet);

  // a row of squares with something written on it, over the same row of the mat
  function strip(length, y0, write) {
    const tex = canvasTex(length * PX, ROW * PX, (ctx, w, h) => {
      const pattern = ctx.createPattern(grid.image, 'repeat');
      pattern.setTransform(new DOMMatrix().translate(0, -y0 * PX));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      write(ctx, w, h);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(length, ROW), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.01;
    m.receiveShadow = true;
    return m;
  }
  let strips = [], size = [];
  function resize([w, d]) {
    if (w === size[0] && d === size[1]) return;
    size = [w, d];
    sheet.scale.set(w, 1, d);
    grid.repeat.set(w / TILE, d / TILE);
    const wide = DESK.map((v, i) => 1 + Math.max(0, size[i] - MAT.size[i]) / v);
    desk.scale.set(wide[0], wide[1], 1);
    wood.repeat.set(3 * wide[0], 3 * wide[1]);
    for (const s of strips) { group.remove(s); s.geometry.dispose(); s.material.map.dispose(); s.material.dispose(); }
    const numbers = strip(w, 0, (ctx) => {
      ctx.font = 'bold 22px system-ui, Arial';
      for (let x = TILE; x < w; x += TILE) ctx.fillText(`${x / 10}`, x * PX + 6, 26);
    });
    numbers.position.z = -d / 2 + ROW / 2;
    const font = 'bold 26px system-ui, Arial', ruler = document.createElement('canvas').getContext('2d');
    ruler.font = font;
    const length = Math.min(w, Math.ceil((ruler.measureText(title).width + 30) / PX / ROW) * ROW); // whole squares
    const name = strip(length, TILE - ROW, (ctx, cw, ch) => { ctx.font = font; ctx.fillText(title, 24, ch - 24, cw - 30); });
    name.position.x = (length - w) / 2;
    name.position.z = d / 2 - ROW / 2;
    strips = [numbers, name];
    group.add(...strips);
  }
  resize(MAT.size);
  return { group, resize };
}
