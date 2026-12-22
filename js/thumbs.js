// Part thumbnails: every part drawn with the same camera, light and scale, so
// the pictures keep the parts' real sizes relative to each other.
//
//   const t = await thumbnail(lib, id)   // {url, w, h, mm: [x, y, z], fresh}
//   renderThumb(lib, id, params?) → {url (PNG data URL), w, h, mm}; renderGroup(group): the same
//   partSize(lib, id) → [x, y, z] in mm
//
// An image is THUMB_PX_PER_MM pixels per millimetre; pages show it at their own
// scale (the home screen at 3 px/mm, i.e. 1 cm = 30 px, the size of a square
// of its cutting mat). parts/<id>/thumb.png is the committed copy; a missing
// one is drawn here (and written by dryfit.py when it runs).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const THUMB_PX_PER_MM = 6;
// a 3/4 view from the front right, above: the same for every part
const VIEW = new THREE.Vector3(0.9, 1.1, 1.5).normalize();

// a few parts cannot be built without parameters
function thumbParams(lib, id) {
  if (lib.meta(id).category === 'prototyping') return { layout: { cols: 18, rows: 12, items: {} }, items: {}, nets: [] };
  return {};
}

export function partSize(lib, id) {
  const { group } = lib.build(id, thumbParams(lib, id));
  group.updateMatrixWorld(true);
  const s = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  return [s.x, s.y, s.z].map((v) => Math.round(v * 10) / 10);
}

let ctx = null;
function context() {
  if (ctx) return ctx;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x30343a, 0.7));
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
  sun.position.set(-0.6, 1.4, 0.9);
  scene.add(sun);
  ctx = { renderer, scene, camera: new THREE.OrthographicCamera() };
  return ctx;
}

export const renderThumb = (lib, id, params) => renderGroup(lib.build(id, { ...thumbParams(lib, id), ...params }).group);

// any group, with the same camera and scale (the build guide: a cut header, wires)
export function renderGroup(group) {
  const { renderer, scene, camera } = context();
  scene.add(group);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length();
  camera.position.copy(centre).addScaledVector(VIEW, radius * 2 + 10);
  camera.up.set(0, 1, 0);
  camera.lookAt(centre);
  camera.updateMatrixWorld(true);
  // the box's corners seen by the camera give the picture's extent
  const inv = camera.matrixWorldInverse;
  const lo = new THREE.Vector2(Infinity, Infinity), hi = new THREE.Vector2(-Infinity, -Infinity);
  const v = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
        .applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      lo.min(new THREE.Vector2(v.x, v.y));
      hi.max(new THREE.Vector2(v.x, v.y));
    }
  });
  const pad = 2; // mm around the part
  lo.subScalar(pad); hi.addScalar(pad);
  Object.assign(camera, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: 0.1, far: radius * 5 + 20 });
  camera.updateProjectionMatrix();
  const w = Math.ceil((hi.x - lo.x) * THUMB_PX_PER_MM), h = Math.ceil((hi.y - lo.y) * THUMB_PX_PER_MM);
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(group);
  group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  const s = box.getSize(new THREE.Vector3());
  return { url, w, h, mm: [s.x, s.y, s.z].map((x) => Math.round(x * 10) / 10) };
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

// the committed picture when there is one, else a fresh drawing (saved through
// save(id, url) when given)
export async function thumbnail(lib, id, { save } = {}) {
  if (lib.meta(id).standin) return { ...renderThumb(lib, id), fresh: false }; // of one project: nothing to keep
  try {
    const img = await loadImage(`parts/${id}/thumb.png`);
    return { url: img.src, w: img.naturalWidth, h: img.naturalHeight, mm: partSize(lib, id), fresh: false };
  } catch {
    const t = renderThumb(lib, id);
    if (save) await save(id, t.url).catch(() => {});
    return { ...t, fresh: true };
  }
}
