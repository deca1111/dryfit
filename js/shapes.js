// Simple translucent volumes (boxes and cylinders) to rough out the size of
// an enclosure around the parts. Dimensions in mm; the group origin is the
// centre of the bottom face so a shape "sits" where it is placed.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tr, mark } from './i18n.js';

// Shape types:
//  box       dims x (width) × y (height) × z (depth)
//  rbox      same, with rounded edges of `radius` mm
//  cylinder  dims.x = diameter, dims.y = height
//  extrude   a 2D side profile (`profile`: [[x, y], …] in any unit, x to the right,
//            y up) stretched to dims.x × dims.y and extruded over dims.z
//            — wedges, sloped desks, anything drawn as a silhouette
export const SHAPE_TYPES = { box: mark('box'), rbox: mark('rounded box'), cylinder: mark('cylinder'), extrude: mark('extruded profile') };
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

// the profile scaled to the shape's dimensions: x centred, y from 0, in mm
export function profilePoints(def) {
  const pr = def.profile || DESK_PROFILE, { x, y } = def.dims;
  const xs = pr.map((q) => q[0]), ys = pr.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
  return pr.map(([px, py]) => [((px - x0) / w - 0.5) * x, ((py - y0) / h) * y]);
}
// move every edge of a convex polygon inwards by d (for the inside of a shell)
export function insetPolygon(pts, d) {
  const n = pts.length;
  const area = pts.reduce((s, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % n]; return s + ax * by - bx * ay; }, 0);
  const sgn = area > 0 ? 1 : -1;
  const lines = pts.map(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % n];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / len) * sgn, ny = ((bx - ax) / len) * sgn; // inward normal
    return [ax + nx * d, ay + ny * d, bx - ax, by - ay];
  });
  return lines.map((L, i) => {
    const P = lines[(i + n - 1) % n];
    const den = P[2] * L[3] - P[3] * L[2];
    if (Math.abs(den) < 1e-9) return [L[0], L[1]];
    const t = ((L[0] - P[0]) * L[3] - (L[1] - P[1]) * L[2]) / den;
    return [P[0] + t * P[2], P[1] + t * P[3]];
  });
}
function extrudePts(pts, z) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: z, bevelEnabled: false });
  geo.translate(0, 0, -z / 2);
  return geo;
}
// the empty space inside a shell of `wall` mm (null if the walls fill it)
function innerGeometry(def) {
  const w = def.wall, { x, y, z } = def.dims;
  if (!(w > 0) || x <= 2 * w || y <= 2 * w || (def.type !== 'cylinder' && z <= 2 * w)) return null;
  let geo;
  if (def.type === 'cylinder') geo = new THREE.CylinderGeometry(x / 2 - w, x / 2 - w, y - 2 * w, 48);
  else if (def.type === 'rbox') geo = new RoundedBoxGeometry(x - 2 * w, y - 2 * w, z - 2 * w, 4, Math.max(0.1, Math.min((def.radius ?? 4) - w, (x - 2 * w) / 2 - 0.01, (y - 2 * w) / 2 - 0.01, (z - 2 * w) / 2 - 0.01)));
  else if (def.type === 'extrude') return extrudePts(insetPolygon(profilePoints(def), w), z - 2 * w);
  else geo = new THREE.BoxGeometry(x - 2 * w, y - 2 * w, z - 2 * w);
  geo.translate(0, y / 2, 0);
  return geo;
}
function shapeGeometry(def) {
  const { x, y, z } = def.dims;
  let geo;
  if (def.type === 'cylinder') geo = new THREE.CylinderGeometry(x / 2, x / 2, y, 48);
  else if (def.type === 'rbox') {
    const r = Math.max(0.1, Math.min(def.radius ?? 4, x / 2 - 0.01, y / 2 - 0.01, z / 2 - 0.01));
    geo = new RoundedBoxGeometry(x, y, z, 4, r);
  } else if (def.type === 'extrude') return extrudePts(profilePoints(def), z);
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
  // inside of the shell (when the shape has a wall thickness)
  const innerMat = new THREE.MeshStandardMaterial({ color: def.color, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.BackSide, roughness: 0.6 });
  const inner = new THREE.Mesh(new THREE.BufferGeometry(), innerMat);
  inner.renderOrder = 1;
  const innerEdges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: def.color, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.7 }));
  g.add(back, inner, innerEdges, body, edges);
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
    const ig = innerGeometry(def);
    inner.geometry.dispose();
    innerEdges.geometry.dispose();
    inner.visible = innerEdges.visible = !!ig;
    inner.geometry = ig || new THREE.BufferGeometry();
    innerEdges.geometry = ig ? new THREE.EdgesGeometry(ig, 25) : new THREE.BufferGeometry();
    if (ig) innerEdges.computeLineDistances();
    innerMat.color.set(def.color);
    innerEdges.material.color.set(def.color);
    for (const m of [mat, backMat]) { m.color.set(def.color); m.opacity = def.opacity; }
    edgeMat.color.set(def.color);
    el.style.borderColor = `#${def.color.toString(16).padStart(6, '0')}`;
    live();
  }
  // label follows a scale drag before it is baked into the dimensions
  function live() {
    el.textContent = `${def.name} · ${dimsText(def, g.scale)}${def.wall > 0 ? ` · ${tr('wall {n} mm', { n: def.wall })}` : ''}`;
    lbl.position.set(0, def.dims.y + 4, 0);
  }
  // turn the gizmo's scale into real dimensions
  function bake() {
    def.dims = shapeDims(def, g.scale);
    g.scale.set(1, 1, 1);
    refresh();
  }
  refresh();
  // selected: its edges light up and show through the other volumes
  function setSelected(on) {
    edgeMat.color.set(on ? 0xffffff : def.color);
    edgeMat.depthTest = !on;
    edgeMat.transparent = on;
    edgeMat.opacity = on ? 0.95 : 1;
    edges.renderOrder = on ? 10 : 3;
    mat.emissive.set(on ? def.color : 0x000000);
    mat.emissiveIntensity = on ? 0.35 : 0;
    edgeMat.needsUpdate = true;
  }
  return { group: g, anchors: {}, tag: el, refresh, live, bake, setSelected };
}
