// The light of the room, and the dimmer on the desk that sets it: turn it down to
// see the LEDs glow. The knob has notches: a click on it goes one down (from off,
// back to full), a drag or the wheel turns it from one to the other. In the dark each lit LED gets a halo: a sprite, not a light, so the
// scene costs the same to draw. Decoration only, like the clock beside it.
//
//   const room = roomLight({ scene, sun, sky, anisotropy });  scene.add(room.group);
//   room.set(0.3)                   // 0 (off) to 1, at the nearest notch; room.next() is a click,
//                                 room.toggle() off, or back to the last level
//   room.update(dt, groups, camera, lit)  // every frame; lit: full light whatever the dimmer says
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 54, H = 15, D = 54; // mm, the box of the dimmer
const NOTCHES = 4; // above off: a quarter, half, three quarters, full
const SWEEP = Math.PI * 1.5; // from off to full
const mix = THREE.MathUtils.lerp;

export function roomLight({ scene, sun, sky, anisotropy = 4 }) {
  const { background, fog } = scene; // a picture for the paper takes them out of the scene
  const full = { sun: sun.intensity, sky: sky.intensity, env: scene.environmentIntensity, back: background.clone(), fog: fog.color.clone() };
  let level = 1, on = true; // the level is kept while the light is off
  let shown = 1; // what one sees, on its way to the level

  const { group, knob, pilot, ring } = dimmer(anisotropy);

  function apply(k) {
    const dim = k ** 1.7; // the eye sees the low levels better
    sun.intensity = full.sun * mix(0.012, 1, dim);
    sky.intensity = full.sky * mix(0.1, 1, dim);
    scene.environmentIntensity = full.env * mix(0.07, 1, dim);
    background.copy(full.back).multiplyScalar(mix(0.15, 1, dim));
    fog.color.copy(full.fog).multiplyScalar(mix(0.15, 1, dim));
    scene.userData.light = mix(0.04, 1, dim); // for what only reflects light but is drawn as if it glowed (the e-paper)
  }

  // ---- the halos: one per LED material of a part, found once per model ----
  const halos = new THREE.Group();
  scene.add(halos);
  const found = new WeakMap(); // the group of a part -> its LEDs
  const glow = glowTexture();
  const pool = [];
  const at = new THREE.Vector3();
  function lampsOf(root) {
    let lamps = found.get(root);
    if (lamps) return lamps;
    const by = new Map();
    root.traverse((o) => {
      const m = o.material;
      if (!o.isMesh || !m?.emissive || m.emissiveMap || m.emissive.getHex() === 0) return;
      if (!by.has(m)) by.set(m, []);
      by.get(m).push(o);
    });
    root.updateWorldMatrix(true, true);
    lamps = [...by].map(([material, meshes]) => {
      const box = new THREE.Box3();
      for (const o of meshes) box.expandByObject(o);
      return { material, mesh: meshes[0], centre: meshes[0].worldToLocal(box.getCenter(new THREE.Vector3())), size: box.getSize(at).length() };
    });
    found.set(root, lamps);
    return lamps;
  }
  function drawHalos(groups, camera) {
    let n = 0;
    const dark = 1 - shown;
    if (dark > 0.02) for (const g of groups) {
      if (!g.visible) continue;
      for (const { material, mesh, centre, size } of lampsOf(g)) {
        if (!(material.emissiveIntensity > 0.02) || !mesh.visible) continue;
        const s = pool[n] ??= halos.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))).children.at(-1);
        n++;
        s.visible = true;
        s.material.color.copy(material.emissive);
        s.material.opacity = dark * Math.min(1, 0.3 + material.emissiveIntensity * 0.5);
        s.scale.setScalar(12 + size * 4);
        s.position.copy(centre).applyMatrix4(mesh.matrixWorld);
        s.position.add(at.copy(camera.position).sub(s.position).setLength(size / 2 + 1)); // in front of its own LED
      }
    }
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
  }

  const room = {
    group,
    notch: 1 / NOTCHES,
    get level() { return on ? level : 0; },
    get kept() { return level; },
    set(v) {
      const to = Math.round(THREE.MathUtils.clamp(Number(v) || 0, 0, 1) * NOTCHES) / NOTCHES;
      on = to > 0;
      if (on) level = to;
      return room.level;
    },
    next: () => room.set(on ? level - 1 / NOTCHES : 1),
    toggle() { on = !on; return room.level; },
    // as it was when the page was left: the level kept, and off or not
    restore(state) { room.set(state.level); on = !!state.on; },
    lift(on) { ring.emissiveIntensity = on ? 1 : 0; }, // the mouse is over it: its ring lights up
    hit: (raycaster) => group.visible && raycaster.intersectObject(group, true).length > 0,
    update(dt, groups, camera, lit = false) {
      const to = lit ? 1 : room.level;
      if (shown !== to) {
        shown = Math.abs(to - shown) < 0.004 ? to : mix(shown, to, 1 - Math.exp(-dt * 9));
        apply(shown);
      }
      knob.rotation.y = SWEEP / 2 - SWEEP * mix(-knob.rotation.y / SWEEP + 0.5, room.level, 1 - Math.exp(-dt * 18));
      pilot.color.setHex(on ? 0x5a2a08 : 0xffa030); // it shows the way in the dark
      drawHalos(groups, camera);
    },
    // a picture in full light, whatever the dimmer says
    inFullLight(fn) {
      const was = shown, seen = halos.visible;
      apply(1);
      halos.visible = false;
      try { return fn(); } finally { apply(was); halos.visible = seen; }
    },
  };
  return room;
}

function dimmer(anisotropy) {
  const group = new THREE.Group();
  const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (parent, geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  add(group, new RoundedBoxGeometry(W, H, D, 4, 6), std(0xe6dfcf, 0.45), 0, H / 2, 0);

  // the scale printed around the knob, from off to full
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.translate(256, 256);
  ctx.fillStyle = '#4a443a';
  for (let i = 0; i <= NOTCHES; i++) { // a dot per notch
    const a = -SWEEP / 2 + (SWEEP * i) / NOTCHES;
    ctx.beginPath();
    ctx.arc(Math.sin(a) * 218, -Math.cos(a) * 218, 7 + i * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const scale = new THREE.Mesh(new THREE.PlaneGeometry(D - 6, D - 6), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  scale.rotation.x = -Math.PI / 2;
  scale.position.y = H + 0.1;
  scale.receiveShadow = true;
  group.add(scale);

  const knob = new THREE.Group();
  knob.position.y = H;
  knob.rotation.y = -SWEEP / 2;
  group.add(knob);
  const ring = std(0xb9b4a8, 0.25, 0.9);
  ring.emissive.setHex(0xff8a20);
  ring.emissiveIntensity = 0;
  add(knob, new THREE.CylinderGeometry(16.5, 17, 2, 48), ring, 0, 1, 0);
  add(knob, new THREE.CylinderGeometry(14, 15.5, 11, 48), std(0x232428, 0.45), 0, 7.5, 0);
  for (let i = 0; i < 24; i++) { // the grip
    const a = (i / 24) * Math.PI * 2;
    add(knob, new THREE.CylinderGeometry(0.7, 0.7, 10, 6), std(0x18191c, 0.6), Math.sin(a) * 14.8, 7, Math.cos(a) * 14.8);
  }
  knob.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 9).translate(0, 13.1, -8.5), std(0xf4efe2, 0.5)));

  // the pilot light, at the front, between off and full
  const pilot = new THREE.MeshBasicMaterial({ color: 0x5a2a08 });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(1.7, 16, 8), pilot);
  eye.position.set(0, H, D / 2 - 6);
  group.add(eye);

  // its cord, off to the back of the desk
  const path = new THREE.CatmullRomCurve3([[0, 4, -D / 2 + 2], [2, 3, -D / 2 - 14], [16, 2, -D / 2 - 60], [-8, 2, -D / 2 - 140], [20, 2, -D / 2 - 320]].map((p) => new THREE.Vector3(...p)));
  add(group, new THREE.TubeGeometry(path, 60, 1.9, 8), std(0x2a2520, 0.8), 0, 0, 0);
  group.children.at(-1).raycast = () => {}; // only the box and its knob take the click
  return { group, knob, pilot, ring };
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.1, 0.62], [0.25, 0.27], [0.5, 0.08], [0.75, 0.018], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
