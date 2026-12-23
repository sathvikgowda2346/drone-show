"use strict";
/* Drone Show Portrait
   Plain HTML/CSS/JS, one canvas, no libraries, no network.
   Thousands of tiny drones rise from behind a skyline, form a turning
   globe, then fly into your face and hold it, with your name written in
   drones underneath and fireworks bursting around. Your photo is only
   ever read on this computer. */

// ---------- small helpers ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
// smootherstep easing: very gentle at both ends, so nothing ever jumps
const sstep = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = clamp(p, 0, 1) * (sorted.length - 1), lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
}
const sortedOf = arr => Float32Array.from(arr).sort();

// ---------- single-stroke drone font for the name ----------
// Each glyph is polylines in a 4x6 box (y down). Drones sit along the
// strokes, never filled, so it reads like real drone lettering.
const O_ = [[[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]]];
const P_ = [[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]]];
const GLYPHS = {
  A: [[[0,6],[2,0],[4,6]], [[.7,4],[3.3,4]]],
  B: [[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]], [[3,3],[4,4],[4,5],[3,6],[0,6]]],
  C: [[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5]]],
  D: [[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]]],
  E: [[[4,0],[0,0],[0,6],[4,6]], [[0,3],[3,3]]],
  F: [[[4,0],[0,0],[0,6]], [[0,3],[3,3]]],
  G: [[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,3.5],[2.5,3.5]]],
  H: [[[0,0],[0,6]], [[4,0],[4,6]], [[0,3],[4,3]]],
  I: [[[1,0],[3,0]], [[2,0],[2,6]], [[1,6],[3,6]]],
  J: [[[4,0],[4,5],[3,6],[1,6],[0,5]]],
  K: [[[0,0],[0,6]], [[4,0],[0,3.5]], [[1.3,2.6],[4,6]]],
  L: [[[0,0],[0,6],[4,6]]],
  M: [[[0,6],[0,0],[2,3],[4,0],[4,6]]],
  N: [[[0,6],[0,0],[4,6],[4,0]]],
  O: O_, P: P_,
  Q: [O_[0], [[2.5,4.5],[4,6]]],
  R: [P_[0], [[2,3],[4,6]]],
  S: [[[4,1],[3,0],[1,0],[0,1],[0,2],[1,3],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]],
  T: [[[0,0],[4,0]], [[2,0],[2,6]]],
  U: [[[0,0],[0,5],[1,6],[3,6],[4,5],[4,0]]],
  V: [[[0,0],[2,6],[4,0]]],
  W: [[[0,0],[1,6],[2,3],[3,6],[4,0]]],
  X: [[[0,0],[4,6]], [[4,0],[0,6]]],
  Y: [[[0,0],[2,3],[4,0]], [[2,3],[2,6]]],
  Z: [[[0,0],[4,0],[0,6],[4,6]]],
  "0": O_,
  "1": [[[1,1],[2,0],[2,6]], [[1,6],[3,6]]],
  "2": [[[0,1],[1,0],[3,0],[4,1],[4,2],[0,6],[4,6]]],
  "3": [[[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1.5,3]], [[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]],
  "4": [[[3,6],[3,0],[0,4],[4,4]]],
  "5": [[[4,0],[0,0],[0,3],[3,3],[4,4],[4,5],[3,6],[0,6]]],
  "6": [[[4,.5],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[0,3]]],
  "7": [[[0,0],[4,0],[1.5,6]]],
  "8": [[[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1,3],[0,4],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3]]],
  "9": [[[4,3],[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,5],[3,6],[1,6]]],
  "-": [[[1,3],[3,3]]],
  "!": [[[2,0],[2,4.2]], [[2,6],[2,6]]],
  ".": [[[2,6],[2,6]]],
  "♥": [[[2,6],[0,3],[0,1],[1,0],[2,1],[3,0],[4,1],[4,3],[2,6]]]
};

// ---------- reading any photo ----------
// Works on a small 360px-wide copy. Returns everything the drone
// placement needs: exposure-fixed pixels, subject/bust/skin masks,
// the face box and the face brightness.
function analysePhoto(img) {
  let view = drawScaled(img, 0, 0, img.naturalWidth, img.naturalHeight);
  let result = analyseView(view, true);
  if (result && result.crop) {           // small person: crop and redo once
    const c = result.crop;
    view = drawScaled(img, c.x, c.y, c.w, c.h);
    result = analyseView(view, false) || result;
  }
  return result;
}
function drawScaled(img, sx, sy, sw, sh) {
  const W = 360, H = Math.max(8, Math.round(360 * sh / sw));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  cx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  return { W, H, data: cx.getImageData(0, 0, W, H).data,
           scaleToOrig: sw / W, origX: sx, origY: sy };
}
const lum = (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;

function analyseView(view, allowCrop) {
  const { W, H, data } = view;
  // Pass 1: background removal protecting a guessed face oval, find face.
  let subject = removeBackground(view, { cx: 0.5 * W, cy: 0.42 * H, rx: 0.13 * W, ry: 0.18 * H });
  let face = findFace(view, subject);
  // Final pass: protect 1.2x the real face oval, then find the face again.
  if (face) {
    const s2 = removeBackground(view, { cx: face.cx, cy: face.cy, rx: face.rx * 1.2, ry: face.ry * 1.2 });
    if (s2) { subject = s2; face = findFace(view, subject) || face; }
  }
  // Busy backgrounds (red brick, crowds) can defeat colour separation:
  // the flood-fill eats the shirt or leaves the building. When the
  // subject looks wrong, search for the face directly and use a
  // head-and-shoulders shape around it as the subject instead.
  let shapeBased = false;
  const subjFrac = subject ? subject.reduce((a, b) => a + b, 0) / (W * H) : 0;
  if (!subject || subjFrac < 0.18 || !face || face.w < W * 0.16) {
    const found = searchFace(view);
    if (found && (!face || found.w > face.w * 1.25 || subjFrac < 0.18)) {
      face = found;
      subject = shapeSubject(view, face);
      shapeBased = true;
    }
  }
  if (!subject || !face) {
    // Can't separate the person: use a soft head-and-shoulders oval.
    face = face || { cx: W / 2, cy: H * 0.38, w: W * 0.34, h: W * 0.45, top: H * 0.38 - W * 0.225 };
    face.rx = face.w / 2 * 1.06; face.ry = face.h / 2 * 1.06;
    subject = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x - face.cx) / (face.w * 1.7), dy = (y - (face.cy + face.h * 0.75)) / (face.h * 1.55);
      if (dx * dx + dy * dy < 1) subject[y * W + x] = 1;
    }
  }
  // Small person in a big frame? Ask for a crop around the face.
  if (allowCrop && face.h < 0.24 * H && face.w < 0.26 * W) {
    const s = view.scaleToOrig;
    return { crop: {
      x: clamp(view.origX + (face.cx - 1.8 * face.w) * s, 0, 1e9),
      y: clamp(view.origY + (face.top - 0.75 * face.h) * s, 0, 1e9),
      w: 3.6 * face.w * s, h: 3.3 * face.h * s } };
  }
  // Exposure: stretch 2nd..98.5th percentile, gamma so face sits at 0.66.
  const px = new Float32Array(W * H * 3);
  const subjL = [], faceL = [];
  for (let i = 0; i < W * H; i++) {
    if (subject[i]) subjL.push(lum(data, i * 4));
    const x = i % W, y = (i / W) | 0;
    const dx = (x - face.cx) / face.rx, dy = (y - face.cy) / face.ry;
    if (dx * dx + dy * dy < 1) faceL.push(lum(data, i * 4));
  }
  const lo = percentile(sortedOf(subjL), 0.02), hi = Math.max(lo + 0.05, percentile(sortedOf(subjL), 0.985));
  const stretch = L => clamp((L - lo) / (hi - lo), 0, 1);
  const faceMid = Math.max(0.03, stretch(percentile(sortedOf(faceL), 0.60)));
  const gamma = clamp(Math.log(0.66) / Math.log(faceMid), 0.4, 2.5);
  const Larr = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const oldL = Math.max(0.004, lum(data, i * 4));
    const newL = Math.pow(stretch(oldL), gamma);
    Larr[i] = newL;
    const k = newL / oldL;                       // scale RGB, keeps the hue
    px[i * 3] = clamp(data[i * 4] * k, 0, 255);
    px[i * 3 + 1] = clamp(data[i * 4 + 1] * k, 0, 255);
    px[i * 3 + 2] = clamp(data[i * 4 + 2] * k, 0, 255);
  }
  // Skin map: close to the face's average colour and bright enough.
  let fr = 0, fg = 0, fb = 0, fn = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - face.cx) / (face.rx / 2), dy = (y - face.cy) / (face.ry / 2);
    if (dx * dx + dy * dy < 1) { const i = y * W + x; fr += px[i*3]; fg += px[i*3+1]; fb += px[i*3+2]; fn++; }
  }
  if (fn) { fr /= fn; fg /= fn; fb /= fn; }
  const faceBright = (0.299 * fr + 0.587 * fg + 0.114 * fb) / 255;
  const skin = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const dr = px[i*3] - fr, dg = px[i*3+1] - fg, db = px[i*3+2] - fb;
    if (Math.sqrt(dr*dr + dg*dg + db*db) < 62 && Larr[i] > 0.6 * faceBright) skin[i] = 1;
  }
  // Bust shape: gentle curve so the photo's straight bottom dissolves.
  const bust = new Uint8Array(W * H);
  let top = H, skinArea = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!subject[i]) continue;
    const dx = (x - face.cx) / (W / 2);
    if (y < H * 0.985 - H * 0.06 * dx * dx) {
      bust[i] = 1; if (y < top) top = y;
      const fx = (x - face.cx) / face.rx, fy = (y - face.cy) / face.ry;
      if (fx * fx + fy * fy < 1 || skin[i]) skinArea++;
    }
  }
  // Crop to the bust so the portrait fills the sky, not the photo frame.
  let bx0 = W, bx1 = 0, by0 = H, by1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bust[y * W + x]) {
    bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y); by1 = Math.max(by1, y);
  }
  if (bx1 <= bx0) { bx0 = 0; bx1 = W - 1; by0 = 0; by1 = H - 1; }
  bx0 = Math.max(0, bx0 - 10); by0 = Math.max(0, by0 - 10);
  bx1 = Math.min(W - 1, bx1 + 10); by1 = Math.min(H - 1, by1 + 4);
  const CW = bx1 - bx0 + 1, CH = by1 - by0 + 1;
  const cropArr = (src, stride) => {
    const out = new src.constructor(CW * CH * stride);
    for (let y = 0; y < CH; y++)
      out.set(src.subarray(((y + by0) * W + bx0) * stride,
                           ((y + by0) * W + bx1 + 1) * stride), y * CW * stride);
    return out;
  };
  const cFace = { ...face, cx: face.cx - bx0, cy: face.cy - by0, top: face.top - by0 };
  return { AW: CW, AH: CH, px: cropArr(px, 3), L: cropArr(Larr, 1),
           subject: cropArr(subject, 1), bust: cropArr(bust, 1),
           skin: cropArr(skin, 1), face: cFace, shapeBased,
           FACE_L: Math.max(0.3, faceBright), faceAvg: [fr, fg, fb],
           subjectTop: Math.max(0, top - by0), skinArea };
}

// Background removal: learn background colours from the top rows and the
// outer columns of the upper part (people usually touch the bottom),
// k-means them, then flood-fill in from the borders.
function removeBackground(view, protect) {
  const { W, H, data } = view, samples = [];
  const addSample = (x, y) => { const i = (y * W + x) * 4; samples.push([data[i], data[i+1], data[i+2]]); };
  for (let y = 0; y < 3; y++) for (let x = 0; x < W; x++) addSample(x, y);
  const upper = Math.floor(H * 0.62);
  for (let y = 0; y < upper; y++)
    for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) addSample(x, y);
  // k-means, k=4, 10 iterations
  let centres = [0, 1, 2, 3].map(k => samples[Math.floor(samples.length * (k + 0.5) / 4)].slice());
  let counts = [0, 0, 0, 0];
  for (let iter = 0; iter < 10; iter++) {
    const sums = centres.map(() => [0, 0, 0]); counts = [0, 0, 0, 0];
    for (const s of samples) {
      let best = 0, bd = 1e18;
      centres.forEach((c, k) => { const d = (s[0]-c[0])**2 + (s[1]-c[1])**2 + (s[2]-c[2])**2;
        if (d < bd) { bd = d; best = k; } });
      counts[best]++; sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2];
    }
    centres = centres.map((c, k) => counts[k] ? sums[k].map(v => v / counts[k]) : c);
  }
  centres = centres.filter((c, k) => counts[k] >= samples.length * 0.10);
  if (!centres.length) return null;
  const bgDist = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    let bd = 1e18;
    for (const c of centres) {
      const d = (data[i*4]-c[0])**2 + (data[i*4+1]-c[1])**2 + (data[i*4+2]-c[2])**2;
      if (d < bd) bd = d;
    }
    bgDist[i] = Math.sqrt(bd);
  }
  const sampleDist = samples.map(s => Math.min(...centres.map(c =>
    Math.hypot(s[0]-c[0], s[1]-c[1], s[2]-c[2]))));
  const spread = percentile(sortedOf(sampleDist), 0.85);
  const tol = clamp(spread * 1.6 + 16, 24, 72);
  // Flood-fill from all four borders through background-like pixels,
  // never entering the protected oval around the face.
  const bg = new Uint8Array(W * H), stack = [];
  const tryPush = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x; if (bg[i]) return;
    const dx = (x - protect.cx) / protect.rx, dy = (y - protect.cy) / protect.ry;
    if (dx * dx + dy * dy < 1) return;
    if (data[i * 4 + 3] < 128 || bgDist[i] < tol) { bg[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < W; x++) { tryPush(x, 0); tryPush(x, H - 1); }
  for (let y = 0; y < H; y++) { tryPush(0, y); tryPush(W - 1, y); }
  while (stack.length) {
    const i = stack.pop(), x = i % W, y = (i / W) | 0;
    tryPush(x + 1, y); tryPush(x - 1, y); tryPush(x, y + 1); tryPush(x, y - 1);
  }
  // Keep only the largest connected piece of what remains.
  const seen = new Uint8Array(W * H); let best = null;
  for (let i = 0; i < W * H; i++) {
    if (bg[i] || seen[i]) continue;
    const comp = [], st = [i]; seen[i] = 1;
    while (st.length) {
      const j = st.pop(); comp.push(j);
      const x = j % W, y = (j / W) | 0;
      for (const [nx, ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (!bg[n] && !seen[n]) { seen[n] = 1; st.push(n); }
      }
    }
    if (!best || comp.length > best.length) best = comp;
  }
  if (!best) return null;
  const frac = best.length / (W * H);
  if (frac < 0.05 || frac > 0.92) return null;   // can't separate
  const subject = new Uint8Array(W * H);
  for (const i of best) subject[i] = 1;
  return subject;
}

// Direct face search: slide candidate face boxes over the photo and
// score skin inside, dark hair above, darker eye band, little skin at
// the sides. Used when background removal can't separate the person.
function searchFace(view) {
  const { W, H, data } = view;
  const skin = new Float32Array(W * H), dark = new Float32Array(W * H),
        bright = new Float32Array(W * H);
  let rangeSum = 0;
  for (let i = 0; i < W * H; i += 7) {
    const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
    rangeSum += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const isBW = rangeSum / Math.ceil(W * H / 7) < 16;
  for (let i = 0; i < W * H; i++) {
    const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
    const Y = .299*r + .587*g + .114*b;
    const Cb = 128 - .1687*r - .3313*g + .5*b;
    const Cr = 128 + .5*r - .4187*g - .0813*b;
    if (isBW ? (Y > 65 && Y < 225)
             : (Y > 18 && Cr > 133 && Cr < 178 && Cb > 82 && Cb < 128 && r > g && g >= b)) skin[i] = 1;
    if (Y < 70) dark[i] = 1;
    bright[i] = Y;
  }
  const iiS = integral(skin, W, H), iiD = integral(dark, W, H), iiY = integral(bright, W, H);
  const box = (ii, x0, y0, x1, y1) => {
    const [s, n] = boxSum(ii, W, H, x0, y0, x1, y1);
    return n ? s / n : 0;
  };
  let best = null, bestScore = 1.6;
  for (let fw = 50; fw <= Math.min(180, W * 0.55); fw += 6) {
    const fh = 1.32 * fw;
    for (let cy = fh * 0.55; cy < H - fh * 0.4; cy += 5)
      for (let cx = fw * 0.55; cx < W - fw * 0.55; cx += 5) {
        const sf = box(iiS, cx - fw*0.42, cy - fh*0.42, cx + fw*0.42, cy + fh*0.42);
        if (sf < 0.45) continue;
        const hair = box(iiD, cx - fw*0.45, cy - fh*0.72, cx + fw*0.45, cy - fh*0.38);
        const eyeL = box(iiY, cx - fw*0.32, cy - fh*0.16, cx - fw*0.10, cy - fh*0.02);
        const eyeR = box(iiY, cx + fw*0.10, cy - fh*0.16, cx + fw*0.32, cy - fh*0.02);
        const cheek = box(iiY, cx - fw*0.35, cy + fh*0.08, cx + fw*0.35, cy + fh*0.30);
        const eyes = Math.max(0, (cheek - (eyeL + eyeR) / 2) / 80);
        const side = box(iiS, cx - fw*0.95, cy - fh*0.3, cx - fw*0.55, cy + fh*0.3)
                   + box(iiS, cx + fw*0.55, cy - fh*0.3, cx + fw*0.95, cy + fh*0.3);
        const score = sf * 2 + hair * 0.9 + Math.min(eyes, 1) * 0.7 - side * 0.35
                    + fw / W * 0.25 - cy / H * 0.4;   // faces sit in the upper part
        if (score > bestScore) { bestScore = score; best = { cx, cy, fw }; }
      }
  }
  if (!best) return null;
  // The search finds the inner face; expand to the full face box.
  const fw = best.fw * 1.55, fh = 1.32 * fw;
  const top = best.cy - 0.48 * fh;
  return { cx: best.cx, cy: top + fh / 2, w: fw, h: fh, top,
           rx: fw / 2 * 1.06, ry: fh / 2 * 1.06 };
}

// Head-and-shoulders shape around a face: head ellipse (hair + ears)
// plus shoulders widening downwards, minus saturated green clutter.
function shapeSubject(view, face) {
  const { W, H, data } = view;
  const subject = new Uint8Array(W * H);
  const chin = face.top + face.h;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const hdx = (x - face.cx) / (0.58 * face.w);
    const hdy = (y - (face.top + 0.52 * face.h)) / (0.58 * face.h);
    const head = hdx * hdx + hdy * hdy < 1;
    const dx = Math.abs(x - face.cx);
    const half = Math.min(1.55 * face.w, 0.55 * face.w + (y - chin) * 0.9);
    const shoulders = y > chin - 0.12 * face.h + 0.18 * dx &&
                      y > chin - 0.35 * face.h && dx < half;
    if (!head && !shoulders) continue;
    const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
    if (g > r + 25 && g > b + 25) continue;              // green railing etc.
    // Red-brick background peeking beside the hair is not the person.
    if (head && !shoulders && y < face.cy && dx > 0.42 * face.w &&
        r > 110 && r - g > 45) continue;
    subject[i] = 1;
  }
  return subject;
}

// Face finding with a YCbCr skin test (works for light and dark skin).
function findFace(view, subject) {
  const { W, H, data } = view;
  // Is the photo basically black-and-white?
  let rangeSum = 0;
  for (let i = 0; i < W * H; i += 7) {
    const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
    rangeSum += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const isBW = rangeSum / Math.ceil(W * H / 7) < 16;
  const cand = new Uint8Array(W * H);
  if (isBW) {
    const ls = [];
    for (let i = 0; i < W * H; i++) if (!subject || subject[i]) ls.push(lum(data, i * 4));
    const cut = percentile(sortedOf(ls), 0.62);
    for (let y = 0; y < H * 0.7; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if ((!subject || subject[i]) && lum(data, i * 4) > cut) cand[i] = 1;
    }
  } else {
    const skinL = [];
    const isSkin = i => {
      const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
      const Y = .299*r + .587*g + .114*b;
      const Cb = 128 - .1687*r - .3313*g + .5*b;
      const Cr = 128 + .5*r - .4187*g - .0813*b;
      return Y > 30 && Cr > 136 && Cr < 178 && Cb > 80 && Cb < 132 && r > b;
    };
    for (let i = 0; i < W * H; i++)
      if ((!subject || subject[i]) && isSkin(i)) { cand[i] = 1; skinL.push(lum(data, i * 4)); }
    if (!skinL.length) return null;
    // Drop brown hair: keep only brighter skin.
    const cut = 0.55 * percentile(sortedOf(skinL), 0.90);
    for (let i = 0; i < W * H; i++) if (cand[i] && lum(data, i * 4) <= cut) cand[i] = 0;
  }
  // Connected blobs, scored for face-likeness.
  let subjTop = H;
  if (subject) for (let i = 0; i < W * H; i++) if (subject[i]) { subjTop = (i / W) | 0; break; }
  const seen = new Uint8Array(W * H), minSize = Math.max(30, W * H * 0.0004);
  let best = null, bestScore = -1;
  for (let i = 0; i < W * H; i++) {
    if (!cand[i] || seen[i]) continue;
    const comp = [], st = [i]; seen[i] = 1;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    while (st.length) {
      const j = st.pop(); comp.push(j);
      const x = j % W, y = (j / W) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (cand[n] && !seen[n]) { seen[n] = 1; st.push(n); }
      }
    }
    if (comp.length < minSize) continue;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, aspect = bh / bw;
    const shape = (aspect >= 0.7 && aspect <= 3 ? 1 : 0.35) *
      (comp.length / (bw * bh) > 0.4 ? 1 : comp.length / (bw * bh) > 0.25 ? 0.6 : 0.3);
    const cx = (x0 + x1) / 2;
    let score = Math.sqrt(comp.length) * shape;
    if (x0 <= 0 || x1 >= W - 1 || y0 <= 0 || y1 >= H - 1) score *= 0.12;
    if (comp.length > 0.25 * W * H) score *= 0.1;
    score *= Math.max(0.2, 1 - Math.abs(cx / W - 0.5) * 1.2);          // centrality
    score *= Math.max(0.15, 1 - (y0 - subjTop) / H);                    // near subject top
    if (score > bestScore) { bestScore = score; best = { comp, x0, x1, y0, y1 }; }
  }
  if (!best) return null;
  // Size the face from the top 45% of rows, before it widens into
  // neck, shoulders or a hand.
  const rows = new Map();
  for (const j of best.comp) {
    const x = j % W, y = (j / W) | 0;
    if (!rows.has(y)) rows.set(y, [x, x]);
    const r = rows.get(y); r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x);
  }
  const cutY = best.y0 + 0.45 * (best.y1 - best.y0);
  const widths = [], centres = [];
  for (const [y, r] of rows) if (y <= cutY) { widths.push(r[1] - r[0] + 1); centres.push((r[0] + r[1]) / 2); }
  const fw = Math.max(8, percentile(sortedOf(widths), 0.70));
  const fh = 1.32 * fw;
  const cx = centres.reduce((a, b) => a + b, 0) / centres.length;
  const top = best.y0 - 0.08 * fw;
  return { cx, cy: top + fh / 2, w: fw, h: fh, top, rx: fw / 2 * 1.06, ry: fh / 2 * 1.06 };
}

// ---------- show state ----------
const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
let W = 0, H = 0, horizon = 0, skyline = null;
let analysis = null;              // photo analysis result
let drones = [];                  // every drone in the show
let portrait = null;              // portrait box on screen
let nameText = "";
let startAt = performance.now();  // loop clock origin
let loopOffset = parseFloat(params.get("t")) || 0;   // ?t= for testing
const LOOP = 27;
const loopTime = now => ((now - startAt) / 1000 + loopOffset) % LOOP;

// Integral image for fast patch averages.
function integral(src, Wd, Hd) {
  const out = new Float64Array((Wd + 1) * (Hd + 1));
  for (let y = 0; y < Hd; y++) {
    let row = 0;
    for (let x = 0; x < Wd; x++) {
      row += src[y * Wd + x];
      out[(y + 1) * (Wd + 1) + x + 1] = out[y * (Wd + 1) + x + 1] + row;
    }
  }
  return out;
}
function boxSum(ii, Wd, Hd, x0, y0, x1, y1) {
  x0 = clamp(Math.round(x0), 0, Wd); x1 = clamp(Math.round(x1), 0, Wd);
  y0 = clamp(Math.round(y0), 0, Hd); y1 = clamp(Math.round(y1), 0, Hd);
  if (x1 <= x0 || y1 <= y0) return [0, 0];
  const s = ii[y1 * (Wd + 1) + x1] - ii[y0 * (Wd + 1) + x1]
          - ii[y1 * (Wd + 1) + x0] + ii[y0 * (Wd + 1) + x0];
  return [s, (x1 - x0) * (y1 - y0)];
}

// ---------- skyline (pre-rendered once, drawn over everything) ----------
function buildSkyline() {
  skyline = document.createElement("canvas");
  const dpr = Math.min(2, devicePixelRatio || 1);
  skyline.width = W * dpr; skyline.height = H * dpr;
  const c = skyline.getContext("2d"); c.scale(dpr, dpr);
  horizon = H * 0.965;
  // faint city glow behind the buildings
  const glow = c.createLinearGradient(0, H * 0.80, 0, horizon);
  glow.addColorStop(0, "rgba(70,35,90,0)");
  glow.addColorStop(1, "rgba(90,45,80,0.45)");
  c.fillStyle = glow; c.fillRect(0, H * 0.80, W, horizon - H * 0.80);
  // buildings side by side with lit windows
  const wScale = clamp(W / 1100, 0.45, 1);
  let x = -10;
  while (x < W + 10) {
    const bw = (18 + Math.random() * 55) * wScale;
    const bh = H * (0.03 + Math.random() * Math.random() * (W > H ? 0.10 : 0.07));
    const top = horizon - bh;
    c.fillStyle = "#030306"; c.fillRect(x, top, bw, bh);
    if (Math.random() < 0.12) c.fillRect(x + bw / 2 - 1, top - H * 0.025, 2, H * 0.025); // antenna
    for (let wy = top + 4; wy < horizon - 4; wy += 7)
      for (let wx = x + 3; wx < x + bw - 3; wx += 6)
        if (Math.random() < 0.06) {
          c.fillStyle = `rgba(255,${190 + Math.random() * 50 | 0},120,${0.25 + Math.random() * 0.35})`;
          c.fillRect(wx, wy, 2, 2);
        }
    x += bw + 1 + Math.random() * 4;
  }
  c.fillStyle = "#000"; c.fillRect(0, horizon, W, H - horizon);
}

// ---------- drone placement ----------
function buildDrones() {
  drones = []; portrait = null;
  if (!analysis) return;
  const A = analysis, AW = A.AW, AH = A.AH, face = A.face;
  // Layout: portrait + name block hovering above the skyline.
  const textH = nameText ? Math.min(H * 0.06, W * 0.1) : 0;
  const gap = nameText ? H * 0.02 : 0;
  const room = horizon - H * (W > H ? 0.14 : 0.11);
  const scale = Math.min(W * 0.9 / AW, (room - textH - gap) / AH);
  const pw = AW * scale, ph = AH * scale;
  const spare = room - ph - gap - textH;
  let top = W > H ? spare - H * 0.04 : spare * 0.45;
  top = Math.max(H * 0.025, top);
  const left = (W - pw) / 2;
  portrait = { left, top, w: pw, h: ph, scale, textH, gap,
               blockH: ph + gap + textH,
               cx: W / 2, cy: top + (ph + gap + textH) * 0.47 };
  const toScreen = (x, y) => [left + x * scale, top + y * scale];

  // Spacing tuned so the face is a dense grid of sharp dots.
  const sp = Math.max(5, 0.8 * Math.sqrt(A.skinArea * scale * scale /
    (2400 * 0.62 * clamp(pw / 900, 0.6, 1))));
  const rad = Math.max(1, Math.round(sp / scale * 0.4));   // colour patch radius, photo px
  const R = Math.max(1.4, sp * 0.2);                        // drone dot radius

  // Patch statistics via integral images.
  const chan = k => { const a = new Float32Array(AW * AH);
    for (let i = 0; i < AW * AH; i++) a[i] = A.px[i * 3 + k]; return a; };
  const iiR = integral(chan(0), AW, AH), iiG = integral(chan(1), AW, AH),
        iiB = integral(chan(2), AW, AH), iiL = integral(A.L, AW, AH),
        iiSkin = integral(A.skin, AW, AH);
  const darkMask = new Float32Array(AW * AH), whiteMask = new Float32Array(AW * AH);
  for (let i = 0; i < AW * AH; i++) {
    if (A.L[i] < A.FACE_L * 0.38) darkMask[i] = 1;
    const r = A.px[i*3], g = A.px[i*3+1], b = A.px[i*3+2];
    if (A.L[i] > 0.78 && Math.max(r,g,b) - Math.min(r,g,b) < 60) whiteMask[i] = 1;
  }
  const iiDark = integral(darkMask, AW, AH), iiWhite = integral(whiteMask, AW, AH);
  const patch = (x, y) => {
    const [sr, n] = boxSum(iiR, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    if (!n) return null;
    const [sg] = boxSum(iiG, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    const [sb] = boxSum(iiB, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    const [sl] = boxSum(iiL, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    const [sk] = boxSum(iiSkin, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    const [dk] = boxSum(iiDark, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    const [wh] = boxSum(iiWhite, AW, AH, x - rad, y - rad, x + rad + 1, y + rad + 1);
    return { r: sr / n, g: sg / n, b: sb / n, L: sl / n,
             skinFrac: sk / n, darkFrac: dk / n, whiteFrac: wh / n };
  };
  const inFace = (x, y) => { const dx = (x - face.cx) / face.rx, dy = (y - face.cy) / face.ry;
    return dx * dx + dy * dy < 1; };
  const bustAt = (x, y) => x >= 0 && y >= 0 && x < AW && y < AH && A.bust[(y | 0) * AW + (x | 0)];

  // Rich, bright drone colour from the patch's average photo colour.
  function droneColour(p, kind) {
    let r = p.r * 1.22 + 22, g = p.g * 1.22 + 16, b = p.b * 1.22 + 20;
    const mean = (r + g + b) / 3;
    r = Math.max(0, mean + (r - mean) * 1.18);
    g = Math.max(0, mean + (g - mean) * 1.18);
    b = Math.max(0, mean + (b - mean) * 1.18);
    const mx = Math.max(r, g, b, 1), k = 255 / mx;
    r *= k; g *= k; b *= k;
    if (kind === "line") {           // lifted toward white so lines read
      r = r * 0.62 + 255 * 0.3; g = g * 0.62 + 255 * 0.3; b = b * 0.62 + 255 * 0.3;
    } else {
      const v = Math.min(1, 0.38 + 0.82 * Math.pow(p.L, 1.05));
      r *= v; g *= v; b *= v;
    }
    return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
  }

  // Spatial hash so drones never sit closer than allowed.
  const hash = new Map(), cell = sp;
  const key = (x, y) => (x / cell | 0) + "," + (y / cell | 0);
  function tooClose(x, y, minDist) {
    const cx = x / cell | 0, cy = y / cell | 0;
    for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
      const list = hash.get(i + "," + j); if (!list) continue;
      for (const d of list) if ((d.tx - x) ** 2 + (d.ty - y) ** 2 < minDist * minDist) return true;
    }
    return false;
  }
  function addDrone(sx, sy, colour, kind, photoX, photoY, p) {
    const fade = 0.12 + 0.88 * smooth((AH * 0.985 - photoY) / (AH * 0.2));
    const d = { tx: sx, ty: sy, colour, kind, alpha: fade, R,
                d: Math.random() * 0.22, px: photoX, py: photoY,
                eye: false, swayW: 0, side: photoX < face.cx ? -1 : 1 };
    // Hair sway weight: non-face dark drones, more lower + further out.
    if (kind !== "name" && !inFace(photoX, photoY) && p && p.L < 0.35) {
      const down = clamp((photoY - A.subjectTop) / Math.max(1, face.h * 1.6), 0, 1);
      const dx = (photoX - face.cx) / face.rx, dy = (photoY - face.cy) / face.ry;
      d.swayW = down * smooth((Math.sqrt(dx * dx + dy * dy) - 0.9) / 0.8);
    }
    // Eye drones: face, upper 12-50% of the face box, dark + eye-white.
    if (inFace(photoX, photoY) && p) {
      const fy = (photoY - face.top) / face.h;
      if (fy > 0.12 && fy < 0.50 && p.darkFrac > 0.04 && p.whiteFrac > 0.02) d.eye = true;
    }
    drones.push(d);
    const k = key(sx, sy);
    if (!hash.has(k)) hash.set(k, []);
    hash.get(k).push(d);
    return d;
  }

  // 1) Silhouette: evenly along the real edge against the background.
  const edge = [];
  let cenX = 0, cenY = 0, cenN = 0;
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++)
    if (A.bust[y * AW + x]) { cenX += x; cenY += y; cenN++; }
  cenX /= cenN; cenY /= cenN;
  for (let y = 1; y < AH - 1; y++) for (let x = 1; x < AW - 1; x++) {
    const i = y * AW + x;
    if (!A.bust[i]) continue;
    if (A.shapeBased && y > face.top + face.h * 1.25) continue;
    if (!A.subject[i - 1] || !A.subject[i + 1] || !A.subject[i - AW] || !A.subject[i + AW])
      edge.push([x, y, Math.atan2(y - cenY, x - cenX)]);
  }
  edge.sort((a, b) => a[2] - b[2]);
  for (const [x, y] of edge) {
    const [sx, sy] = toScreen(x, y);
    if (tooClose(sx, sy, 0.92 * sp)) continue;
    // Colour from a point inside the edge, so there's no bright rim.
    const vx = cenX - x, vy = cenY - y, vl = Math.hypot(vx, vy) || 1;
    const p = patch(x + vx / vl * 2.2 * rad, y + vy / vl * 2.2 * rad) || patch(x, y);
    if (p) addDrone(sx, sy, droneColour(p, inFace(x, y) || p.skinFrac > 0.5 ? "skin" : "line"),
                    "edge", x, y, p);
  }

  // Face clarity: gaps draw the eyes, brows, nostrils and smile.
  function isGap(x, y, p) {
    if (!inFace(x, y)) return false;
    if (p.L < A.FACE_L * 0.66) return true;
    const [sl, n] = boxSum(iiL, AW, AH, x - 8, y - 8, x + 9, y + 9);
    const local = n ? sl / n : p.L;
    // Lips stay lit.
    const mx = Math.max(p.r, p.g, p.b), mn = Math.min(p.r, p.g, p.b);
    const sat = mx ? (mx - mn) / mx : 0;
    let hue = 0;
    if (mx !== mn) {
      if (mx === p.r) hue = (60 * ((p.g - p.b) / (mx - mn)) + 360) % 360;
      else if (mx === p.g) hue = 60 * ((p.b - p.r) / (mx - mn)) + 120;
      else hue = 60 * ((p.r - p.g) / (mx - mn)) + 240;
    }
    const fyMouth = (y - face.top) / face.h;
    const lips = (hue < 15 || hue > 335) && sat > 0.3 &&
                 fyMouth > 0.60 && fyMouth < 0.88 && p.darkFrac < 0.3;
    if (lips) return false;
    return p.darkFrac > 0.22 || p.L < 0.83 * local;
  }

  // 2) Skin fill: a clean even hex grid over face and skin.
  const rowStep = sp * 0.866;
  let row = 0;
  for (let sy = top + rowStep / 2; sy < top + ph; sy += rowStep, row++) {
    for (let sx = left + (row % 2 ? sp / 2 : 0) + sp / 2; sx < left + pw; sx += sp) {
      const x = (sx - left) / scale, y = (sy - top) / scale;
      if (!bustAt(x, y)) continue;
      const p = patch(x, y); if (!p) continue;
      const faceHere = inFace(x, y);
      if (!faceHere && p.skinFrac <= 0.5) continue;
      if (!faceHere && y > face.top + face.h * 1.12) continue;  // chest: lines, not fill
      if (isGap(x, y, p)) {
        // Hidden eyelid drone over dark eye spots, lights only on a blink.
        const fy = (y - face.top) / face.h;
        if (faceHere && fy > 0.12 && fy < 0.50 && p.darkFrac > 0.15 &&
            !tooClose(sx, sy, 0.62 * sp)) {
          const skinP = { r: A.faceAvg[0], g: A.faceAvg[1], b: A.faceAvg[2], L: A.FACE_L };
          const d = addDrone(sx, sy, droneColour(skinP, "skin"), "eyelid", x, y, p);
          d.alpha = 0;
        }
        continue;
      }
      if (tooClose(sx, sy, 0.62 * sp)) continue;
      addDrone(sx, sy, droneColour(p, "skin"), "skin", x, y, p);
    }
  }

  // 3) Hair and clothes as lines: strongest brightness gradients first.
  const blur = new Float32Array(AW * AH);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < AW && ny < AH) { s += A.L[ny * AW + nx]; n++; }
    }
    blur[y * AW + x] = s / n;
  }
  const grads = [];
  for (let y = 1; y < AH - 1; y++) for (let x = 1; x < AW - 1; x++) {
    const i = y * AW + x;
    if (!A.bust[i] || inFace(x, y)) continue;
    if (A.skin[i] && y <= face.top + face.h * 1.12) continue;
    if (A.shapeBased && y > face.top + face.h &&
        (!A.bust[i-1] || !A.bust[i+1] || !A.bust[i-AW] || !A.bust[i+AW])) continue;
    const gx = blur[i + 1] - blur[i - 1], gy = blur[i + AW] - blur[i - AW];
    grads.push([Math.hypot(gx, gy), x, y]);
  }
  if (grads.length) {
    const cut = percentile(sortedOf(grads.map(g => g[0])), 0.62);
    const strong = grads.filter(g => g[0] >= cut).sort((a, b) => b[0] - a[0]);
    for (const [, x, y] of strong) {
      const [sx, sy] = toScreen(x, y);
      if (tooClose(sx, sy, 0.98 * sp)) continue;
      const p = patch(x, y); if (!p) continue;
      addDrone(sx, sy, droneColour(p, "line"), "line", x, y, p);
    }
  }

  // Hair texture: sparse dim dots through the hair mass so the top of
  // the head reads as hair, not empty sky inside an outline.
  {
    const stepH = sp * 1.25;
    let rrow = 0;
    for (let sy = top + stepH / 2; sy < top + ph * 0.55; sy += stepH * 0.866, rrow++) {
      for (let sx = left + (rrow % 2 ? stepH / 2 : 0); sx < left + pw; sx += stepH) {
        const x = (sx - left) / scale, y = (sy - top) / scale;
        if (!bustAt(x, y)) continue;
        if (y > face.top + face.h * 0.42) continue;
        const p = patch(x, y); if (!p || p.L > 0.42 || p.skinFrac > 0.3) continue;
        if (tooClose(sx, sy, 0.9 * sp)) continue;
        const d = addDrone(sx, sy, droneColour(p, "line"), "line", x, y, p);
        d.alpha *= 0.85;
      }
    }
  }

  // Name in single-stroke drone letters under the portrait.
  if (nameText && textH > 0) {
    const name = nameText.toUpperCase().slice(0, 24);
    let unit = textH / 6;
    const widthUnits = name.length * 4 + (name.length - 1) * 1.6;
    if (widthUnits * unit > W * 0.82) unit = W * 0.82 / widthUnits;
    const step = 0.78;                       // font units between drones
    const totalW = widthUnits * unit;
    const x0 = (W - totalW) / 2, y0 = top + ph + gap;
    const placed = [];
    [...name].forEach((ch, ci) => {
      const glyph = GLYPHS[ch]; if (!glyph) return;
      const gx = x0 + ci * 5.6 * unit;
      for (const stroke of glyph) {
        // Walk along the polyline, dropping a drone every step.
        let carry = 0;
        for (let s = 0; s < stroke.length - 1; s++) {
          const [ax, ay] = stroke[s], [bx, by] = stroke[s + 1];
          const len = Math.hypot(bx - ax, by - ay);
          if (len === 0) { placed.push([gx + ax * unit, y0 + ay * unit]); continue; }
          for (let dpos = carry; dpos <= len; dpos += step) {
            const t = dpos / len;
            placed.push([gx + (ax + (bx - ax) * t) * unit, y0 + (ay + (by - ay) * t) * unit]);
          }
          carry = (carry + Math.ceil((len - carry) / step) * step) - len;
          if (carry < 0) carry = 0;
        }
        const last = stroke[stroke.length - 1];
        placed.push([gx + last[0] * unit, y0 + last[1] * unit]);
      }
    });
    const minD = 0.7 * step * unit, kept = [];
    for (const [sx, sy] of placed) {
      if (kept.some(([kx, ky]) => (kx - sx) ** 2 + (ky - sy) ** 2 < minD * minD)) continue;
      kept.push([sx, sy]);
      const d = addDrone(sx, sy, [255, 196, 140], "name", face.cx, AH, null);
      d.alpha = 1; d.R = R;
    }
  }

  assignLaunchAndGlobe();
  window.__droneShow = { count: drones.length, sp, portrait, drones,
    face: { cx: face.cx, cy: face.cy, w: face.w, h: face.h },
    analysis: { AW, AH, FACE_L: A.FACE_L, skinArea: A.skinArea } };
}

// Launch spots behind the skyline + globe points matched to the picture.
function assignLaunchAndGlobe() {
  const N = drones.length; if (!N) return;
  const cols = Math.ceil(N / 10);
  [...drones].sort((a, b) => a.tx - b.tx).forEach((d, i) => {
    const col = Math.floor(i / 10), row = i % 10;
    d.lx = W * 0.06 + (cols > 1 ? col / (cols - 1) : 0.5) * W * 0.88;
    d.ly = H * 0.975 + row * H * 0.0016;
  });
  // Fibonacci sphere points.
  const sphere = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / Math.max(1, N - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y)), th = golden * i;
    sphere.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r });
  }
  // Pair by bands: split both sorted-by-y lists, sort each band by x.
  const bands = Math.max(1, Math.round(Math.sqrt(N) / 1.4));
  const byYDrone = [...drones].sort((a, b) => a.ty - b.ty);
  const byYSphere = [...sphere].sort((a, b) => a.y - b.y);
  for (let b = 0; b < bands; b++) {
    const lo = Math.floor(b * N / bands), hi = Math.floor((b + 1) * N / bands);
    const dBand = byYDrone.slice(lo, hi).sort((a, c) => a.tx - c.tx);
    const sBand = byYSphere.slice(lo, hi).sort((a, c) => a.x - c.x);
    dBand.forEach((d, i) => { d.gx = sBand[i].x; d.gy = sBand[i].y; d.gz = sBand[i].z; });
  }
}

// ---------- fireworks (behind the drones, never on the face) ----------
let rockets = [], sparks = [], flashes = [], nextLaunch = 0;
const PALETTES = [[0,30],[45,55],[120,160],[190,210],[280,320],[330,350]];
function portraitBox() {
  if (!portrait) return null;
  const pad = Math.min(W, H) * 0.10;
  return { x0: portrait.left - pad, x1: portrait.left + portrait.w + pad,
           y0: portrait.top - pad, y1: portrait.top + portrait.blockH + pad };
}
function launchRocket(tNow, silent) {
  const box = portraitBox();
  let tx = W / 2, ty = horizon * 0.3;
  for (let tries = 0; tries < 30; tries++) {
    tx = W * (0.04 + Math.random() * 0.92);
    ty = horizon * (0.08 + Math.random() * 0.72);
    if (!box || tx < box.x0 || tx > box.x1 || ty < box.y0 || ty > box.y1) break;
  }
  const flight = 0.9 + Math.random() * 0.6;
  rockets.push({ x0: tx + (Math.random() - 0.5) * W * 0.06, y0: horizon,
                 x1: tx, y1: ty, t: 0, flight, silent: !!silent });
  if (!silent) soundLaunch(tx, flight);
}
function burst(x, y, silent) {
  const willow = Math.random() < 0.18;
  const ring = !willow && Math.random() < 0.30;
  const n = 110 + Math.random() * 80 | 0;
  const baseSpeed = Math.min(W, H) * (0.2 + Math.random() * 0.12);
  const pal = PALETTES[Math.random() * PALETTES.length | 0];
  const hue = pal[0] + Math.random() * (pal[1] - pal[0]);
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const speed = ring ? baseSpeed : baseSpeed * Math.sqrt(Math.random());
    sparks.push({ x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      life: 0, max: willow ? 2.6 + Math.random() : 1.3 + Math.random() * 0.9,
      drag: willow ? 1.6 : 1.1,
      colour: willow ? "255,200,120" : null, hue: hue + (Math.random() - 0.5) * 14 });
  }
  flashes.push({ x, y, t: 0 });
  if (!silent) soundBurst(x, willow);
}
function updateFireworks(dt, tLoop, nowMs) {
  if (nowMs >= nextLaunch) {
    launchRocket(tLoop, false);
    const busy = tLoop > 6 && tLoop < 20;
    if (busy && Math.random() < 0.4) launchRocket(tLoop, false);
    nextLaunch = nowMs + (busy ? 300 + Math.random() * 500 : 900 + Math.random() * 1300);
  }
  stepFireworks(dt);
}
function stepFireworks(dt) {
  for (const r of rockets) {
    r.t += dt;
    if (r.t >= r.flight && !r.done) { r.done = true; burst(r.x1, r.y1, r.silent); }
  }
  rockets = rockets.filter(r => !r.done);
  for (const s of sparks) {
    s.life += dt;
    const dragK = Math.exp(-s.drag * dt);
    s.vx *= dragK; s.vy = s.vy * dragK + H * 0.09 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
  }
  sparks = sparks.filter(s => s.life < s.max);
  for (const f of flashes) f.t += dt;
  flashes = flashes.filter(f => f.t < 0.6);
}
function drawFireworks() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";       // additive blending
  for (const f of flashes) {
    const r = Math.min(W, H) * 0.32, a = 0.22 * (1 - f.t / 0.6);
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
    g.addColorStop(0, `rgba(255,230,190,${a})`);
    g.addColorStop(1, "rgba(255,230,190,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.lineCap = "round"; ctx.lineWidth = 1.8;
  for (const r of rockets) {
    const u = clamp(r.t / r.flight, 0, 1), e = 1 - (1 - u) * (1 - u);  // ease-out
    const x = lerp(r.x0, r.x1, e), y = lerp(r.y0, r.y1, e);
    ctx.strokeStyle = "rgba(255,220,180,0.8)";
    ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x, y); ctx.stroke();
  }
  for (const s of sparks) {
    let a = Math.pow(1 - s.life / s.max, 1.5);
    if (s.life > s.max * 0.6) a *= 0.6 + 0.4 * Math.sin(40 * s.life);   // crackling
    ctx.strokeStyle = s.colour ? `rgba(${s.colour},${a})`
                               : `hsla(${s.hue},100%,64%,${a})`;
    ctx.beginPath();
    ctx.moveTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07);
    ctx.lineTo(s.x, s.y); ctx.stroke();
  }
  ctx.restore();
}

// ---------- firecracker sound (synthesized, no sound files) ----------
let audio = null, soundOn = false;
const SOUND_ON_PATH = "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z";
const SOUND_OFF_PATH = "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z";
function ensureAudio() {
  if (audio) { if (audio.ctx.state === "suspended") audio.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ac = new AC();
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 6;
  const master = ac.createGain(); master.gain.value = 0.7;
  master.connect(comp); comp.connect(ac.destination);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  audio = { ctx: ac, master, noiseBuf };
}
function panNode(x) {
  const p = audio.ctx.createStereoPanner ? audio.ctx.createStereoPanner() : null;
  if (p) { p.pan.value = clamp((x / W) * 2 - 1, -1, 1); p.connect(audio.master); return p; }
  return audio.master;
}
function noiseBurst(x, when, dur, filterType, f0, f1, gain) {
  const ac = audio.ctx, src = ac.createBufferSource();
  src.buffer = audio.noiseBuf; src.loop = true;
  const flt = ac.createBiquadFilter(); flt.type = filterType;
  flt.frequency.setValueAtTime(f0, when);
  flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), when + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + dur);
  src.connect(flt); flt.connect(g); g.connect(panNode(x));
  src.start(when, Math.random()); src.stop(when + dur + 0.05);
}
function soundLaunch(x, flight) {
  if (!soundOn || !audio) return;
  const ac = audio.ctx, now = ac.currentTime;
  if (Math.random() < 0.55) {                       // rising whistle
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(700 + Math.random() * 300, now);
    osc.frequency.exponentialRampToValueAtTime(1800 + Math.random() * 900, now + flight);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + flight);
    osc.connect(g); g.connect(panNode(x));
    osc.start(now); osc.stop(now + flight + 0.05);
  }
  noiseBurst(x, now, flight, "bandpass", 2500, 5000, 0.05);   // hiss
}
function soundBurst(x, willow) {
  if (!soundOn || !audio) return;
  const ac = audio.ctx;
  const delay = 0.04 + Math.random() * 0.18;        // farther = later, quieter
  const vol = 1 - delay;
  const when = ac.currentTime + delay;
  const osc = ac.createOscillator(), g = ac.createGain();      // thump
  osc.type = "sine";
  osc.frequency.setValueAtTime(95, when);
  osc.frequency.exponentialRampToValueAtTime(38, when + 0.45);
  g.gain.setValueAtTime(0.55 * vol, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + 0.45);
  osc.connect(g); g.connect(panNode(x));
  osc.start(when); osc.stop(when + 0.5);
  noiseBurst(x, when, 1.2 + Math.random() * 0.8, "lowpass", 1200, 160, 0.4 * vol); // rumble
  noiseBurst(x, when, 0.12, "highpass", 3000, 3000, 0.35 * vol);                   // crack
  if (willow || Math.random() < 0.35) {             // crackle pops
    const pops = 26 + Math.random() * 30 | 0;
    const start = when + (willow ? 1.4 : 0.8);
    for (let i = 0; i < pops; i++)
      noiseBurst(x + (Math.random() - 0.5) * W * 0.1,
                 start + Math.random() * 1.1, 0.012 + Math.random() * 0.02,
                 "highpass", 4000, 4000, 0.10 * vol);
  }
}
function setSound(on, remember) {
  soundOn = on;
  document.getElementById("soundPath").setAttribute("d", on ? SOUND_ON_PATH : SOUND_OFF_PATH);
  if (remember) try { localStorage.setItem("droneShowSound", on ? "1" : "0"); } catch (e) {}
  if (on) ensureAudio();
}

// ---------- the show: 27 second loop ----------
function blinkAmount(t) {
  const m = t % 15.5;
  for (const start of [1.2, 5.1, 5.45, 9.6, 13.4]) {
    const u = (m - start) / 0.26;
    if (u >= 0 && u <= 1) return Math.pow(Math.sin(Math.PI * u), 0.7);
  }
  return 0;
}
function render(t) {
  // Sky, repainted every frame (no trails).
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#010207"); sky.addColorStop(1, "#0a0b1a");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  drawFireworks();
  if (portrait && drones.length) {
    // Globe rotation: exactly one turn each time it forms.
    const rot = Math.PI * 2 * (sstep((t - 1.5) / 6.5) + sstep((t - 19.6) / 6.5));
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    const globeR = 0.4 * Math.min(portrait.w, portrait.blockH);
    // Alive while holding: breathing + blinking, faded in/out gently.
    const holdAmt = smooth((t - 8.3) / 1.0) * (1 - smooth((t - 18.3) / 1.0));
    const breathe = 1 + holdAmt * 0.007 * Math.sin(Math.PI * 2 * t / 4.8);
    const lift = holdAmt * -0.003 * portrait.h;
    const face = analysis.face;
    const pivotX = portrait.left + face.cx * portrait.scale;
    const pivotY = portrait.top + (face.top + face.h) * portrait.scale;
    const blink = blinkAmount(t) * holdAmt;
    const skinCol = analysis.faceAvg;
    for (const d of drones) {
      // Globe position with perspective; far side dimmer.
      const gx = d.gx * cosR + d.gz * sinR;
      const gz = -d.gx * sinR + d.gz * cosR;
      const persp = 1 / (1.6 - gz * 0.5);
      const globeX = portrait.cx + gx * globeR * persp * 1.25;
      const globeY = portrait.cy - d.gy * globeR * persp * 1.25;
      const globeA = 0.35 + 0.65 * (gz + 1) / 2;
      // Portrait position with breathing, hair sway.
      let px = pivotX + (d.tx - pivotX) * breathe;
      let py = pivotY + (d.ty - pivotY) * breathe + lift;
      if (d.swayW > 0 && holdAmt > 0) {
        const w = d.swayW * holdAmt;
        px += w * (3.4 * Math.sin(1.1 * t - d.ty * 0.011) + Math.sin(2.3 * t + d.ty * 0.03))
            + w * d.side * 1.1 * Math.sin(0.55 * t - d.ty * 0.0055);
        py += w * 0.6 * Math.sin(1.1 * t - d.ty * 0.011 + 1.3);
      }
      // Timeline: every position/brightness continuous, nothing jumps.
      const q = (t0, t1) => sstep(((t - t0) / (t1 - t0) - d.d) / (1 - d.d));
      let x, y, alpha;
      if (t < 1.2) {                       // lights on at launch spots
        x = d.lx; y = d.ly;
        alpha = 0.5 * sstep((t - d.d * 2.5) / 0.5);
      } else if (t < 4) {                  // lift off into the globe
        const u = q(1.2, 4);
        x = lerp(d.lx, globeX, u); y = lerp(d.ly, globeY, u);
        alpha = lerp(0.5, globeA, u);
      } else if (t < 4.8) {                // globe turns
        x = globeX; y = globeY; alpha = globeA;
      } else if (t < 8.3) {                // globe -> face
        const u = q(4.8, 8.3);
        x = lerp(globeX, px, u); y = lerp(globeY, py, u);
        alpha = lerp(globeA, 1, u);
      } else if (t < 19.3) {               // hold the portrait
        x = px; y = py; alpha = 1;
      } else if (t < 22.8) {               // portrait -> globe
        const u = q(19.3, 22.8);
        x = lerp(px, globeX, u); y = lerp(py, globeY, u);
        alpha = lerp(1, globeA, u);
      } else {                             // globe -> launch, fade out
        const u = q(22.8, 26.2);
        x = lerp(globeX, d.lx, u); y = lerp(globeY, d.ly, u);
        alpha = lerp(globeA, 0.5, u) * (1 - sstep((t - 26) / 1));
      }
      let a = alpha * (d.kind === "eyelid" ? blink : d.alpha);
      if (a <= 0.003) continue;
      let [r, g, b] = d.colour;
      if (d.eye && blink > 0) {            // eyelids close over the eyes
        r = lerp(r, skinCol[0], blink); g = lerp(g, skinCol[1], blink); b = lerp(b, skinCol[2], blink);
      }
      // Solid dot + brighter centre. No glow, no shadow, no blur.
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.fillStyle = `rgb(${r|0},${g|0},${b|0})`;
      ctx.beginPath(); ctx.arc(x, y, d.R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgb(${lerp(r,255,0.7)|0},${lerp(g,255,0.7)|0},${lerp(b,255,0.7)|0})`;
      ctx.beginPath(); ctx.arc(x, y, d.R * 0.58, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (skyline) ctx.drawImage(skyline, 0, 0, W, H);   // skyline over everything
}

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000); lastNow = now;
  const t = loopTime(now);
  updateFireworks(dt, t, now);
  render(t);
  requestAnimationFrame(frame);
}

// ---------- save a still of the held portrait ----------
function savePicture() {
  const savedRockets = rockets, savedSparks = sparks, savedFlashes = flashes;
  rockets = []; sparks = []; flashes = [];
  // A ring of 6 silent bursts around the portrait, opened ~0.55s.
  const cx = portrait ? portrait.cx : W / 2, cy = portrait ? portrait.cy : H * 0.4;
  const ringR = Math.min(W, H) * 0.42;
  for (let i = 0; i < 6; i++) {
    const ang = i / 6 * Math.PI * 2 + 0.4;
    const bx = clamp(cx + Math.cos(ang) * ringR * 1.25, W * 0.06, W * 0.94);
    const by = clamp(cy + Math.sin(ang) * ringR * 0.8, H * 0.08, horizon * 0.85);
    burst(bx, by, true);
  }
  for (let s = 0; s < 11; s++) stepFireworks(0.05);
  render(14);                              // held portrait, eyes open
  const name = (nameText || "drone").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  canvas.toBlob(blob => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name + "-drone-show.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, "image/png");
  rockets = savedRockets; sparks = savedSparks; flashes = savedFlashes;
}

// ---------- loading photos, name, UI ----------
function loadPhoto(src) {
  const img = new Image();
  img.onload = () => {
    analysis = analysePhoto(img);
    document.getElementById("welcome").hidden = true;
    buildDrones();
    startAt = performance.now(); loopOffset = parseFloat(params.get("t")) || 0;
  };
  img.onerror = () => { document.getElementById("welcome").hidden = false; };
  img.src = src;
}
function setName(name, remember) {
  nameText = (name || "").trim().slice(0, 24);
  if (remember) try { localStorage.setItem("droneShowName", nameText); } catch (e) {}
  buildDrones();
}
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  buildSkyline();
  buildDrones();
}
let resizeTimer = null;
addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120); });

const fileInput = document.getElementById("fileInput");
function choosePhoto() { fileInput.click(); }
fileInput.addEventListener("change", () => {
  const f = fileInput.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => loadPhoto(reader.result);
  reader.readAsDataURL(f);
  fileInput.value = "";
});
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => {
  e.preventDefault();
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => loadPhoto(reader.result);
  reader.readAsDataURL(f);
});
function askName() {
  const name = prompt("Name to write in drones under the portrait (empty for none):", nameText);
  if (name !== null) setName(name, true);
}
function replay() { startAt = performance.now(); loopOffset = 0; }
document.getElementById("btnPhoto").addEventListener("click", choosePhoto);
document.getElementById("btnName").addEventListener("click", askName);
document.getElementById("btnReplay").addEventListener("click", replay);
document.getElementById("btnSave").addEventListener("click", savePicture);
document.getElementById("btnSound").addEventListener("click", () => setSound(!soundOn, true));
document.getElementById("welcomeChoose").addEventListener("click", () => {
  const n = document.getElementById("welcomeName").value;
  if (n.trim()) setName(n, true);
  choosePhoto();
});
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  if (k === "u") choosePhoto();
  else if (k === "n") askName();
  else if (k === "r") replay();
  else if (k === "s") savePicture();
  else if (k === "m") setSound(!soundOn, true);
});
// Clicking the sky jumps straight to the reveal; any click can resume
// sound if it was left on (browsers need a click before audio).
canvas.addEventListener("click", () => {
  if (!soundOn && localStorage.getItem("droneShowSound") === "1") setSound(true, false);
  startAt = performance.now(); loopOffset = 4.8;
});
// Control bar fades out 2.8s after the last mouse move / tap.
const bar = document.getElementById("bar");
let idleTimer = null;
function wakeBar() {
  bar.classList.remove("idle");
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => bar.classList.add("idle"), 2800);
}
addEventListener("mousemove", wakeBar);
addEventListener("touchstart", wakeBar, { passive: true });
wakeBar();

window.__droneInternals = { drawScaled, removeBackground, findFace, analysePhoto };

// ---------- go ----------
(function init() {
  let storedName = null;
  try { storedName = localStorage.getItem("droneShowName"); } catch (e) {}
  nameText = params.has("name") ? params.get("name").slice(0, 24)
           : storedName !== null ? storedName
           : (window.PHOTO_NAME || "");
  resize();
  const photoSrc = params.get("photo") || window.PHOTO_SRC || "";
  if (photoSrc) loadPhoto(photoSrc);
  else document.getElementById("welcome").hidden = false;
  requestAnimationFrame(frame);
})();
