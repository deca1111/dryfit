// Pupitre : boîtier en pupitre d'après le croquis de Léo (face, côté, arrière).
// À lancer dans la page :  await ink.run('designs/pupitre.js', { D: 40 })
// Tous les paramètres sont en mm ; x = largeur, y = hauteur, z+ = vers l'avant.
//
//   t     paroi                     W   largeur (carte d'écran 92 mm + jeu)
//   ang   pente de la face (° / horizontale)   Ls  longueur de la pente
//   hf    hauteur de la partie verticale avant   D   profondeur totale
//   Zf    position de la face avant              batY hauteur du centre de l'accu
const P = { t: 2.5, W: 100, ang: 60, Ls: 48, hf: 20, Zf: 25, D: 40, batY: 28, boardX: 8, ...args };
const { t, W, ang, Ls, hf, Zf, D } = P;
const rad = (ang * Math.PI) / 180, rise = Ls * Math.sin(rad), run = Ls * Math.cos(rad), H = hf + rise;
const back = Zf - D + t; // face intérieure du dos

ink.clearShapes();
ink.shape({
  type: 'extrude', name: 'Coque', color: '#a98bff', opacity: 0.16, wall: t,
  profile: [[Zf, 0], [Zf, hf], [Zf - run, H], [Zf - D, H], [Zf - D, 0]],
  dims: [D, H, W], p: [0, 0, Zf - D / 2], r: [0, -90, 0],
});
// écran : vitre contre l'intérieur de la pente, au milieu de la pente
const ny = Math.cos(rad), nz = Math.sin(rad);
const gz = Zf - run / 2 - nz * (t + 0.3), gy = hf + rise / 2 - ny * (t + 0.3);
ink.set('screen', { p: [0, gy - ny * 8.2, gz - nz * 8.2], r: [ang, 0, 0] });
// accu derrière l'écran, ouverture du support vers la trappe du dos
ink.set('battery', { p: [0, P.batY, back + 0.5 + 19.5], r: [-90, 0, 0] });
// carte en bas, composants vers le fond vissé (USB-C de l'ESP accessible en l'ouvrant)
ink.set('board', { p: [P.boardX, 14, Zf - 18], r: [180, 0, 0] });
// flanc gauche : USB-C du TP4056 (bas, arrière) et interrupteur (bas, avant)
ink.set('tp', { p: [-W / 2 + t + 15.1, 3, back + 9], r: [0, 0, 0] });
ink.set('switch', { p: [-W / 2 + t + 15, 10, Zf - t - 8], r: [0, 0, 90] });
// flanc droit : capteur derrière des aérations, loin du chargeur
ink.set('sensor', { p: [W / 2 - t - 0.5, 12, back + 12], r: [0, 0, 90] });
// dessus : bouton de réveil, au milieu du dessus plat
ink.set('button', { p: [-30, H - t - 11.6, Zf - D / 2 - run / 2], r: [0, 0, 0] });

const coque = ink.state().shapes[0];
return {
  taille: `${W} × ${D} × ${H.toFixed(1)} mm (L × P × H)`,
  collisions: ink.collisions({ show: false }).map((c) => `${c.names.join(' ↔ ')} : ${c.depth} mm`),
  depasse: ink.fits(coque.id).filter((f) => !f.fits).map((f) => f.name),
};
