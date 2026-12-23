#!/usr/bin/env node
// Photographs and films the spaces for their cards: node scripts/render-space-films.mjs [first letters of the names]...
// Without letters: all of them. Needs a fresh app/dist (npm run build), the dependencies of app/ and e2e/, and ffmpeg.
// Writes app/public/previews/<name>.webp (the card's picture) and app/public/previews/loops/<name>.mp4 (played on hover).
// Each film goes out and back, so it has no seam, and its picture is its first frame, so nothing jumps when it starts.
// The page's clock is held and moved on frame by frame: a slow or busy computer makes the same film, only later.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(root, 'e2e/package.json'))('@playwright/test');
const out = path.join(root, 'app/public/previews');
const work = mkdtempSync(path.join(os.tmpdir(), 'space-films-'));

/** Six movements, as drags of the mouse in pixels at `e` from 0 to 1. Dragging down lifts the camera. */
const TURN = 25;
const arc = (e) => (e * Math.PI) / 2;
const MOVES = {
  right: (e) => [TURN * e, 0],
  rise: (e, lift) => [0, lift * e],
  left: (e) => [-TURN * e, 0],
  curveDown: (e, lift) => [TURN * Math.sin(arc(e)), lift * Math.cos(arc(e))],
  sink: (e, lift) => [0, lift * (1 - e)],
  curveUp: (e, lift) => [-TURN * Math.sin(arc(e)), lift * (1 - Math.cos(arc(e)))],
};
// In this order no card moves like the one beside it or, in rows of three, four or five, like the one above it.
const ORDER = Object.keys(MOVES);

/** The part of the 1280 x 720 picture that a card shows. A style card shows the whole room. The closer the card, the less a camera may lift, or it loses the statue's head. */
const CLOSE = { x: 261, y: 115, width: 758, height: 426, lift: 24 };
const TEMPLE = { x: 289, y: 145, width: 702, height: 394, lift: 14 };
const MOMENT = { x: 344, y: 169, width: 592, height: 332, lift: 13 };
const WHOLE = { x: 0, y: 0, width: 1280, height: 720, lift: 28 };

const config = readFileSync(path.join(root, 'app/src/config/shrine.ts'), 'utf8');
const spaces = [...config.matchAll(/spaceId: '(\w+)'[\s\S]*?symbol: '(\w+)'[\s\S]*?kind: '(\w+)'/g)].map(([, id, symbol, kind]) => ({ id, symbol: symbol.toLowerCase(), kind }));
const STYLES = ['s1_forest', 's3_obsidian', 's9_circuiticus', 's4_crimson', 's11_liberty', 's6_cyber_violet', 's10_voxel', 's2_ivory', 's5_lagoon', 's7_cyber_blue', 's8_cogforge'];
const ANY_TOKEN = 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5';
const look = (id, styleId) => ({ [`gaf.look.${id}`]: JSON.stringify({ styleId, renderAppearance: 'photoreal', floorMode: 'water', hero: 'icon' }) });
const groups = [
  spaces.filter((s) => s.kind === 'Temple').map((s) => ({ name: `space_${s.symbol}`, to: `/s/${s.id}`, cut: TEMPLE, statue: true })),
  // MEW has no statue of its own yet, so its card shows its style.
  spaces.filter((s) => s.kind === 'Shrine' && s.symbol !== 'mew').map((s) => ({ name: `space_${s.symbol}`, to: `/s/${s.id}`, cut: CLOSE, statue: true })),
  ['nihilist-penguin', 'tariff-penguins', 'moo-deng', 'pesto'].map((m) => ({ name: `moment_${m}`, to: `/m/${m}`, cut: MOMENT, statue: true })),
  // A memorial is a quiet place: a picture, no film.
  [{ name: 'moment_punch-vigil', to: '/m/punch-vigil', cut: MOMENT, statue: true, still: true }],
  STYLES.map((s) => ({ name: `altar_${s}`, to: '/a/demo', cut: WHOLE, storage: look('altar:demo', s) })),
  STYLES.map((s) => ({ name: `shrine_${s}`, to: `/s/${ANY_TOKEN}`, cut: WHOLE, storage: look(ANY_TOKEN, s) })),
];
const wanted = process.argv.slice(2);
const jobs = groups.flatMap((group, g) => group.map((job, i) => ({ ...job, move: ORDER[(i + g) % ORDER.length] }))).filter((j) => wanted.length === 0 || wanted.some((w) => j.name.startsWith(w)));

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => resolve(free));
  });
});
const site = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', `${port}`, '--strictPort'], { cwd: path.join(root, 'app'), stdio: 'ignore' });
const base = `http://127.0.0.1:${port}`;

/** Runs before the page's own scripts: `hold()` stops its clock, `step(ms)` moves it on and draws one frame. */
function clock() {
  const now = performance.now.bind(performance);
  const nextFrame = window.requestAnimationFrame.bind(window);
  const dropFrame = window.cancelAnimationFrame.bind(window);
  const waiting = new Map();
  let held = null;
  let last = 1e9;
  performance.now = () => held ?? now();
  window.requestAnimationFrame = (draw) => {
    if (held === null) return nextFrame(draw);
    waiting.set((last += 1), draw);
    return last;
  };
  window.cancelAnimationFrame = (id) => (waiting.delete(id) ? undefined : dropFrame(id));
  window.hold = () => {
    held = now();
    return new Promise((resolve) => nextFrame(() => nextFrame(resolve)));
  };
  window.step = (ms) => {
    held += ms;
    const due = [...waiting.values()];
    waiting.clear();
    due.forEach((draw) => draw(held));
  };
}

/** In the page: moves the camera along its path and gives every second step as a PNG. The first is the card's picture. */
async function shoot({ path: track, cut, coin }) {
  const scene = document.querySelector('canvas');
  const card = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
  const pen = card.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  const k = scene.width / 1280;
  const drag = ([clientX, clientY]) => scene.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY, pointerId: 1, pointerType: 'mouse', buttons: 1, bubbles: true }));
  // In the same breath as the drawing: a moment later the browser may have cleared the scene.
  const develop = () => pen.drawImage(scene, cut.x * k, cut.y * k, cut.width * k, cut.height * k, 0, 0, 640, 360);
  const frames = [];
  await window.hold();
  drag(track[0]);
  for (let i = 0; i < 70; i += 1) window.step(20); // the camera glides to its first place
  if (coin) {
    // This statue turns by itself, half a turn in 157 steps of 40 ms. Its green rim shows most when it faces the visitor:
    // watch it for half a turn, then go on to 25 steps before that moment.
    let [best, facing] = [-1, 0];
    for (let i = 0; i < 157; i += 1) {
      window.step(40);
      if (i % 3) continue;
      develop();
      const { data } = pen.getImageData(240, 60, 160, 170);
      let green = 0;
      for (let p = 0; p < data.length; p += 4) if (data[p + 1] > data[p] + 30 && data[p + 1] > data[p + 2] + 30) green += 1;
      if (green > best) [best, facing] = [green, i];
      await new Promise((resolve) => setTimeout(resolve));
    }
    for (let i = 0; i < (facing - 25 + 157) % 157; i += 1) window.step(40);
  }
  for (let i = 0; i < track.length; i += 1) {
    drag(track[i]);
    window.step(20);
    if (i % 2) continue;
    develop();
    frames.push(card.toDataURL('image/png').split(',')[1]);
    if (i === 0) frames.push(card.toDataURL('image/webp', 0.82).split(',')[1]);
    if (i % 20 === 0) await new Promise((resolve) => setTimeout(resolve));
  }
  return frames;
}

async function film(browser, job) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 });
  // Calm weather and no visitors' data: the card shows the space itself.
  await context.route(/\/api\/|solana\.com/, (route) => route.abort());
  await context.addInitScript(clock);
  await context.addInitScript((entries) => entries.forEach(([k, v]) => localStorage.setItem(k, v)), Object.entries({ 'gaf.quality': 'ultra', ...job.storage }));
  const page = await context.newPage();
  // Every model the room asks for, and when the last one came or went.
  const models = { open: 0, statue: false, decor: false, changed: Date.now() };
  const count = (by) => (request) => {
    const url = request.url();
    if (!url.endsWith('.glb')) return;
    models.open += by;
    models.statue ||= by < 0 && url.includes('/models/heroes/');
    models.decor ||= by < 0 && url.includes('/models/props/');
    models.changed = Date.now();
  };
  page.on('request', count(1));
  page.on('requestfinished', count(-1));
  page.on('requestfailed', count(-1));
  await page.goto(base + job.to);
  await page.locator('canvas').first().waitFor();
  await page.addStyleTag({
    content: `*{visibility:hidden!important} canvas{visibility:visible!important}
      .shrine-stage{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:9999;border:0!important;border-radius:0!important}
      .shrine-stage .scene-viewport{width:100vw!important;height:100vh!important;max-height:none!important;aspect-ratio:auto!important}`,
  });
  // Simple stand-ins hold the places of the lanterns, frames and relics until their models are here: they must not be filmed.
  const patience = Date.now() + 90_000;
  while (models.open > 0 || !models.decor || (job.statue && !models.statue) || Date.now() - models.changed < 5000) {
    if (Date.now() > patience) throw new Error(`the room was not ready: ${JSON.stringify(models)}`);
    await page.waitForTimeout(250);
  }

  // The loading curtain lies over the room and would catch the mouse.
  await page.locator('.room-loading').waitFor({ state: 'detached', timeout: 90_000 });

  const [x, y] = [200, 60]; // the sky: nothing to pick there
  await page.mouse.move(x, y);
  await page.mouse.down();
  const [drawn, high] = await page.evaluate(() => [document.querySelector('canvas').width, document.querySelector('canvas').height]);
  if (drawn < 1280 || Math.abs(drawn / high - 16 / 9) > 0.01) throw new Error(`the scene is drawn ${drawn} x ${high}: too small, or squeezed into its frame`);
  // 3 seconds out, slow at both ends or the turn would jolt, then a breath for the camera to come to rest.
  const track = Array.from({ length: 165 }, (_, i) => MOVES[job.move]((1 - Math.cos(Math.PI * Math.min(1, i / 145))) / 2, job.cut.lift).map((d, axis) => (axis ? y : x) + d));
  const [first, picture, ...rest] = await page.evaluate(shoot, { path: track, cut: job.cut, coin: job.name === 'space_mchlm' });
  await context.close();

  writeFileSync(path.join(out, `${job.name}.webp`), Buffer.from(picture, 'base64'));
  if (job.still) {
    console.log(`${job.name}  a picture`);
    return;
  }

  const frames = [first, ...rest];
  const roll = mkdtempSync(path.join(work, 'roll-'));
  frames.forEach((png, i) => writeFileSync(path.join(roll, `${String(i).padStart(3, '0')}.png`), Buffer.from(png, 'base64')));
  const loop = path.join(out, 'loops', `${job.name}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '25', '-i', path.join(roll, '%03d.png'), '-filter_complex',
    '[0:v]split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', loop]);
  const long = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', loop], { encoding: 'utf8' }));
  if (Math.abs(long - (frames.length * 2) / 25) > 0.1) throw new Error(`the film is ${long} s long, not ${(frames.length * 2) / 25}`);
  rmSync(roll, { recursive: true, force: true });
  console.log(`${job.name}  ${job.move}  ${Math.round(statSync(loop).size / 1024)} KB`);
}

let browser;
let failed = 0;
try {
  mkdirSync(path.join(out, 'loops'), { recursive: true });
  while (!(await fetch(base).catch(() => null))?.ok) {
    if (site.exitCode !== null) throw new Error('The preview server stopped: is app/dist there?');
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const waiting = [...jobs];
  const worker = async () => {
    for (let job = waiting.shift(); job; job = waiting.shift()) {
      await film(browser, job).catch((e) => {
        failed += 1;
        console.error(`FAILED ${job.name}: ${e.message.split('\n')[0]}`);
      });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(`${jobs.length - failed} of ${jobs.length} filmed`);
} finally {
  await browser?.close();
  site.kill();
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
