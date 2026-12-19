// Cube compact : biseau à 60°, deux sous-ensembles.
//   CORPS (imprimé d'une pièce, ouvert en dessous) : l'écran vissé dans le
//   biseau, l'accu vissé au plafond, l'interrupteur
//   dans le flanc gauche, le bouton dans le dessus, le capteur glissé contre les aérations du flanc droit.
//   FOND (plaque vissée par dessous dans 4 bossages d'angle du corps, munis d'inserts M3) : la carte sur ses
//   entretoises, le TP4056 à plat (USB-C dans une encoche du flanc gauche).
// À lancer :  await ink.run('designs/cube-compact.js', { D: 53, H: 52 })
// mm ; x = largeur, y = hauteur, z+ = vers l'avant.
const P = {
  // 53 × 52 : en dessous de 52 mm de haut, l'écran touche les bossages et la fiche
  // de l'écran n'a plus ses 20 mm ; en dessous de 53 de profondeur, le TP4056 à plat touche la carte
  t: 2.5, W: 98, D: 53, H: 52, ang: 60, Ls: 46,
  // carte perforée 3 × 7 cm du commerce : 24 × 10 trous
  board: {
    cols: 24, rows: 10, mm: [70, 30], espMount: 'solder', screenConn: 'dupont', sensorConn: 'solder',
    standoff: { len: 4, side: 'under' }, screenMount: 'screws',
    blocks: { esp: [0, 2], screen: [9, 0], divider: [9, 3], power: [9, 7], button: [12, 7], sensor: [23, 3] },
  },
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

// ---- corps : accu sous le dessus, ouverture vers le bas.
// Le support se visse par le trou de son fond : pile retirée, on passe le
// tournevis par le dessous (le corps est ouvert) et on visse vers le haut dans
// un insert fileté M3 noyé dans un bossage du plafond. Deux nervures l'empêchent de tourner.
const bossTop = 3; // hauteur du bossage sous le plafond
const batTop = ceil - bossTop, batBot = batTop - 19.5, batX = left + 2 + 39.3, batZ = back + 0.5 + 10.5;
ink.set('battery', { p: [batX, batTop, batZ], r: [180, 0, 0] });
ink.shape({ type: 'cylinder', name: 'Bossage plafond (insert M3) · vis du support d’accu', color: PRINT, opacity: 0.7, dims: [7, bossTop, 7], p: [batX, batTop, batZ] });
for (const dx of [-40.3, 40.3]) ink.shape({ type: 'box', name: 'Nervure anti-rotation du support', color: PRINT, opacity: 0.55, dims: [1.6, bossTop + 4, 21], p: [batX + dx, batTop - 4, batZ] });

// ---- corps : capteur glissé dans une glissière moulée sur le flanc droit, sans vis.
// Il entre par le dessous (fond retiré), puces tournées vers les aérations, broches
// en haut ; une butée en haut, le fond l'arrête en bas. Deux rainures de 1,4 mm
// tiennent les bords du PCB (14 × 14) ; les puces restent à 1 mm des fentes.
const sY = floor + 7.3, sZ = back + 16, gx = right - 2; // gx : face puces du PCB
ink.set('sensor', { p: [gx + 1, sY, sZ], r: [-90, 0, 90] });
for (const s of [-1, 1]) {
  const ez = sZ + s * 7; // bord du PCB
  ink.shape({ type: 'box', name: 'Glissière du capteur · joue', color: PRINT, opacity: 0.6, dims: [4.6, 14.6, 1.6], p: [right - 2.3, sY - 7.3, ez + s * 0.8] });
  ink.shape({ type: 'box', name: 'Glissière du capteur · appui', color: PRINT, opacity: 0.6, dims: [2, 14.6, 1.2], p: [right - 1, sY - 7.3, ez - s * 0.6] });
  ink.shape({ type: 'box', name: 'Glissière du capteur · lèvre', color: PRINT, opacity: 0.6, dims: [1.2, 14.6, 1], p: [right - 4, sY - 7.3, ez - s * 0.5] });
}
ink.shape({ type: 'box', name: 'Glissière du capteur · butée haute', color: PRINT, opacity: 0.6, dims: [2, 1.2, 17.2], p: [right - 1, sY + 7.3, sZ] });

// ---- corps : interrupteur (flanc gauche) et bouton (dessus, à droite de l'accu)
ink.set('switch', { p: [left + 15, P.swY, P.swZ], r: [0, 0, 90] });
const topMid = Zf - D + (D - run) / 2;
ink.set('button', { p: [right - P.btnInset, ceil - 11.6, topMid], r: [0, 0, 0] });

// ---- fond : bossages de vis, carte
// (le coin arrière gauche est pris par le TP4056 : ce bossage-là avance le long du flanc gauche,
// hors du passage de la pile)
for (const [x, z] of [[left + 3.5, front - 3.5], [right - 3.5, front - 3.5], [left + 3.5, back + 21.5], [right - 3.5, back + 3.5]]) {
  ink.shape({ type: 'cylinder', name: 'Bossage d’angle du corps (insert M3) · vis du fond', color: PRINT, opacity: 0.55, dims: [7, 9, 7], p: [x, floor, z] });
}
ink.board(P.board);
const bd = ink.board();
const [bw, bdp] = bd.size.split('×').map((v) => parseFloat(v));
ink.set('board', { p: [left + 0.5 + P.boardShift + bw / 2, floor + bd.standoff.len, front - 0.5 - bdp / 2], r: [0, 0, 0] });
// TP4056 à plat dans un logement du fond, au fond à gauche : son USB-C sort par
// une encoche ouverte en bas du flanc gauche, que le fond referme. Fond retiré,
// le dessous du support d'accu est complètement dégagé pour glisser la pile.
const tpZ = back + 0.3 + 8.5;
ink.set('tp', { p: [left + 14.7, floor, tpZ], r: [0, 0, 0] });
ink.shape({ type: 'box', name: 'Logement du TP4056 · butée', color: PRINT, opacity: 0.6, dims: [2, 4, 17], p: [left + 29.8, floor, tpZ] });

// ---- ouvertures
ink.shape({ type: 'box', name: 'Encoche · USB-C de charge (bas du flanc gauche, fermée par le fond)', color: HOLE, opacity: 0.6, dims: [t + 0.6, floor + 2.8 + 3.6, 12], p: [-W / 2 + t / 2, 0, tpZ] });
ink.shape({ type: 'box', name: 'Trou · interrupteur', color: HOLE, opacity: 0.6, dims: [t + 0.6, 13, 8.6], p: [-W / 2 + t / 2, P.swY - 6.5, P.swZ] });
ink.shape({ type: 'cylinder', name: 'Trou · bouton', color: HOLE, opacity: 0.6, dims: [7.5, t + 0.6, 7.5], p: [right - P.btnInset, H - t - 0.3, topMid] });
ink.shape({ type: 'box', name: 'Aérations capteur (fentes)', color: HOLE, opacity: 0.6, dims: [t + 0.6, 6, 10], p: [W / 2 - t / 2, sY - 6.6, sZ] }); // en face des puces, près du bas

// ---- passage de la pile, fond retiré : la pile (Ø 18,5 × 65) monte à la verticale
// dans le support. Volume balayé sur 35 mm de course, comparé à tout ce qui reste dans le corps.
const cellY = batTop - 1.5 - 9.25;
const sweep = ink.shape({ type: 'box', name: 'Passage de la pile (fond retiré)', color: '#ffb020', opacity: 0.35, dims: [66, 19 + 35, 19.5], p: [batX, cellY - 9.75 - 35, batZ] });
const sweepId = ink.state().shapes.find((x) => x.name.startsWith('Passage')).id;
const onPlate = new Set(['board', 'tp']);
const cellBlocked = ink.collisions({ shapes: true, show: false })
  .filter((c) => c.a === sweepId || c.b === sweepId)
  .map((c) => (c.a === sweepId ? c.b : c.a))
  .filter((id) => !onPlate.has(id) && id !== 'battery')
  .map((id) => ink.describe(id).name)
  .filter((n) => !/^(Coque|Logement|Trou|Fen|Aér|Encoche|Nervure)/.test(n));
if (!args.showCell) ink.remove(sweepId);

// ---- vérifications
const coque = ink.state().shapes.find((s) => s.name === 'Coque');
const solid = new Set(ink.state().shapes.filter((s) => !/^(Coque|Trou|Fen|Aér|Encoche)/.test(s.name)).map((s) => s.id));
const bumps = ink.collisions({ shapes: true, show: false })
  .filter((c) => !/^(Coque|Trou|Fen|Aér|Encoche)/.test(c.names[0]) && !/^(Coque|Trou|Fen|Aér|Encoche)/.test(c.names[1]))
  .filter((c) => !(solid.has(c.a) && solid.has(c.b)));
const vol = (W * D * H - 0.5 * run * rise * W) / 1000;
return {
  taille: `${W} × ${D} × ${H} mm (L × P × H) · ${vol.toFixed(0)} cm³`,
  biseau: `${ang}° · pente ${Ls} mm · face avant ${hf.toFixed(1)} mm · dessus ${(D - run).toFixed(1)} mm`,
  collisions: bumps.map((c) => `${c.names.join(' ↔ ')} : ${c.depth} mm`),
  depasse: ink.fits(coque.id).filter((f) => !f.fits).map((f) => f.name),
  pile: cellBlocked.length ? `bloquée par : ${[...new Set(cellBlocked)].join(', ')}` : 'passe librement (fond retiré)',
  routes: ink.route(),
  cables: ink.cables().filter((c) => !c.ok).map((c) => `${c.cable} : ${c.problemes.join(' ; ')}`),
};
