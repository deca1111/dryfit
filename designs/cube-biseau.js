// Cube biseauté : boîte presque cubique (profondeur ≈ hauteur) dont l'arête
// avant-haute est coupée en biseau pour porter l'écran.
// À lancer dans la page :  await ink.run('designs/cube-biseau.js', { ang: 45 })
// mm ; x = largeur, y = hauteur, z+ = vers l'avant.
//
// Logique du rangement (pensée pour les câbles) :
//   - bas avant gauche : la carte, composants vers le haut, sur 4 entretoises
//     vissées dans le fond. L'USB-C de l'ESP arrive contre le flanc gauche :
//     un trou suffit pour le reprogrammer sans ouvrir.
//   - bas arrière : l'accu, ouverture vers la trappe du dos (poids en bas).
//   - flanc gauche : le TP4056 au-dessus de l'accu (USB-C de charge) et
//     l'interrupteur : toute la partie « alimentation » est du même côté.
//   - bas avant droit : le capteur contre le flanc droit, derrière des
//     aérations basses, loin de l'ESP et du chargeur.
//   - dessus : le bouton de réveil.
const P = {
  t: 2.5, W: 100, D: 60, H: 60, ang: 45, Ls: 50, Zf: 30,
  board: { cols: 18, rows: 11, espMount: 'solder', screenConn: 'dupont', sensorConn: 'solder', standoff: { len: 6, side: 'under' } },
  ...args,
};
const { t, W, D, H, ang, Zf } = P;
const rad = (ang * Math.PI) / 180;
// biseau : Ls = longueur de la pente (la carte d'écran fait 40 mm de haut)
const Ls = P.Ls ?? 50, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), hf = H - rise;
const back = Zf - D + t, front = Zf - t, left = -W / 2 + t, right = W / 2 - t, floor = t;

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Coque', color: '#a98bff', opacity: 0.16, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});

// écran : vitre contre l'intérieur du biseau, centré sur la pente
const ny = Math.cos(rad), nz = Math.sin(rad);
const gz = Zf - run / 2 - nz * (t + 0.3), gy = hf + rise / 2 - ny * (t + 0.3);
ink.set('screen', { p: [P.screenX ?? 0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0] });

// carte
ink.board(P.board);
const bd = ink.board();
const [bw, bdp] = bd.size.split('×').map((v) => parseFloat(v));
const so = bd.standoff.len;
ink.set('board', { p: [left + 0.5 + bw / 2, floor + so, front - 0.5 - bdp / 2], r: [0, 0, 0] });

// accu en bas au fond, décalé à droite pour laisser le coin gauche
ink.set('battery', { p: [right - 3 - 39.3, floor + 0.5 + 10.5, back + 0.5 + 19.5], r: [-90, 0, 0] });
// TP4056 au-dessus de l'accu, USB-C dans le flanc gauche
ink.set('tp', { p: [left + 14.7, floor + 0.5 + 21 + 2, back + 0.5 + 8.5], r: [0, 0, 0] });
// interrupteur dans le flanc gauche, entre la carte et le chargeur
ink.set('switch', { p: [left + 15, P.swY ?? 30, P.swZ ?? (back + 30)], r: [0, 0, 90] });
// capteur contre le flanc droit, en bas devant
ink.set('sensor', { p: [right - 0.5, floor + 9, front - 12], r: [0, 0, 90] });
// bouton au milieu du dessus plat
ink.set('button', { p: [P.btnX ?? -30, H - t - 11.6, Zf - D + (D - run) / 2], r: [0, 0, 0] });

const coque = ink.state().shapes[0];
return {
  taille: `${W} × ${D} × ${H} mm (L × P × H)`,
  biseau: `${ang}° · ${Ls.toFixed(0)} mm de pente · face avant ${hf.toFixed(0)} mm · dessus ${(D - run).toFixed(0)} mm`,
  collisions: ink.collisions({ show: false }).map((c) => `${c.names.join(' ↔ ')} : ${c.depth} mm`),
  depasse: ink.fits(coque.id).filter((f) => !f.fits).map((f) => f.name),
  routes: ink.route(),
  cables: ink.cables().filter((c) => !c.ok).map((c) => `${c.cable} : ${c.problemes.join(' ; ')}`),
};
