// Frame-accurate export: serves the project locally, steps the animation frame by frame
// in headless Chromium, and pipes the frames into ffmpeg.
//
//   node render/render.mjs                       -> output/announcement.mp4 (1920x992, 30 fps)
//   node render/render.mjs --fps 60              -> smoother 60 fps master
//   node render/render.mjs --stills 0,4,8,14     -> PNG stills in output/stills/
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  try {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root)) throw new Error('outside root');
    const body = await readFile(p.endsWith('/') ? p + 'index.html' : p);
    res.writeHead(200, { 'content-type': types[path.extname(p)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/index.html?export=1`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 992 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
await page.goto(url);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const meta = await page.evaluate(() => window.__meta);
const clip = { x: 0, y: 0, width: meta.DESIGN_W, height: meta.DESIGN_H };

const outDir = path.join(root, 'output');
await mkdir(outDir, { recursive: true });

if (args.stills) {
  await mkdir(path.join(outDir, 'stills'), { recursive: true });
  for (const s of String(args.stills).split(',').map(Number)) {
    await page.evaluate((t) => window.renderAt(t), s);
    const png = await page.screenshot({ clip, type: 'png' });
    const f = path.join(outDir, 'stills', `t${s.toFixed(2).padStart(5, '0')}.png`);
    await writeFile(f, png);
    console.log('wrote', path.relative(root, f));
  }
} else {
  const fps = Number(args.fps ?? meta.FPS);
  const duration = Number(args.duration ?? meta.DURATION);
  const frames = Math.round(fps * duration);
  const out = path.join(root, args.out ?? 'output/announcement.mp4');
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(args.crf ?? 14), '-tune', 'grain',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart',
    out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const started = Date.now();
  for (let f = 0; f < frames; f++) {
    await page.evaluate((t) => window.renderAt(t), f / fps);
    const png = await page.screenshot({ clip, type: 'png' });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % fps === 0) {
      const el = (Date.now() - started) / 1000;
      process.stdout.write(`frame ${f}/${frames}  ${el.toFixed(0)}s elapsed\n`);
    }
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on('close', (c) => (c === 0 ? r() : j(new Error('ffmpeg exited ' + c)))));
  console.log('wrote', path.relative(root, out));
}

await browser.close();
server.close();
