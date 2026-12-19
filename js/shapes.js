// Simple translucent volumes (boxes and cylinders) to rough out the size of
// an enclosure around the parts. Dimensions in mm; the group origin is the
// centre of the bottom face so a shape "sits" where it is placed.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Shape types:
//  box       dims x (width) × y (height) × z (depth)
//  rbox      same, with rounded edges of `radius` mm
//  cylinder  dims.x = diameter, dims.y = height
//  extrude   a 2D side profile (`profile`: [[x, y], …] in any unit, x to the right,
//            y up) stretched to dims.x × dims.y and extruded over dims.z
//            — wedges, sloped desks, anything drawn as a silhouette
export const SHAPE_TYPES = { box: 'boîte', rbox: 'boîte arrondie', cylinder: 'cylindre', extrude: 'profil extrudé' };
export const DESK_PROFILE = [[0, 0], [1, 0], [1, 0.35], [0, 1]]; // a sloped desk, high at the back

export const SHAPE_COLORS = [0x5b9cff, 0xffc857, 0x4cc38a, 0xe2553f, 0xb07cff, 0xe8e6df];
const fr = (x) => Math.round(x).toString();

export function shapeDims(def, scale = { x: 1, y: 1, z: 1 }) {
  return { x: def.dims.x * scale.x, y: def.dims.y * scale.y, z: def.dims.z * scale.z };
}
export function dimsText(def, scale) {
  const d = shapeDims(def, scale);
  return def.type === 'cylinder' ? `⌀ ${fr(d.x)} × h ${fr(d.y)} mm` : `${fr(d.x)} × ${fr(d.z)} × ${fr(d.y)} mm`;
}

function profileGeometry(profile, x, y, z) {
  const xs = profile.map((q) => q[0]), ys = profile.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
  const shape = new THREE.Shape(profile.map(([px, py]) => new THREE.Vector2(((px - x0) / w - 0.5) * x, ((py - y0) / h) * y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: z, bevelEnabled: false });
  geo.translate(0, 0, -z / 2);
  return geo;
}
function shapeGeometry(def) {
  const { x, y, z } = def.dims;
  let geo;
  if (def.type === 'cylinder') geo = new THREE.CylinderGeometry(x / 2, x / 2, y, 48);
  else if (def.type === 'rbox') {
    const r = Math.max(0.1, Math.min(def.radius ?? 4, x / 2 - 0.01, y / 2 - 0.01, z / 2 - 0.01));
    geo = new RoundedBoxGeometry(x, y, z, 4, r);
  } else if (def.type === 'extrude') return profileGeometry(def.profile || DESK_PROFILE, x, y, z);
  else geo = new THREE.BoxGeometry(x, y, z);
  geo.translate(0, y / 2, 0);
  return geo;
}

export function buildShape(def) {
  const g = new THREE.Group();
  // Inside faces first, then outside faces: a single double-sided mesh draws its
  // triangles in a fixed order, so the back faces would pop in front while orbiting.
  // polygonOffset keeps faces that lie flat on the mat (or on a part) from z-fighting.
  const matOpts = {
    color: def.color, transparent: true, opacity: def.opacity, depthWrite: false, roughness: 0.4,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  };
  const mat = new THREE.MeshStandardMaterial({ ...matOpts, side: THREE.FrontSide });
  const backMat = new THREE.MeshStandardMaterial({ ...matOpts, side: THREE.BackSide });
  const edgeMat = new THREE.LineBasicMaterial({ color: def.color });
  const back = new THREE.Mesh(new THREE.BufferGeometry(), backMat);
  back.renderOrder = 1;
  const body = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  body.renderOrder = 2;
  const edges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
  edges.renderOrder = 3;
  g.add(back, body, edges);
  const el = document.createElement('div');
  el.className = 'label shape-dim';
  const lbl = new CSS2DObject(el);
  g.add(lbl);

  function refresh() {
    const { x, y, z } = def.dims;
    const geo = shapeGeometry(def);
    body.geometry.dispose();
    body.geometry = geo;
    back.geometry = geo;
    edges.geometry.dispose();
    // edges a hair larger than the faces so they never coincide with the mat or a part
    const eg = new THREE.EdgesGeometry(geo, 25);
    eg.translate(0, -y / 2, 0);
    eg.scale(1 + 0.6 / x, 1 + 0.6 / y, 1 + 0.6 / z);
    eg.translate(0, y / 2, 0);
    edges.geometry = eg;
    for (const m of [mat, backMat]) { m.color.set(def.color); m.opacity = def.opacity; }
    edgeMat.color.set(def.color);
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
