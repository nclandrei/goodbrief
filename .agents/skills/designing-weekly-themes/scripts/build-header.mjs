#!/usr/bin/env node
// Turns a painter animation into an email header GIF that fits the performance budget.
// Usage: node build-header.mjs <painter.gif> <header.gif> [--top <px>] [--height <px>]
//   [--max-bytes <n>] [--max-first-bytes <n>]
// Painter redraws every frame, so every pixel flickers and a GIF cannot store
// frame-to-frame differences. This keeps only the pixels that really move and
// freezes the rest to frame one (a cinemagraph), then compresses until the file and
// its first frame fit the budget. Prints a JSON report; exits 1 if over budget.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const [input, output] = args;
if (!input || !output || input === '--help') {
  console.log('Usage: node build-header.mjs <painter.gif> <header.gif> [--top <px>] [--height <px>] [--max-bytes 300000] [--max-first-bytes 100000]');
  process.exit(input === '--help' ? 0 : 1);
}
const option = (name, fallback) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : fallback);
const maxBytes = option('--max-bytes', 300_000);
const maxFirstBytes = option('--max-first-bytes', 100_000);

const source = sharp(input, { animated: true, pages: -1 });
const meta = await source.metadata();
const width = meta.width;
const pageHeight = meta.pageHeight ?? meta.height;
const frames = meta.pages ?? 1;
const height = Math.min(option('--height', Math.round(width / 1.5)), pageHeight);
const top = Math.max(0, Math.min(option('--top', Math.round((pageHeight - height) / 2)), pageHeight - height));
const delay = meta.delay ?? Array(frames).fill(200);
const raw = await source.ensureAlpha().raw().toBuffer();

// Crop every frame to the header band.
const size = width * height * 4;
const cropped = Buffer.alloc(size * frames);
for (let f = 0; f < frames; f++) {
  raw.copy(cropped, f * size, (f * pageHeight + top) * width * 4, (f * pageHeight + top + height) * width * 4);
}

// Per pixel: the largest change from frame one across the loop.
const change = new Float32Array(width * height);
for (let f = 1; f < frames; f++) {
  for (let p = 0; p < width * height; p++) {
    const a = p * 4, b = f * size + a;
    const d = Math.max(Math.abs(cropped[b] - cropped[a]), Math.abs(cropped[b + 1] - cropped[a + 1]), Math.abs(cropped[b + 2] - cropped[a + 2]));
    if (d > change[p]) change[p] = d;
  }
}
function boxBlur(values, radius) {
  const out = new Float32Array(values.length), tmp = new Float32Array(values.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0, n = 0;
    for (let k = -radius; k <= radius; k++) { const xx = x + k; if (xx >= 0 && xx < width) { sum += values[y * width + xx]; n++; } }
    tmp[y * width + x] = sum / n;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0, n = 0;
    for (let k = -radius; k <= radius; k++) { const yy = y + k; if (yy >= 0 && yy < height) { sum += tmp[yy * width + x]; n++; } }
    out[y * width + x] = sum / n;
  }
  return out;
}
// Painter's flicker is small, scattered noise; real motion is large and coherent.
// Blurring the change map separates the two, then a dilated, feathered mask keeps
// edges of moving things from freezing mid-stroke.
const smoothed = boxBlur(change, 3);
const moving = new Float32Array(width * height);
for (let p = 0; p < moving.length; p++) moving[p] = smoothed[p] > 48 ? 1 : 0;
const grown = boxBlur(moving, 8).map(v => (v > 0 ? 1 : 0));
const alpha = boxBlur(grown, 4);
let movingShare = 0;
for (const v of alpha) movingShare += v;
movingShare /= alpha.length;

const frozen = Buffer.alloc(size * frames);
for (let f = 0; f < frames; f++) {
  for (let p = 0; p < width * height; p++) {
    const a = p * 4, b = f * size + a, m = alpha[p];
    for (let c = 0; c < 3; c++) frozen[b + c] = Math.round(cropped[a + c] + m * (cropped[b + c] - cropped[a + c]));
    frozen[b + 3] = 255;
  }
}

// Mean colour of frame one: the header cell shows it until the GIF arrives.
let r = 0, g = 0, bl = 0;
for (let p = 0; p < width * height; p++) { r += frozen[p * 4]; g += frozen[p * 4 + 1]; bl += frozen[p * 4 + 2]; }
const hex = v => Math.round(v / (width * height)).toString(16).padStart(2, '0');
const posterColor = `#${hex(r)}${hex(g)}${hex(bl)}`;

const work = mkdtempSync(join(tmpdir(), 'gb-header-'));
// Fewer frames before harsher colours: a choppier loop looks better than a smeared one.
const ladder = [12, 8, 6].filter(count => count <= frames)
  .flatMap(count => [[count, 128, 30], [count, 128, 60], [count, 96, 80]])
  .concat([[Math.min(6, frames), 64, 100]]);
let report;
for (const [count, colours, lossy] of ladder) {
  const picks = Array.from({ length: count }, (_, i) => Math.floor((i * frames) / count));
  const pickedDelay = picks.map((pick, i) => {
    const end = i + 1 < count ? picks[i + 1] : frames;
    return delay.slice(pick, end).reduce((sum, d) => sum + d, 0);
  });
  const subset = Buffer.concat(picks.map(pick => frozen.subarray(pick * size, (pick + 1) * size)));
  const base = join(work, `base-${count}-${colours}.gif`);
  await sharp(subset, { raw: { width, height: height * count, channels: 4, pageHeight: height } })
    .gif({ colours, dither: 0.4, effort: 10, loop: 0, delay: pickedDelay, interFrameMaxError: 6, reuse: true })
    .toFile(base);
  execFileSync('gifsicle', ['-O3', `--lossy=${lossy}`, base, '-o', output]);
  const first = join(work, 'first.gif');
  execFileSync('gifsicle', [output, '#0', '-o', first]);
  report = {
    output, width, height, frames: count, sourceFrames: frames, top, colours, lossy, posterColor,
    movingShare: Number(movingShare.toFixed(3)),
    bytes: statSync(output).size, firstFrameBytes: statSync(first).size,
    budget: { maxBytes, maxFirstBytes },
  };
  if (report.bytes <= maxBytes && report.firstFrameBytes <= maxFirstBytes) break;
}
report.withinBudget = report.bytes <= maxBytes && report.firstFrameBytes <= maxFirstBytes;
writeFileSync(`${output}.json`, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report));
if (!report.withinBudget) {
  console.error(`Over budget: shrink the moving area (painter prompt: still background, one small moving subject) or lower --height.`);
  process.exit(1);
}
