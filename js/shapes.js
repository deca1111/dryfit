// Simple translucent volumes (boxes and cylinders) to rough out the size of
// an enclosure around the parts. Dimensions in mm; the group origin is the
// centre of the bottom face so a shape "sits" where it is placed.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export const SHAPE_COLORS = [0x5b9cff, 0xffc857, 0x4cc38a, 0xe2553f, 0xb07cff, 0xe8e6df];
const fr = (x) => Math.round(x).toString();

export function shapeDims(def, scale = { x: 1, y: 1, z: 1 }) {
  return { x: def.dims.x * scale.x, y: def.dims.y * scale.y, z: def.dims.z * scale.z };
}
export function dimsText(def, scale) {
  const d = shapeDims(def, scale);
  return def.type === 'cylinder' ? `⌀ ${fr(d.x)} × h ${fr(d.y)} mm` : `${fr(d.x)} × ${fr(d.z)} × ${fr(d.y)} mm`;
}

export function buildShape(def) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: def.color, transparent: true, opacity: def.opacity, depthWrite: false, side: THREE.DoubleSide, roughness: 0.4,
  });
  const edgeMat = new THREE.LineBasicMaterial({ color: def.color });
  const body = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  body.renderOrder = 2;
  const edges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
  g.add(body, edges);
  const el = document.createElement('div');
  el.className = 'label shape-dim';
  const lbl = new CSS2DObject(el);
  g.add(lbl);

  function refresh() {
    const { x, y, z } = def.dims;
    const geo = def.type === 'cylinder'
      ? new THREE.CylinderGeometry(x / 2, x / 2, y, 48)
      : new THREE.BoxGeometry(x, y, z);
    geo.translate(0, y / 2, 0);
    body.geometry.dispose();
    body.geometry = geo;
    edges.geometry.dispose();
    edges.geometry = new THREE.EdgesGeometry(geo, 25);
    mat.color.set(def.color);
    edgeMat.color.set(def.color);
    mat.opacity = def.opacity;
    el.style.borderColor = `#${def.color.toString(16).padStart(6, '0')}`;
    live();
  }
  // label follows a scale drag before it is baked into the dimensions
  function live() {
    el.textContent = `${def.name} · ${dimsText(def, g.scale)}`;
    lbl.position.set(0, def.dims.y + 4, 0);
  }
  // turn the gizmo's scale into real dimensions
  function bake() {
    def.dims = shapeDims(def, g.scale);
    g.scale.set(1, 1, 1);
    refresh();
  }
  refresh();
  return { group: g, anchors: {}, refresh, live, bake };
}
