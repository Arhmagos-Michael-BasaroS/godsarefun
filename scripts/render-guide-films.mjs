#!/usr/bin/env node
// Turns the films of the Guide (app/src/guide/films.tsx) into MP4 files with their subtitles, for YouTube and X:
//   node scripts/render-guide-films.mjs <folder> [film ids...] [--fonts <folder with segoeui.ttf and segoeuib.ttf>] [--palette sakura]
// The same drawing as on the page, 1920 x 1080 at 30 pictures a second, with a silent sound track (some places ask for one).
// Each picture is drawn for its exact second, so a slow or busy computer makes the same film, only later.
// Needs the dependencies of app/ and e2e/, and ffmpeg. PW_CHROME may name the browser to use.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'app');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const [fonts, palette] = [option('--fonts'), option('--palette')];
const [out, ...wanted] = args;
if (!out) throw new Error('Which folder should the films go to?');
mkdirSync(out, { recursive: true });

const FPS = 30;
const { chromium } = createRequire(path.join(root, 'e2e/package.json'))('@playwright/test');
const { createServer } = await import(pathToFileURL(createRequire(path.join(app, 'package.json')).resolve('vite')).href);
const server = await createServer({ root: app, configFile: path.join(app, 'vite.config.ts'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false } });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}`;

const face = (weight, file) => `@font-face { font-family: Film; font-weight: ${weight}; src: url('${base}/film-fonts/${file}'); }`;
const html = await server.transformIndexHtml('/film.html', `<!doctype html><html${palette ? ` data-palette="${palette}"` : ''}><head><meta charset="utf-8"><style>
  ${fonts ? face('100 500', 'segoeui.ttf') + face('600 900', 'segoeuib.ttf') : ''}
  html, body, #film { margin: 0; width: 1280px; height: 720px; overflow: hidden; } .film__frame { display: block; width: 1280px; height: 720px; border-radius: 0 !important; }
  #film { font-family: ${fonts ? 'Film, ' : ''}Inter, system-ui, sans-serif; }
</style></head><body><div id="film"></div><script type="module">
  import '/src/styles/palettes.css';
  import { createElement } from 'react';
  import { flushSync } from 'react-dom';
  import { createRoot } from 'react-dom/client';
  import { FilmFrame, filmSeconds } from '/src/guide/film.tsx';
  import { FILMS } from '/src/guide/films.tsx';
  const root = createRoot(document.getElementById('film'));
  window.films = Object.fromEntries(Object.entries(FILMS).map(([id, film]) => [id, filmSeconds(film)]));
  const kept = []; // the pictures stay decoded, so none of them is missing when its scene begins
  window.keep = async (id) => {
    const seen = new Set();
    for (let t = 0; t < window.films[id]; t += 0.5) {
      flushSync(() => root.render(createElement(FilmFrame, { film: FILMS[id], time: t, subtitle: true })));
      for (const im of document.querySelectorAll('image')) seen.add(im.getAttribute('href'));
    }
    await Promise.all([...seen].map(async (src) => { const im = new Image(); im.src = src; await im.decode(); kept.push(im); }));
    await document.fonts.ready;
  };
  window.draw = (id, time) => flushSync(() => root.render(createElement(FilmFrame, { film: FILMS[id], time, subtitle: true })));
  window.ready = true;
</script></body></html>`);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.route(`${base}/film.html`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.route(`${base}/film-fonts/*`, (route) => route.fulfill({ contentType: 'font/ttf', body: readFileSync(path.join(fonts, path.basename(route.request().url()))) }));
  await page.goto(`${base}/film.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60_000 });
  return page;
};

const first = await open();
const seconds = await first.evaluate(() => window.films);
await first.close();
const ids = wanted.length ? wanted : Object.keys(seconds);
for (const id of ids) if (!(id in seconds)) throw new Error(`There is no film "${id}". There are: ${Object.keys(seconds).join(', ')}.`);

async function render(id) {
  const page = await open();
  await page.evaluate((film) => window.keep(film), id);
  const file = path.join(out, `godsarefun_${id}.mp4`);
  const frames = Math.round(Math.min(seconds[id], Number(process.env.ONLY_SECONDS ?? Infinity)) * FPS);
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-shortest', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}`)))));
  for (let i = 0; i < frames; i++) {
    await page.evaluate(([film, time]) => window.draw(film, time), [id, i / FPS]);
    const picture = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ffmpeg.stdin.write(picture)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
  }
  ffmpeg.stdin.end();
  await done;
  await page.close();
  if (!existsSync(file)) throw new Error(`${file} is missing`);
  console.log(`${path.basename(file)}  ${seconds[id]} s  ${(statSync(file).size / 1e6).toFixed(1)} MB`);
}

const queue = [...ids];
const worker = async () => {
  while (queue.length) await render(queue.shift());
};
try {
  await Promise.all([worker(), worker(), worker()]);
} finally {
  await browser.close();
  await server.close();
}
