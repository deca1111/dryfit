// E-paper frames drawn at the panel's native 296x128 resolution, then every
// pixel is snapped to one of the three inks (white, black, red).
export const W = 296, H = 128;
const INK = { white: [236, 233, 224], black: [24, 24, 26], red: [190, 36, 30] };
const CSS = { white: 'rgb(236,233,224)', black: 'rgb(24,24,26)', red: 'rgb(190,36,30)' };
const FONT = 'system-ui, "Segoe UI", Arial, sans-serif';
const DAYS = ['DIM.', 'LUN.', 'MAR.', 'MER.', 'JEU.', 'VEN.', 'SAM.'];
const MONTHS = ['JANV.', 'FÉVR.', 'MARS', 'AVR.', 'MAI', 'JUIN', 'JUIL.', 'AOÛT', 'SEPT.', 'OCT.', 'NOV.', 'DÉC.'];

const fmt = (x, d = 1) => x.toFixed(d).replace('.', ',');

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

export function createEpaper() {
  const [canvas, ctx] = makeCanvas();
  const [next, nctx] = makeCanvas();
  fill(ctx, 'white');
  ctx.fillStyle = CSS.black;
  ctx.font = `bold 22px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('inkstation', W / 2, H / 2);
  ctx.textAlign = 'left';
  quantize(ctx);

  return {
    canvas,
    prepare(view) { drawFrame(nctx, view); },
    commit() { ctx.drawImage(next, 0, 0); },
    flash(kind) {
      if (kind === 'invert') invert(ctx);
      else if (kind === 'invertNext') { ctx.drawImage(next, 0, 0); invert(ctx); }
      else fill(ctx, kind);
    },
  };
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

function battery(ctx, x, y, bars, red) {
  ctx.fillStyle = red ? CSS.red : CSS.black;
  ctx.fillRect(x, y, 26, 12);
  ctx.fillRect(x + 26, y + 3, 3, 6);
  ctx.fillStyle = CSS.white;
  ctx.fillRect(x + 2, y + 2, 22, 8);
  ctx.fillStyle = CSS.black;
  for (let k = 0; k < bars; k++) ctx.fillRect(x + 3 + k * 5.25, y + 3, 4, 6);
}

function drop(ctx, x, y) {
  ctx.fillStyle = CSS.black;
  ctx.beginPath();
  ctx.moveTo(x, y - 9);
  ctx.bezierCurveTo(x + 7, y - 1, x + 6, y + 6, x, y + 6);
  ctx.bezierCurveTo(x - 6, y + 6, x - 7, y - 1, x, y - 9);
  ctx.fill();
}

function arrow(ctx, x, y, trend) {
  ctx.fillStyle = trend === 0 ? CSS.black : CSS.red;
  ctx.beginPath();
  if (trend > 0) { ctx.moveTo(x, y - 8); ctx.lineTo(x + 6, y); ctx.lineTo(x - 6, y); }
  else if (trend < 0) { ctx.moveTo(x, y); ctx.lineTo(x + 6, y - 8); ctx.lineTo(x - 6, y - 8); }
  else { ctx.moveTo(x + 7, y - 4); ctx.lineTo(x - 2, y - 9); ctx.lineTo(x - 2, y + 1); }
  ctx.fill();
}

export function drawFrame(ctx, v) {
  fill(ctx, 'white');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  if (v.mode === 'empty') {
    ctx.fillStyle = CSS.red;
    ctx.fillRect(40, 30, 64, 34);
    ctx.fillRect(104, 40, 7, 14);
    ctx.fillStyle = CSS.white;
    ctx.fillRect(45, 35, 54, 24);
    ctx.fillStyle = CSS.red;
    ctx.save();
    ctx.translate(72, 47);
    ctx.rotate(0.6);
    ctx.fillRect(-2, -18, 4, 36);
    ctx.restore();
    ctx.fillStyle = CSS.black;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('BATTERIE', 128, 48);
    ctx.fillText('VIDE', 128, 70);
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText('Rechargez via USB-C', 40, 104);
    quantize(ctx);
    return;
  }

  const d = new Date(v.t * 1000);
  ctx.fillStyle = CSS.black;
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText(`${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, 6, 14);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  ctx.textAlign = 'right';
  ctx.fillText(hhmm, 254, 14);
  ctx.textAlign = 'left';
  battery(ctx, 262, 4, v.bars, v.mode === 'low');
  ctx.fillRect(0, 20, W, 2);

  // temperature, as big as it fits
  const tStr = fmt(v.T, 1);
  let size = 62;
  ctx.font = `bold ${size}px ${FONT}`;
  while (ctx.measureText(tStr).width > 150 && size > 30) ctx.font = `bold ${--size}px ${FONT}`;
  ctx.fillText(tStr, 6, 86);
  const tw = ctx.measureText(tStr).width;
  ctx.fillStyle = CSS.red;
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('°C', 10 + tw, 50);

  if (v.mode === 'low') {
    ctx.fillStyle = CSS.red;
    ctx.fillRect(4, 98, 176, 24);
    ctx.fillStyle = CSS.white;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('RECHARGER LA BATTERIE', 12, 115);
  } else {
    ctx.fillStyle = CSS.black;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(`min ${fmt(v.min)}°   max ${fmt(v.max)}°`, 8, 114);
  }

  ctx.fillStyle = CSS.black;
  ctx.fillRect(186, 28, 2, 94);

  drop(ctx, 202, 48);
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(`${Math.round(v.RH)}%`, 214, 58);
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillText('HUMIDITÉ', 198, 72);

  ctx.font = `bold 24px ${FONT}`;
  const pStr = `${Math.round(v.P)}`;
  ctx.fillText(pStr, 196, 104);
  const pw = ctx.measureText(pStr).width;
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillText('hPa', 198 + pw, 104);
  arrow(ctx, 283, 102, v.trend);
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillText('PRESSION', 198, 118);

  quantize(ctx);
}
