// A mug, for scale; it can also act as a heat (or cold) source:
// setTemp(°C) changes the drink and the steam, update(dt, time) animates it.
import { std, mesh, cyl, rbox } from '../../common.js';
import * as THREE from 'three';

function steamTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function build() {
  const g = new THREE.Group();
  const R = 40, H = 95;
  const ceramic = std(0xf4f2ec, { roughness: 0.25 });
  g.add(mesh(new THREE.CylinderGeometry(R, R * 0.93, H, 64, 1, true), ceramic, 0, H / 2, 0));
  const inner = mesh(new THREE.CylinderGeometry(R - 4, R * 0.93 - 4, H - 3, 64, 1, true),
    std(0xefece5, { roughness: 0.3, side: THREE.BackSide }), 0, H / 2 + 1.5, 0);
  g.add(inner);
  const rim = mesh(new THREE.TorusGeometry(R - 2, 2, 12, 64), ceramic, 0, H, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  g.add(cyl(R * 0.93, 3, ceramic, 0, 1.5, 0, 64));
  const liquidMat = std(0x3b2412, { roughness: 0.15 });
  const liquid = cyl(R - 4.1, 1, liquidMat, 0, H - 14, 0, 64);
  g.add(liquid);
  const handle = mesh(new THREE.TorusGeometry(22, 5, 16, 40, Math.PI), ceramic, R - 3, H / 2, 0);
  handle.rotation.z = -Math.PI / 2;
  g.add(handle);
  const ice = [];
  const iceMat = new THREE.MeshStandardMaterial({ color: 0xe3f6ff, transparent: true, opacity: 0.7, roughness: 0.08 });
  for (const [x, z, r] of [[-12, 6, 0.3], [10, -8, 1.1], [6, 14, 2]]) {
    const cube = rbox(15, 12, 15, 2.5, iceMat, x, H - 14, z);
    cube.rotation.y = r;
    cube.visible = false;
    g.add(cube);
    ice.push(cube);
  }
  const steamMat = new THREE.SpriteMaterial({ map: steamTexture(), transparent: true, depthWrite: false, opacity: 0 });
  const steam = [];
  for (let k = 0; k < 5; k++) {
    const s = new THREE.Sprite(steamMat.clone());
    s.userData.phase = k / 5;
    g.add(s);
    s.onBeforeRender = (_, scene) => s.material.color.setScalar(scene.userData.light ?? 1); // no light of its own (js/room-light.js)
    steam.push(s);
  }
  let temp = 85;
  const setTemp = (T) => {
    temp = T;
    const cold = T < 10;
    liquidMat.color.set(cold ? 0x9fd6ea : T < 40 ? 0x6b4a2e : 0x3b2412);
    ice.forEach((c) => (c.visible = cold));
  };
  const update = (dt, time) => {
    const hot = THREE.MathUtils.clamp((temp - 45) / 40, 0, 1);
    steam.forEach((s) => {
      const f = (time * 0.12 + s.userData.phase) % 1;
      s.position.set(Math.sin(f * 6 + s.userData.phase * 9) * 8, H - 8 + f * 70, Math.cos(f * 5) * 6);
      const sc = 18 + f * 40;
      s.scale.set(sc, sc, 1);
      s.material.opacity = hot * 0.5 * Math.sin(f * Math.PI);
    });
  };
  setTemp(85);
  return { group: g, anchors: {}, setTemp, update, radius: R };
}
