// The 16×2 LCD: white dots on a blue backlight. The firmware stub writes its two lines:
//   sim.parts.lcd.show('NEUTRE     7.8V', 'choisir MAN/AUTO')   16 characters each
//   sim.parts.lcd.backlight(false)   the text can hardly be read then, as on the real one
// It is dark when nothing is powered (lamp.js), and its text comes back with the power.
import * as THREE from 'three';
import { powered } from '../lamp.js';
import { COLS, glyphs } from './font.js';

// the glass, 64.5 × 16 mm, and its characters (model.js)
const MM = 20, W = 64.5 * MM, H = 16 * MM;
const DOT_X = (2.95 * MM) / 5, DOT_Y = (5.55 * MM) / 8, GAP = 1.6;
const cellX = (c) => W / 2 + ((c - 7.5) * 3.55 - 2.95 / 2) * MM, cellY = (r) => H / 2 + ((r - 0.5) * 5.95 - 5.55 / 2) * MM;
const LOOKS = {
  off: { glass: '#1b1f5e', cell: '#262b74', dot: '#262b74' },
  dim: { glass: '#1b1f5e', cell: '#262b74', dot: '#3f4690' }, // written, without its backlight
  lit: { glass: '#0f22c4', cell: '#162cd6', dot: '#f2f6ff' },
};

export function create({ sim }) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let lines = ['', ''], light = true, shown = '';

  function draw(look) {
    const k = LOOKS[look];
    ctx.fillStyle = k.glass;
    ctx.fillRect(0, 0, W, H);
    lines.forEach((line, r) => glyphs(line).forEach((cols, c) => {
      const x = cellX(c), y = cellY(r);
      ctx.fillStyle = k.cell;
      ctx.fillRect(x, y, DOT_X * 5, DOT_Y * 8);
      ctx.fillStyle = k.dot;
      cols.forEach((dots, i) => {
        for (let j = 0; j < 7; j++) if (dots >> j & 1) ctx.fillRect(x + i * DOT_X + GAP / 2, y + j * DOT_Y + GAP / 2, DOT_X - GAP, DOT_Y - GAP);
      });
    }));
    texture.needsUpdate = true;
  }

  const self = {
    canvas,
    texture, // shown on the glass of the 3D model
    get lines() { return [...lines]; },
    get lit() { return light && powered(sim); },
    show(a, b) { lines = [a, b].map((t) => String(t ?? '').slice(0, COLS)); },
    backlight(on) { light = !!on; },
    frame() {
      const look = !powered(sim) ? 'off' : light ? 'lit' : 'dim', key = [look, ...lines].join('\n');
      if (key === shown) return;
      shown = key;
      draw(look);
    },
    readouts: () => (powered(sim) ? [{ label: 'Line 1', text: lines[0] }, { label: 'Line 2', text: lines[1] }] : [{ label: 'Display', text: 'off' }]),
  };
  self.frame();
  return self;
}
