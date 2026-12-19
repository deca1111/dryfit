// Cube compact : biseau à 60°, deux sous-ensembles.
//   CORPS (imprimé d'une pièce, ouvert en dessous) : l'écran vissé dans le
//   biseau, l'accu et le TP4056 dans un berceau sous le dessus, l'interrupteur
//   dans le flanc gauche, le bouton dans le dessus.
//   FOND (plaque vissée dans 4 bossages du corps) : la carte sur ses
//   entretoises et le capteur dans sa fente, contre les aérations du flanc droit.
// À lancer :  await ink.run('designs/cube-compact.js', { D: 50, H: 52 })
// mm ; x = largeur, y = hauteur, z+ = vers l'avant.
const P = {
  // 50 × 52 : en dessous de 52 mm de haut, l'écran touche les bossages et la fiche
  // de l'écran n'a plus ses 20 mm ; en dessous de 50 de profondeur, l'accu touche le dos de l'écran
  t: 2.5, W: 98, D: 50, H: 52, ang: 60, Ls: 46,
  board: { cols: 18, rows: 11, espMount: 'solder', screenConn: 'dupont', sensorConn: 'solder', standoff: { len: 4, side: 'under' }, screenMount: 'screws' },
  boardShift: 8.5, swY: 24, swZ: 4, btnInset: 5.5,
  ...args,
};
const { t, W, D, H, ang, Ls } = P;
const Zf = D / 2;
const rad = (ang * Math.PI) / 180, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), hf = H - rise;
const back = Zf - D + t, front = Zf - t, left = -W / 2 + t, right = W / 2 - t, floor = t, ceil = H - t;
const PRINT = '#c9b6ff', HOLE = '#ff6b5e';

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Coque', color: '#a98bff', opacity: 0.14, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});

// ---- corps : écran
const ny = Math.cos(rad), nz = Math.sin(rad);
const mz = Zf - run / 2, my = hf + rise / 2; // milieu de la pente (extérieur)
const gz = mz - nz * (t + 0.3), gy = my - ny * (t + 0.3);
ink.set('screen', { p: [0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0] });
// fenêtre : zone d'affichage (66,9 × 29,1, décalée de 3,5 mm vers la gauche sur la carte) + 1,5 mm de marge
ink.shape({ type: 'box', name: 'Fenêtre écran', color: HOLE, opacity: 0.5, dims: [70, t + 0.6, 32], p: [-3.5, my - ny * (t + 0.3), mz - nz * (t + 0.3)], r: [ang, 0, 0] }); // base sur la face intérieure, épaisseur vers l'extérieur

// ---- corps : accu sous le dessus, ouverture vers le bas, TP4056 dans le berceau dessous
const batTop = ceil - 0.5, batBot = batTop - 19.5, batX = left + 2 + 39.3, batZ = back + 0.5 + 10.5;
ink.set('battery', { p: [batX, batTop, batZ], r: [180, 0, 0] });
const tpY = batBot - 1.6 - 0.3 - 4.4; // TP posé sous l'étagère, composants vers le bas
ink.set('tp', { p: [left + 14.7, tpY, back + 0.5 + 8.5], r: [0, 0, 0] });
ink.shape({ type: 'box', name: 'Berceau · étagère du TP4056', color: PRINT, opacity: 0.55, dims: [80, 1.6, 21], p: [batX, batBot - 0.3 - 1.6, batZ] });
ink.shape({ type: 'box', name: 'Berceau · joue droite', color: PRINT, opacity: 0.55, dims: [1.6, ceil - (batBot - 1.9), 21], p: [batX + 40.1, batBot - 1.9, batZ] });

// ---- corps : interrupteur (flanc gauche) et bouton (dessus, à droite de l'accu)
ink.set('switch', { p: [left + 15, P.swY, P.swZ], r: [0, 0, 90] });
const topMid = Zf - D + (D - run) / 2;
ink.set('button', { p: [right - P.btnInset, ceil - 11.6, topMid], r: [0, 0, 0] });

// ---- fond : bossages de vis, carte, capteur
for (const [x, z] of [[left + 3.5, front - 3.5], [right - 3.5, front - 3.5], [left + 3.5, back + 3.5], [right - 3.5, back + 3.5]]) {
  ink.shape({ type: 'cylinder', name: 'Bossage vis du fond', color: PRINT, opacity: 0.55, dims: [7, 9, 7], p: [x, floor, z] });
}
ink.board(P.board);
const bd = ink.board();
const [bw, bdp] = bd.size.split('×').map((v) => parseFloat(v));
ink.set('board', { p: [left + 0.5 + P.boardShift + bw / 2, floor + bd.standoff.len, front - 0.5 - bdp / 2], r: [0, 0, 0] });
ink.set('sensor', { p: [right - 1, floor + 3 + 8, front - 18], r: [0, 0, 90] }); // posé sur son support
ink.shape({ type: 'box', name: 'Support capteur (fente)', color: PRINT, opacity: 0.55, dims: [5, 3, 14], p: [right - 4.5, floor, front - 18] });

// ---- ouvertures
ink.shape({ type: 'box', name: 'Trou · USB-C de charge', color: HOLE, opacity: 0.6, dims: [t + 0.6, 7, 12], p: [-W / 2 + t / 2, tpY + 2.8 - 3.5, back + 0.5 + 8.5] });
ink.shape({ type: 'box', name: 'Trou · interrupteur', color: HOLE, opacity: 0.6, dims: [t + 0.6, 13, 8.6], p: [-W / 2 + t / 2, P.swY - 6.5, P.swZ] });
ink.shape({ type: 'cylinder', name: 'Trou · bouton', color: HOLE, opacity: 0.6, dims: [7.5, t + 0.6, 7.5], p: [right - P.btnInset, H - t - 0.3, topMid] });
ink.shape({ type: 'box', name: 'Aérations capteur (fentes)', color: HOLE, opacity: 0.6, dims: [t + 0.6, 12, 16], p: [W / 2 - t / 2, floor + 3, front - 18] });

// ---- vérifications
const coque = ink.state().shapes.find((s) => s.name === 'Coque');
const solid = new Set(ink.state().shapes.filter((s) => !/^(Coque|Trou|Fen|Aér)/.test(s.name)).map((s) => s.id));
const bumps = ink.collisions({ shapes: true, show: false })
  .filter((c) => !/^(Coque|Trou|Fen|Aér)/.test(c.names[0]) && !/^(Coque|Trou|Fen|Aér)/.test(c.names[1]))
  .filter((c) => !(solid.has(c.a) && solid.has(c.b)));
const vol = (W * D * H - 0.5 * run * rise * W) / 1000;
return {
  taille: `${W} × ${D} × ${H} mm (L × P × H) · ${vol.toFixed(0)} cm³`,
  biseau: `${ang}° · pente ${Ls} mm · face avant ${hf.toFixed(1)} mm · dessus ${(D - run).toFixed(1)} mm`,
  collisions: bumps.map((c) => `${c.names.join(' ↔ ')} : ${c.depth} mm`),
  depasse: ink.fits(coque.id).filter((f) => !f.fits).map((f) => f.name),
  routes: ink.route(),
  cables: ink.cables().filter((c) => !c.ok).map((c) => `${c.cable} : ${c.problemes.join(' ; ')}`),
};
