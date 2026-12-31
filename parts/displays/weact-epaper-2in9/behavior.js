// The e-paper panel: 296 × 128 px, three inks (white, black, red). It keeps
// its image without power; a full 3-colour refresh takes ~19 s and flashes.
// The firmware draws a frame with show(draw), draw(ctx, panel) on a canvas;
// every pixel is then snapped to one of the inks.
import * as THREE from 'three';

const W = 296, H = 128;
const INK = { white: [236, 233, 224], black: [24, 24, 26], red: [190, 36, 30] };
const CSS = { white: 'rgb(236,233,224)', black: 'rgb(24,24,26)', red: 'rgb(190,36,30)' };
const REFRESH_S = 19, REFRESH_MA = 8; // 18.9 s measured on the real one; the panel's own current while refreshing
const FLASHES = ['invert', 'black', 'white', 'red', 'white', 'invertNext', 'final'];

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
function fill(ctx, ink) {
  ctx.fillStyle = CSS[ink];
  ctx.fillRect(0, 0, W, H);
}
function quantize(ctx) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    let ink;
    if (r > 120 && r - g > 55 && r - b > 55) ink = INK.red;
    else if ((r + g + b) / 3 < 128) ink = INK.black;
    else ink = INK.white;
    d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2]; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function invert(ctx) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const ink = d[i] < 128 ? INK.white : d[i] - d[i + 1] > 55 ? INK.red : INK.black;
    d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2];
  }
  ctx.putImageData(img, 0, 0);
}

export function create({ sim }) {
  const [canvas, ctx] = makeCanvas();
  const [next, nctx] = makeCanvas();
  fill(ctx, 'white');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  let anim = null;
  const commit = () => { ctx.drawImage(next, 0, 0); texture.needsUpdate = true; };
  const draw = (fn) => {
    fill(nctx, 'white');
    nctx.textAlign = 'left';
    nctx.textBaseline = 'alphabetic';
    fn(nctx, self);
    quantize(nctx);
  };
  const self = {
    W, H,
    ink: CSS,
    canvas,
    texture, // shown on the panel of the 3D model
    refreshS: REFRESH_S,
    refreshMa: REFRESH_MA,
    refreshUntil: -1e9,
    current: (sim, idle) => (!idle && sim.t < self.refreshUntil ? REFRESH_MA : 0),
    nextEvent: () => (self.refreshUntil > sim.t ? self.refreshUntil : Infinity),
    // a new image with a full refresh (flashes, shown slowed down at ≤ 1 min/s)
    show(fn) {
      draw(fn);
      self.refreshUntil = sim.t + REFRESH_S;
      if (sim.speed > 0 && sim.speed <= 60) {
        anim = { start: performance.now(), dur: Math.min(Math.max(REFRESH_S / sim.speed, 1.2), 15) * 1000, step: -1 };
      } else { anim = null; commit(); }
    },
    // an image at once, without a refresh (the picture it came with)
    showNow(fn) { draw(fn); anim = null; commit(); },
    frame(now) {
      if (!anim) return;
      const step = Math.min(FLASHES.length - 1, Math.floor(((now - anim.start) / anim.dur) * FLASHES.length));
      if (step === anim.step) return;
      anim.step = step;
      const f = FLASHES[step];
      if (f === 'final') { anim = null; commit(); return; }
      if (f === 'invert') invert(ctx);
      else if (f === 'invertNext') { ctx.drawImage(next, 0, 0); invert(ctx); }
      else fill(ctx, f);
      texture.needsUpdate = true;
    },
    readouts: () => [{ canvas, caption: `E-paper · ${W} × ${H} px` }],
  };
  return self;
}
