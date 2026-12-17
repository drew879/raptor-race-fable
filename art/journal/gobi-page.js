// Lays out a draft of the Gobi Desert's Field Journal page on Drew's blank notebook page: sketches of the
// game's own models (sketch.js; the pictures are in art/journal/gobi) with notes in a handwriting font.
// Dev server only: `(await import('/art/journal/gobi-page.js')).drawPage()` returns the page as a canvas.
const W = 910, H = 1728, K = 2; // drawn at twice the size
const INK = '#4a2617';
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

export async function drawPage() {
  const names = ['leap', 'head', 'claw', 'fight', 'nest', 'bush'];
  const pics = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(`/art/journal/gobi/${n}.png`)])));
  const [paper, jehol] = await Promise.all([load('/art/results/page.png'), load('/art/journal/jehol-forest-page.png')]);
  const cv = document.createElement('canvas'); cv.width = W * K; cv.height = H * K;
  const c = cv.getContext('2d'); c.scale(K, K); c.imageSmoothingQuality = 'high';
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.drawImage(paper, 0, 0, W, H);
  // the way back, off the first page
  const arrow = document.createElement('canvas'); arrow.width = 76; arrow.height = 56; const a = arrow.getContext('2d');
  a.drawImage(jehol, 26, 20, 76, 56, 0, 0, 76, 56); a.globalCompositeOperation = 'destination-in';
  a.filter = 'blur(4px)'; a.fillRect(7, 7, 62, 42); c.drawImage(arrow, 26, 20);

  // the pencil studies trail off where the drawing stops
  const fade = (name, sides) => { const p = pics[name], f = document.createElement('canvas'); f.width = p.width; f.height = p.height; const g = f.getContext('2d'); g.drawImage(p, 0, 0); const { width: w, height: h } = f; for (const [x0, y0, x1, y1] of sides) { const l = g.createLinearGradient(x0 * w, y0 * h, x1 * w, y1 * h); l.addColorStop(0, '#fff'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); } pics[name] = f; };
  fade('head', [[0, 1, 0, 0.62], [1, 0, 0.8, 0]]); fade('claw', [[0, 0, 0, 0.3]]);

  c.globalCompositeOperation = 'multiply';
  const put = (name, x, y, w, turn = 0, alpha = 1) => { const p = pics[name], h = (w * p.height) / p.width; c.save(); c.globalAlpha = alpha; c.translate(x + w / 2, y + h / 2); c.rotate(turn); c.drawImage(p, -w / 2, -h / 2, w, h); c.restore(); return h; };
  /** A loose wash of sand. */
  const wash = (x, y, rx, ry, color, n = 26) => { for (let i = 0; i < n; i++) { const px = x + (rnd() - 0.5) * 1.5 * rx, py = y + (rnd() - 0.5) * 1.2 * ry, r = (0.25 + rnd() * 0.5) * rx; c.save(); c.translate(px, py); c.scale(1, ry / rx); const g = c.createRadialGradient(0, 0, r * 0.1, 0, 0, r); g.addColorStop(0, color); g.addColorStop(0.75, color); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.globalAlpha = 0.10; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.restore(); } };
  /** A pen line through points, a little unsteady. */
  const pen = (pts, w = 1.7, alpha = 0.9) => { c.strokeStyle = INK; c.lineCap = 'round'; c.globalAlpha = alpha; for (let pass = 0; pass < 2; pass++) { c.lineWidth = w * (0.6 + 0.4 * rnd()); c.beginPath(); pts.forEach(([x, y], i) => { const X = x + (rnd() - 0.5) * 0.9, Y = y + (rnd() - 0.5) * 0.9; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.stroke(); } c.globalAlpha = 1; };
  const bend = (x0, y0, x1, y1, x2, y2, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]; });
  const point = (x0, y0, x1, y1, x2, y2) => { pen(bend(x0, y0, x1, y1, x2, y2)); const d = Math.atan2(y2 - y1, x2 - x1); for (const s of [-1, 1]) pen([[x2, y2], [x2 - Math.cos(d + s * 0.5) * 11, y2 - Math.sin(d + s * 0.5) * 11]]); };
  /** Handwriting: each letter sits a hair off the line. */
  const write = (lines, x, y, size, turn = -0.07, gap = 1.12) => { c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = INK; c.font = `${size}px "Bradley Hand"`; lines.forEach((line, r) => { let at = (rnd() - 0.5) * 4; for (const ch of line) { c.save(); c.translate(at, r * size * gap + (rnd() - 0.5) * size * 0.05); c.rotate((rnd() - 0.5) * 0.05); c.globalAlpha = 0.86 + rnd() * 0.14; c.fillText(ch, 0, 0); c.restore(); at += c.measureText(ch).width; } }); c.restore(); };

  // ---- the top: the name, the pencil head
  write(['Velociraptor'], 122, 84, 70, -0.06);
  pen(bend(124, 106, 330, 84, 556, 74), 2.6); pen(bend(134, 113, 330, 93, 548, 82), 1.8);
  write(['Gobi Desert'], 158, 142, 37, -0.06);
  put('head', 572, 92, 330, 0.03);
  write(['Its nose', 'turns up!'], 470, 176, 27, -0.05); point(596, 196, 620, 204, 644, 190);

  // ---- the leap, over its sand
  wash(440, 590, 400, 46, '#e0a866', 34); wash(300, 606, 260, 30, '#c98a55', 16);
  put('bush', 18, 486, 160); put('bush', 752, 512, 126, 0.02, 0.9); put('bush', 120, 540, 82, 0, 0.85);
  for (let i = 0; i < 16; i++) { const x = 190 + rnd() * 520, y = 582 + rnd() * 44, l = 14 + rnd() * 44; pen(bend(x, y, x + l / 2, y - 2 - rnd() * 4, x + l, y + 1), 1, 0.45); }
  put('leap', -8, 214, 930);
  write(['Feathers like a', 'bird, but much', 'too heavy to fly.'], 52, 246, 27, -0.06); point(196, 318, 236, 330, 268, 350);
  write(['Stiff tail, for', 'quick turns.'], 672, 446, 27, -0.05); point(760, 418, 764, 400, 728, 386);
  write(['About as big', 'as a turkey,', 'with a long tail.'], 478, 478, 25, -0.04);

  // ---- the claw, the track, the nest
  put('claw', 40, 648, 290);
  write(['Killer claw! Held', 'up off the ground', 'so it stays sharp.'], 50, 968, 27, -0.05); point(96, 930, 66, 880, 78, 826);
  // a two-toed track
  const toe = (x, y, len, wid, turn) => { c.save(); c.translate(x, y); c.rotate(turn); for (let i = 0; i < 5; i++) { c.globalAlpha = 0.16; c.fillStyle = '#8a5a34'; c.beginPath(); c.ellipse((rnd() - 0.5) * 3, -len / 2, wid * (0.8 + rnd() * 0.3), len / 2, 0, 0, 7); c.fill(); } c.globalAlpha = 0.5; c.beginPath(); c.moveTo(-wid * 0.5, -len * 0.92); c.lineTo(0, -len * 1.22); c.lineTo(wid * 0.5, -len * 0.92); c.fill(); c.restore(); const pts = []; for (let i = 0; i <= 22; i++) { const t = (i / 22) * Math.PI * 2, lx = Math.cos(t) * wid, ly = -len / 2 + Math.sin(t) * len / 2; pts.push([x + lx * Math.cos(turn) - ly * Math.sin(turn), y + lx * Math.sin(turn) + ly * Math.cos(turn)]); } pen(pts, 1.3, 0.6); };
  toe(414, 846, 92, 13, -0.14); toe(440, 846, 84, 13, 0.26); toe(424, 872, 32, 17, 0.05);
  write(['Two-toed', 'track'], 366, 910, 26, -0.04);
  put('nest', 520, 640, 372);
  write(['Oviraptor: the name means', '"egg thief". Not true! The', 'eggs were its own.'], 528, 938, 26, -0.04); point(836, 912, 862, 890, 826, 862);

  // ---- the fight, on a scrap taped in
  c.save(); c.globalCompositeOperation = 'source-over'; c.translate(462, 1196); c.rotate(-0.025);
  const SW = 700, SH = 250; const edge = []; for (let i = 0; i <= 40; i++) edge.push([-SW / 2 + (SW * i) / 40, -SH / 2 + (rnd() - 0.5) * 7]); for (let i = 0; i <= 16; i++) edge.push([SW / 2 + (rnd() - 0.5) * 7, -SH / 2 + (SH * i) / 16]); for (let i = 40; i >= 0; i--) edge.push([-SW / 2 + (SW * i) / 40, SH / 2 + (rnd() - 0.5) * 7]); for (let i = 16; i >= 0; i--) edge.push([-SW / 2 + (rnd() - 0.5) * 7, -SH / 2 + (SH * i) / 16]);
  c.beginPath(); edge.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.shadowColor = 'rgba(60,30,10,.45)'; c.shadowBlur = 9 * K; c.shadowOffsetY = 4 * K; c.fillStyle = '#f3dfb4'; c.fill(); c.shadowColor = 'transparent'; c.save(); c.clip(); c.globalAlpha = 0.75; c.drawImage(paper, 120, 1380, SW * 0.9, SH * 0.9, -SW / 2, -SH / 2, SW, SH); c.restore(); c.globalAlpha = 0.5; c.strokeStyle = '#9b6c3c'; c.lineWidth = 1; c.stroke(); c.restore();
  wash(430, 1288, 290, 18, '#d99a5c', 18);
  put('fight', 118, 1052, 560, -0.025);
  write(['Found in 1971:', 'buried together,', 'still fighting!'], 600, 1122, 27, -0.05);
  c.save(); c.globalCompositeOperation = 'source-over'; for (const [x, y, t] of [[138, 1082, -0.6], [784, 1058, 0.55]]) { c.save(); c.translate(x, y); c.rotate(t); c.globalAlpha = 0.55; c.fillStyle = '#e6c874'; c.fillRect(-42, -14, 84, 28); c.globalAlpha = 0.25; c.fillStyle = '#fff6d0'; c.fillRect(-42, -10, 84, 6); c.restore(); } c.restore();
  return cv;
}
