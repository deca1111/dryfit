// Shared helpers for part models: materials and primitives.
// Unit: 1 scene unit = 1 mm, Y up. A model is built from simple primitives
// (one mesh each), so that collisions, which test one oriented box per mesh,
// follow the shape you see.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE };
export const PITCH = 2.54;

export const std = (color, o = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });

export const MAT = {
  pcbBlack: std(0x17191c, { roughness: 0.45 }),
  pcbBlue: std(0x1f55a8, { roughness: 0.4 }),
  pcbPurple: std(0x5b2c8f, { roughness: 0.4 }),
  gold: std(0xd9b04e, { metalness: 1, roughness: 0.3 }),
  silver: std(0xd2d5d8, { metalness: 1, roughness: 0.22 }),
  tin: std(0xc3c7cb, { metalness: 0.9, roughness: 0.35 }),
  brass: std(0xc9a24a, { metalness: 1, roughness: 0.35 }),
  plastic: std(0x18181a, { roughness: 0.6 }),
  holder: std(0x121214, { roughness: 0.7 }),
  chip: std(0x232427, { roughness: 0.35 }),
  hole: std(0x070708, { roughness: 1 }),
  white: std(0xf3f3ef, { roughness: 0.3 }),
  grey: std(0x8a8d91, { roughness: 0.5 }),
  ceramic: std(0xe8e6df, { roughness: 0.5 }),
  beige: std(0xeee3c9, { roughness: 0.6 }),
  kapton: std(0xc9861c, { roughness: 0.35, metalness: 0.2 }),
  glass: std(0xf5f5f1, { roughness: 0.12 }),
  redCap: std(0xc8261c, { roughness: 0.35 }),
  resistor: std(0xd8c49c, { roughness: 0.5 }),
  capDisc: std(0xd9a03a, { roughness: 0.45 }),
};

export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
export const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
export const rbox = (w, h, d, r, mat, x, y, z) =>
  mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat, x, y, z);
export const cyl = (r, h, mat, x, y, z, seg = 24) =>
  mesh(new THREE.CylinderGeometry(r, r, h, seg), mat, x, y, z);

// A wire attachment point: local position and the direction the wire leaves in.
export const anchor = (x, y, z, dx, dy, dz) => ({
  p: new THREE.Vector3(x, y, z),
  d: new THREE.Vector3(dx, dy, dz).normalize(),
});

// An LED material: its emissiveIntensity is driven by the simulation.
export const led = (color) =>
  new THREE.MeshStandardMaterial({ color: 0x333333, emissive: color, emissiveIntensity: 0, roughness: 0.3 });

// A dome of solder on a pad (or under a board, with down = true).
export function solderBlob(x, y, z, down = false, mat = MAT.tin) {
  const geo = new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const m = mesh(geo, mat, x, y, z);
  if (down) m.rotation.x = Math.PI;
  return m;
}

// Flat text decal (silkscreen, labels). w/h in mm, size = font height in mm.
export function textPlane(lines, w, h, { size = 1.6, color = '#ffffff', weight = 'bold' } = {}) {
  const s = 24;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * s);
  c.height = Math.ceil(h * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size * s}px system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = size * s * 1.25;
  const y0 = c.height / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, y0 + i * lh));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}
