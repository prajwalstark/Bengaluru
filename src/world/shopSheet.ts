import * as THREE from 'three';

/**
 * One picture sheet for every shopfront, drawn when the app starts: 32 sign boards in the upper half and 16 shop interiors in the lower half.
 * The map data does not say which shop stands where, so names and goods are invented, everyday ones. Nothing here copies a real business.
 */
export const SHEET = 2048;
const KN = '"Anek Kannada Variable", sans-serif', EN = '"Anek Latin Variable", system-ui, sans-serif';

/** sign i belongs to trade i % 16, so a board always matches the goods behind it */
const SIGNS: [kannada: string, english: string, ground: string, ink: string, accent: string][] = [
  ['ಶ್ರೀ ಲಕ್ಷ್ಮಿ ಸ್ಟೋರ್ಸ್', 'Sri Lakshmi Provision Stores', '#b3141c', '#fff6e0', '#ffd23c'], ['ಅಯ್ಯಂಗಾರ್ ಬೇಕರಿ', 'Iyengar Bakery & Sweets', '#6d1f12', '#ffe9b8', '#ffb52e'],
  ['ಸಂಜೀವಿನಿ ಮೆಡಿಕಲ್ಸ್', 'Sanjeevini Medicals', '#f3f6f2', '#0b7a3b', '#d0202a'], ['ಸ್ಮಾರ್ಟ್ ಮೊಬೈಲ್ಸ್', 'Smart Mobiles  Sales & Service', '#10224f', '#ffffff', '#23b8f2'],
  ['ಮಲ್ಲಿಗೆ ಸಿಲ್ಕ್ಸ್', 'Mallige Silks & Sarees', '#5b1140', '#ffe7a6', '#e7a92b'], ['ತಾಜಾ ತರಕಾರಿ', 'Fresh Vegetables', '#1d6b2d', '#ffffff', '#f7d53a'],
  ['ಬಸವೇಶ್ವರ ಹಾರ್ಡ್‌ವೇರ್', 'Basaveshwara Hardware', '#f0b21a', '#1b1b1b', '#b3141c'], ['ಉಡುಪಿ ದರ್ಶಿನಿ', 'Udupi Darshini  Pure Veg', '#0f5a34', '#fff7dc', '#f6b522'],
  ['ಸುವರ್ಣ ಜ್ಯುವೆಲ್ಲರ್ಸ್', 'Suvarna Jewellers', '#2a0d12', '#f3cf72', '#b0852c'], ['ಸರಸ್ವತಿ ಬುಕ್ ಹೌಸ್', 'Saraswathi Book House', '#164a86', '#ffffff', '#ffd23c'],
  ['ನ್ಯೂ ಸ್ಟೈಲ್ ಟೈಲರ್ಸ್', 'New Style Tailors', '#f4efe2', '#26326b', '#b3141c'], ['ರಾಯಲ್ ಸಲೂನ್', 'Royal Salon  Gents', '#141518', '#f2f2f2', '#d0202a'],
  ['ಸಿಹಿ ಸಂಗಮ', 'Sihi Sangama Sweets', '#d1561a', '#fff5dd', '#ffe04f'], ['ಪ್ರಕಾಶ್ ಎಲೆಕ್ಟ್ರಿಕಲ್ಸ್', 'Prakash Electricals', '#f6f3ea', '#a3151b', '#1c4c9b'],
  ['ಪಾದುಕಾ ಶೂ ಮಾರ್ಟ್', 'Paduka Shoe Mart', '#7a1a1a', '#ffffff', '#f0b21a'], ['ತಂಪು ಜ್ಯೂಸ್ ಸೆಂಟರ್', 'Thampu Juice Centre', '#f2c81e', '#1c5f2a', '#d1401a'],
  ['ಮಂಜುನಾಥ ದಿನಸಿ ಅಂಗಡಿ', 'Manjunatha Groceries', '#15508f', '#ffffff', '#ffd23c'], ['ನ್ಯೂ ಬೆಣ್ಣೆ ಬೇಕರಿ', 'New Benne Bakery', '#f3e3c0', '#7a2a12', '#c8781e'],
  ['ಆರೋಗ್ಯ ಫಾರ್ಮಾ', 'Arogya Pharma  24 Hours', '#0c7d70', '#ffffff', '#ffffff'], ['ಸಿಟಿ ಮೊಬೈಲ್ಸ್', 'City Mobiles  Recharge', '#e2571d', '#ffffff', '#1a1a1a'],
  ['ರೇಷ್ಮೆ ಸೀರೆ ಮಂದಿರ', 'Reshme Saree Mandira', '#e9d9b0', '#7b1232', '#b0852c'], ['ಹಣ್ಣು ತರಕಾರಿ', 'Fruits & Vegetables', '#f7f3e6', '#1d6b2d', '#e07a1a'],
  ['ವಿನಾಯಕ ಪೇಂಟ್ಸ್', 'Vinayaka Paints & Pipes', '#1b3f8a', '#ffffff', '#ff8a1f'], ['ಅನ್ನಪೂರ್ಣ ಟಿಫನ್ ರೂಮ್', 'Annapoorna Tiffin Room', '#c21f1f', '#fff3d2', '#ffd23c'],
  ['ಮುತ್ತು ರತ್ನ', 'Muthu Rathna Jewels', '#f3ead2', '#6a1230', '#b0852c'], ['ವಿದ್ಯಾ ಸ್ಟೇಷನರಿ', 'Vidya Stationery & Xerox', '#f0b21a', '#14306b', '#c21f1f'],
  ['ಪರ್ಫೆಕ್ಟ್ ಟೈಲರ್ಸ್', 'Perfect Ladies Tailors', '#5b2a7a', '#ffffff', '#f3b7da'], ['ನೇಹಾ ಬ್ಯೂಟಿ ಪಾರ್ಲರ್', 'Neha Beauty Parlour', '#d64a86', '#ffffff', '#ffe3ef'],
  ['ಮೈಸೂರು ಸ್ವೀಟ್ಸ್', 'Mysuru Sweets & Savouries', '#7b1326', '#ffe7a6', '#e7a92b'], ['ಜ್ಯೋತಿ ಲೈಟ್ಸ್', 'Jyothi Lights & Fans', '#1a1d3a', '#ffe25a', '#ff8a1f'],
  ['ಕಂಫರ್ಟ್ ಫುಟ್‌ವೇರ್', 'Comfort Footwear', '#efece4', '#1c1c1c', '#c21f1f'], ['ಎಳನೀರು ಜ್ಯೂಸ್', 'Tender Coconut & Juice', '#1d6b2d', '#fffbe0', '#f7d53a'],
];

type C = CanvasRenderingContext2D;
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let r = Math.imul(s ^ (s >>> 15), 1 | s); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296 };
const fit = (c: C, s: string, font: string, weight: number, size: number, max: number) => { for (; size > 10; size -= 2) { c.font = `${weight} ${size}px ${font}`; if (c.measureText(s).width <= max) break } };

/** small picture of the trade, drawn in a 100 x 100 box */
function icon(c: C, t: number, ink: string, accent: string) {
  const f = (col: string, ...q: number[]) => { c.fillStyle = col; c.fillRect(q[0], q[1], q[2], q[3]) }, o = (col: string, x: number, y: number, r: number, r2 = r) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, r, r2, 0, 0, 7); c.fill() };
  const line = (col: string, w: number, ...p: number[]) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke() };
  switch (t) {
    case 0: line(ink, 7, 14, 30, 24, 30, 36, 66, 78, 66, 86, 38, 30, 38); o(ink, 42, 82, 7); o(ink, 72, 82, 7); break;
    case 1: case 12: o(accent, 50, 62, 34, 16); f(accent, 16, 46, 68, 18); o(ink, 50, 46, 34, 14); o('#d0202a', 50, 32, 7); break;
    case 2: f(accent, 38, 12, 24, 76); f(accent, 12, 38, 76, 24); break;
    case 3: f(ink, 30, 8, 40, 84); f(accent, 35, 18, 30, 58); o(accent, 50, 84, 4); break;
    case 4: c.fillStyle = accent; c.beginPath(); c.moveTo(22, 12); c.quadraticCurveTo(88, 34, 58, 90); c.quadraticCurveTo(20, 66, 22, 12); c.fill(); line(ink, 5, 30, 24, 60, 52, 56, 82); break;
    case 5: o('#e2571d', 34, 60, 20); o('#d0202a', 64, 62, 18); o('#5cab35', 50, 36, 17); break;
    case 6: line(ink, 11, 28, 84, 62, 36); f(accent, 42, 16, 42, 20); break;
    case 7: f(ink, 22, 40, 46, 40); line(ink, 7, 68, 48, 82, 50, 80, 66, 68, 68); line(accent, 5, 36, 30, 32, 20, 38, 10); line(accent, 5, 54, 30, 50, 20, 56, 10); break;
    case 8: c.strokeStyle = ink; c.lineWidth = 8; c.beginPath(); c.arc(50, 62, 26, 0, 7); c.stroke(); c.fillStyle = accent; c.beginPath(); c.moveTo(50, 40); c.lineTo(32, 20); c.lineTo(42, 8); c.lineTo(58, 8); c.lineTo(68, 20); c.fill(); break;
    case 9: f(ink, 14, 22, 34, 56); f(ink, 52, 22, 34, 56); f(accent, 20, 32, 22, 5); f(accent, 58, 32, 22, 5); f(accent, 20, 44, 22, 5); f(accent, 58, 44, 22, 5); break;
    case 10: case 11: line(ink, 7, 24, 16, 68, 74); line(ink, 7, 76, 16, 32, 74); for (const x of [26, 74]) { c.strokeStyle = accent; c.lineWidth = 7; c.beginPath(); c.arc(x, 80, 11, 0, 7); c.stroke() } break;
    case 13: o(accent, 50, 40, 26); f(ink, 40, 66, 20, 22); break;
    case 14: c.fillStyle = ink; c.beginPath(); c.moveTo(14, 34); c.lineTo(42, 40); c.lineTo(84, 62); c.lineTo(86, 76); c.lineTo(14, 76); c.fill(); f(accent, 14, 76, 72, 8); break;
    default: c.fillStyle = ink; c.beginPath(); c.moveTo(28, 30); c.lineTo(72, 30); c.lineTo(64, 90); c.lineTo(36, 90); c.fill(); line(accent, 6, 52, 40, 62, 8, 76, 6);
  }
}

function sign(c: C, i: number) {
  const [kn, en, ground, ink, accent] = SIGNS[i], t = i % 16, r = rng(i * 91 + 5), W = 512, H = 128;
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, ground); g.addColorStop(1, ground); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const style = i % 4; c.fillStyle = accent;
  if (style === 0) { c.fillRect(0, 0, W, 7); c.fillRect(0, H - 7, W, 7) } else if (style === 1) { c.fillRect(0, H - 34, W, 34) } else if (style === 2) { c.beginPath(); c.moveTo(0, 0); c.lineTo(120, 0); c.lineTo(94, H); c.lineTo(0, H); c.fill() } else { c.strokeStyle = accent; c.lineWidth = 5; c.strokeRect(7, 7, W - 14, H - 14) }
  // the trade picture sits on a plain disc so it reads on any board
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(60, style === 1 ? 48 : 64, style === 1 ? 40 : 46, 0, 7); c.fill();
  c.save(); const k = style === 1 ? 0.58 : 0.68; c.translate(60 - 50 * k, (style === 1 ? 48 : 64) - 50 * k); c.scale(k, k); const dark = '#24262b'; icon(c, t, dark, accent === '#ffffff' || accent === '#ffe3ef' ? '#c21f1f' : accent); c.restore();
  // Kannada first and larger, as the city's sign rules ask
  const x = 128, max = W - x - 18; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  fit(c, kn, KN, 700, style === 1 ? 50 : 47, max); c.fillStyle = ink; c.fillText(kn, x, style === 1 ? 56 : 55);
  fit(c, en, EN, 600, 29, max); const onBar = style === 1 && lum(accent) > 0.45 ? '#1b1b1b' : style === 1 ? '#ffffff' : ink; c.fillStyle = onBar; c.fillText(en, x, style === 1 ? H - 9 : 107);
  // sun-faded print and dust along the lower edge
  for (let q = 0; q < 26; q++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,250,235' : '60,48,36'},${r() * 0.05})`; c.fillRect(r() * W, 0, 4 + r() * 40, H) }
  const d = c.createLinearGradient(0, H * 0.7, 0, H); d.addColorStop(0, 'rgba(70,52,36,0)'); d.addColorStop(1, 'rgba(70,52,36,.28)'); c.fillStyle = d; c.fillRect(0, 0, W, H);
}
const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255 };

/** back wall of one shop, 512 x 256 for about 3.3 x 2.7 m: shelves, goods and a counter for its trade */
function interior(c: C, t: number) {
  const W = 512, H = 256, r = rng(t * 733 + 11), pick = (...a: string[]) => a[Math.floor(r() * a.length)], F = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h) }, O = (col: string, x: number, y: number, a: number, b = a) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill() };
  F(['#cfc4a8', '#e4d5b2', '#eef3f2', '#dfe6ee', '#e7d3c0', '#b9b79c', '#a9a69c', '#efe6cd', '#3a1f22', '#dcd8c8', '#d9d2c0', '#e6e6ea', '#f0d9a8', '#d8d6cc', '#e2d8cc', '#f2dfa0'][t], 0, 0, W, H);
  const shelf = (y: number, col = '#6b5136') => { F(col, 0, y, W, 6); F('rgba(0,0,0,.35)', 0, y + 6, W, 5) };
  /** a row of goods standing on a shelf */
  const row = (y: number, w0: number, w1: number, h0: number, h1: number, cols: string[], round = false) => { for (let x = 4; x < W - 6;) { const w = w0 + r() * (w1 - w0), h = h0 + r() * (h1 - h0), n = 1 + Math.floor(r() * 4), col = pick(...cols); for (let k = 0; k < n && x < W - 8; k++, x += w + 1.5) { if (round) { F(col, x, y - h + w * 0.2, w, h - w * 0.2); O(col, x + w / 2, y - h + w * 0.25, w / 2, w * 0.25) } else F(col, x, y - h, w, h); F('rgba(255,255,255,.55)', x + w * 0.18, y - h * 0.62, w * 0.64, h * 0.26); F('rgba(0,0,0,.18)', x + w - 2, y - h, 2, h) } if (r() < 0.12) x += 10 } };
  const packs = ['#d8262c', '#f0b21a', '#1c5fb0', '#1f8a3c', '#e8792a', '#7b2a8a', '#f4f1e6', '#0f8f9c', '#c9387a'], steel = ['#c9ced2', '#aeb4b8', '#8d9499'];
  const counter = (front: string, top: string, glass = false) => { F(front, 0, 188, W, 68); F(top, 0, 182, W, 8); if (glass) { F('#dfe9ec', 8, 194, W - 16, 40); return true } F('rgba(0,0,0,.16)', 0, 236, W, 20); return false };
  const hang = (y: number, h: number, n: number, cols: string[]) => { F('#777', 0, y, W, 3); for (let i = 0; i < n; i++) { const w = W / n, x = i * w; F(pick(...cols), x + 1, y + 2, w - 2, h * (0.8 + r() * 0.2)); F('rgba(0,0,0,.16)', x + w * 0.62, y + 2, w * 0.2, h * 0.8) } };
  const person = (x: number, shirt: string) => { O('#7a4e33', x, 122, 12, 15); O('#17110d', x, 112, 13, 10); F(shirt, x - 24, 138, 48, 50); F('#7a4e33', x - 30, 144, 8, 40); F('#7a4e33', x + 22, 144, 8, 40) };
  switch (t) {
    case 0: for (const y of [44, 90, 136, 182]) { row(y, 10, 20, 24, 38, packs); shelf(y) } person(150, '#d9d9d2'); counter('#8a5a34', '#c9b28c'); for (let x = 260; x < 500; x += 46) { F('#cdb98d', x, 206, 40, 50); O(pick('#e6d9b0', '#c98a3a', '#7a3d1c', '#e9c94a'), x + 20, 208, 19, 7) } break;
    case 1: for (const y of [50, 100, 150]) { row(y, 26, 44, 14, 28, ['#c98a3a', '#a8622a', '#e3b56a', '#8a4a20'], true); shelf(y, '#d9c9a4') } person(380, '#f1f1ec'); counter('#b0762e', '#efe6cd', true); row(232, 22, 34, 12, 26, ['#f3e4ee', '#7a3418', '#e8b04a', '#d8486a', '#f7f1dc']); break;
    case 2: for (const y of [36, 70, 104, 138, 172]) { row(y, 7, 15, 14, 24, ['#f4f6f6', '#dfeaf2', '#1c6fb0', '#1f8a3c', '#e8a52a', '#d8262c', '#f4f6f6']); shelf(y, '#e9eef0') } person(250, '#ffffff'); counter('#e8efee', '#0b7a3b', true); row(232, 12, 26, 12, 24, ['#f4f6f6', '#d8262c', '#1c6fb0', '#f0b21a']); break;
    case 3: for (const y of [52, 104, 156]) { row(y, 16, 24, 30, 40, ['#15181d', '#22262e', '#1c5fb0', '#e8e8ea']); shelf(y, '#f3f5f7') } F('#1a4fd0', 300, 18, 190, 70); O('#ffffff', 395, 52, 22); person(120, '#26326b'); counter('#16305f', '#e8e8ea', true); row(230, 14, 20, 22, 30, ['#15181d', '#3a3f4a', '#c9ced2']); break;
    case 4: for (const y of [46, 92, 138, 184]) { for (let x = 4; x < W - 20; x += 40) for (let k = 0; k < 5; k++) F(pick('#a3153c', '#d8792a', '#1d6b4d', '#5b2a7a', '#e7b52b', '#1c4c9b', '#d8486a', '#7a1a1a', '#0f8f9c'), x, y - 8 - k * 8, 36, 7); shelf(y, '#c9a66a') } for (const [x, a, b] of [[70, '#a3153c', '#e7b52b'], [250, '#1d6b4d', '#e7a92b'], [430, '#5b2a7a', '#e9d9b0']] as const) { O('#8a5a3c', x, 92, 11, 14); F(a, x - 24, 108, 48, 148); F(b, x - 24, 236, 48, 10); c.fillStyle = b; c.beginPath(); c.moveTo(x - 22, 108); c.lineTo(x + 24, 186); c.lineTo(x + 24, 204); c.lineTo(x - 22, 124); c.fill() } break;
    case 5: F('#5a7044', 0, 0, W, 60); for (let k = 0; k < 5; k++) { const y = 84 + k * 38; for (let x = 0; x < W; x += 64) { F('#5c4a34', x, y, 62, 34); const col = pick('#d0302a', '#e07a1a', '#3f8a2c', '#6fa63a', '#6b2a6a', '#e9c94a', '#c9b48a', '#a8c65a'); for (let q = 0; q < 34; q++) { O(col, x + 5 + r() * 52, y + 4 + r() * 18, 5 + r() * 3); O('rgba(255,255,255,.18)', x + 5 + r() * 52, y + 3 + r() * 14, 2) } } } hang(4, 52, 12, ['#d9c23a', '#c9b02c', '#7a9a3a']); break;
    case 6: for (const y of [54, 108]) { row(y, 26, 34, 28, 40, ['#d8262c', '#1c5fb0', '#f4f1e6', '#1f8a3c', '#f0b21a'], true); shelf(y, '#555') } for (let x = 6; x < 230; x += 13) { F(pick('#b9bec2', '#8a8f94', '#e8e2d0', '#3a6fb0'), x, 118, 9, 138) } for (let k = 0; k < 7; k++) { c.strokeStyle = pick('#d8262c', '#1c5fb0', '#f0b21a', '#222'); c.lineWidth = 6; c.beginPath(); c.arc(270 + k * 36, 146, 14, 0, 7); c.stroke() } counter('#6a6d70', '#9a9da0'); person(420, '#8f6a3a'); F('#6a6d70', 380, 188, 132, 68); break;
    case 7: F('#1b5e3a', 0, 0, W, 52); for (let k = 0; k < 6; k++) { F('#fff7dc', 14 + k * 84, 10, 70, 7); F('#ffe04f', 14 + k * 84, 22, 52, 5); F('#ffffff', 14 + k * 84, 32, 60, 5) } F('#b9bec2', 0, 60, W, 70); for (let k = 0; k < 8; k++) O(pick(...steel), 36 + k * 62, 120, 26, 16); person(130, '#ffffff'); person(330, '#ffffff'); counter('#c9ced2', '#e6eaec'); for (let k = 0; k < 6; k++) { O('#e8ecee', 40 + k * 84, 180, 26, 7); O('#f4efe0', 40 + k * 84, 177, 15, 6); O('#d8792a', 54 + k * 84, 178, 6, 3) } break;
    case 8: for (const y of [60, 116]) for (let x = 14; x < W - 40; x += 62) { F('#7b1232', x, y - 40, 50, 44); c.strokeStyle = '#f3cf72'; c.lineWidth = 4; c.beginPath(); c.arc(x + 25, y - 32, 15, 0.2, 2.94); c.stroke(); O('#ffe7a6', x + 25, y - 14, 5) } person(256, '#23262e'); counter('#5a3a1c', '#e9c877', true); F('#7b1232', 8, 194, W - 16, 40); for (let x = 22; x < 495; x += 18) { c.strokeStyle = '#f3cf72'; c.lineWidth = 3; c.beginPath(); c.arc(x, 214, 6, 0, 7); c.stroke() } break;
    case 9: for (const y of [44, 88, 132, 176]) { row(y, 5, 11, 28, 38, packs); shelf(y) } person(350, '#7fa3c9'); counter('#7a5a3a', '#d9d2c0'); row(182, 14, 30, 6, 16, packs); break;
    case 10: hang(14, 104, 16, ['#26326b', '#f4f1e6', '#7a1a1a', '#5a5f63', '#c98a3a', '#1d6b4d', '#a3153c']); person(160, '#a9bccf'); F('#6b4a2c', 60, 186, 210, 10); F('#15171a', 196, 150, 52, 12); F('#15171a', 232, 150, 14, 36); F('#6b4a2c', 70, 196, 10, 60); F('#6b4a2c', 250, 196, 10, 60); for (let k = 0; k < 7; k++) F(pick('#a3153c', '#1c4c9b', '#e7b52b', '#5b2a7a'), 320, 244 - k * 14, 150, 12); break;
    case 11: for (const x of [20, 186, 352]) { F('#4a3a2c', x, 30, 140, 124); F('#b8cdd6', x + 7, 37, 126, 110); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(x + 20, 147); c.lineTo(x + 60, 37); c.lineTo(x + 84, 37); c.lineTo(x + 44, 147); c.fill(); F('#15171a', x + 40, 168, 62, 56); F('#7a1a1a', x + 34, 148, 74, 34); F('#8d9499', x + 64, 224, 12, 26) } F('#d9d2c4', 0, 158, W, 6); person(120, '#15171a'); break;
    case 12: for (const y of [54, 104]) { row(y, 22, 34, 24, 36, ['#d8262c', '#f0b21a', '#f4f1e6', '#e8792a']); shelf(y, '#d9c9a4') } person(300, '#ffffff'); counter('#a3511a', '#f3e7c8', true); for (let k = 0; k < 9; k++) { const col = pick('#e8a52a', '#f4efe0', '#8a4a20', '#d9862a', '#6fa63a'); for (let q = 0; q < 14; q++) O(col, 16 + k * 55 + r() * 40, 214 + r() * 16, 6) } break;
    case 13: for (let k = 0; k < 9; k++) { const x = 30 + k * 57; c.strokeStyle = '#555'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 34); c.stroke(); O(pick('#fff3c4', '#ffe08a', '#ffffff', '#ffd9a0'), x, 46, 15) } for (const y of [118, 164]) { row(y, 24, 40, 20, 34, ['#f4f1e6', '#1c5fb0', '#d8262c', '#f0b21a']); shelf(y, '#8a8f94') } for (const x of [80, 256, 430]) { O('#e8e8ea', x, 86, 11); for (let q = 0; q < 3; q++) { c.save(); c.translate(x, 86); c.rotate(q * 2.09 + x); F('#b9bec2', 0, -5, 40, 10); c.restore() } } person(200, '#6a7f4a'); counter('#5a5f63', '#c9ced2'); break;
    case 14: for (const y of [42, 82, 122, 162, 202, 242]) { for (let x = 6; x < W - 26; x += 34) { const col = pick('#15171a', '#6b3a1c', '#f4f1e6', '#7a1a1a', '#1c4c9b', '#c98a3a', '#5a5f63'); for (const q of [0, 14]) { c.fillStyle = col; c.beginPath(); c.moveTo(x + q, y - 14); c.lineTo(x + q + 7, y - 12); c.lineTo(x + q + 13, y - 4); c.lineTo(x + q + 13, y); c.lineTo(x + q, y); c.fill() } } shelf(y, '#efe9dc') } break;
    default: F('#d1401a', 0, 0, W, 22); hang(24, 56, 14, ['#e9c94a', '#e07a1a', '#6fa63a', '#d9b02c']); for (let k = 0; k < 40; k++) O(pick('#e07a1a', '#e9a12a', '#d0302a', '#6fa63a'), 14 + (k % 20) * 25.5, 104 + Math.floor(k / 20) * 22, 11); shelf(140, '#c9ced2'); person(170, '#f0b21a'); counter('#1c7a3a', '#e8ecee'); for (let k = 0; k < 7; k++) { F(pick('#e8792a', '#d8486a', '#f0c83a', '#8ac04a'), 250 + k * 34, 152, 18, 30); F('#f4f6f6', 250 + k * 34, 148, 18, 5) } for (let k = 0; k < 9; k++) O('#4f8a34', 24 + k * 27, 246 - (k % 2) * 12, 16, 14);
  }
  // corners of the room are darker than its middle
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(20,14,8,.05)'); g.addColorStop(0.75, 'rgba(20,14,8,0)'); g.addColorStop(1, 'rgba(20,14,8,.4)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
}

let canvas: HTMLCanvasElement | undefined;
export const shopCanvas = () => canvas!;
function draw() {
  const c = canvas!.getContext('2d')!; const cell = (x: number, y: number, w: number, h: number, f: () => void) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(); c.restore() };
  for (let i = 0; i < 32; i++) cell((i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, () => sign(c, i));
  for (let t = 0; t < 16; t++) cell((t % 4) * 512, 1024 + Math.floor(t / 4) * 256, 512, 256, () => interior(c, t));
}
export function shopSheet(): THREE.Texture {
  canvas = Object.assign(document.createElement('canvas'), { width: SHEET, height: SHEET }); draw();
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  // draw again once the lettering has loaded, otherwise Kannada would fall back to whatever the system has
  void Promise.all([document.fonts.load(`700 40px ${KN}`, 'ಬೆಂಗಳೂರು'), document.fonts.load(`600 30px ${EN}`, 'Bengaluru')]).then(() => { draw(); t.needsUpdate = true }).catch(() => undefined);
  return t;
}
