// A bedside alarm clock on the desk, beside the mat: its red 7-segment display
// shows the time of the simulation (the real time in a project without one).
// Decoration only: not a part, not counted in the measures; shown or hidden
// with the other objects on the desk.
//
//   const clock = deskClock(maxAnisotropy);  scene.add(clock.group);
//   clock.update(date, ticking)  // every frame; redraws when the display changes
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 84, H = 44, D = 36; // mm, a travel alarm clock

export function deskClock(anisotropy = 4) {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.5, metalness: 0.1 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 9), shell);
  body.position.y = H / 2;
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  // the snooze bar on top, the red of a push button
  const snooze = new THREE.Mesh(new RoundedBoxGeometry(W * 0.5, 5, 12, 3, 2.4),
    new THREE.MeshStandardMaterial({ color: 0xc8261c, roughness: 0.35 }));
  snooze.position.set(0, H + 1.5, -4);
  snooze.castShadow = true;
  g.add(snooze);
  // two rubber feet
  for (const x of [-W / 2 + 13, W / 2 - 13]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(10, 3, D - 10), new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.9 }));
    foot.position.set(x, 1.5, 0);
    g.add(foot);
  }
  body.position.y += 3;
  snooze.position.y += 3;

  // the display: a canvas behind smoked glass
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W - 16, (W - 16) * 0.4),
    new THREE.MeshBasicMaterial({ map: tex }));
  screen.position.set(0, 3 + H / 2 + 1, D / 2 + 0.3);
  g.add(screen);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 11, (W - 16) * 0.4 + 5),
    new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18 }));
  glass.position.set(0, screen.position.y, D / 2 + 0.6);
  g.add(glass);

  let shown = '', fontReady = false;
  document.fonts?.load('700 100px DSEG7').then(() => { fontReady = true; shown = ''; }, () => {});

  function draw(hhmm, ss, colon) {
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = '#140606';
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    const font = fontReady ? 'DSEG7' : 'monospace';
    const big = (t, alpha, glow) => {
      ctx.font = `700 124px ${font}`;
      ctx.fillStyle = `rgba(255, 64, 40, ${alpha})`;
      ctx.shadowColor = glow ? 'rgba(255, 60, 30, 0.85)' : 'transparent';
      ctx.shadowBlur = glow ? 22 : 0;
      ctx.fillText(t, 480, 192);
    };
    big('88:88', 0.07, false); // the segments that are off
    big(colon ? hhmm : hhmm.replace(':', ' '), 1, true);
    ctx.font = `700 58px ${font}`;
    ctx.fillStyle = 'rgba(255, 64, 40, 0.07)';
    ctx.shadowBlur = 0;
    ctx.fillText('88', 612, 192);
    ctx.fillStyle = 'rgba(255, 64, 40, 0.95)';
    ctx.shadowColor = 'rgba(255, 60, 30, 0.8)';
    ctx.shadowBlur = 14;
    ctx.fillText(ss, 612, 192);
    ctx.shadowBlur = 0;
    tex.needsUpdate = true;
  }

  return {
    group: g,
    // the time to show; ticking: the colon blinks (the clock is running)
    update(date, ticking) {
      const p = (n) => String(n).padStart(2, '0');
      const hhmm = `${p(date.getHours())}:${p(date.getMinutes())}`, ss = p(date.getSeconds());
      const colon = !ticking || performance.now() % 1000 < 500;
      const key = `${hhmm}${ss}${colon}${fontReady}`;
      if (key === shown) return;
      shown = key;
      draw(hhmm, ss, colon);
    },
  };
}
