import { vertexSrc, fragmentSrc } from './shader.js';

export const DESIGN_W = 1920;
export const DESIGN_H = 992;   // ~1.94 : 1, matching the motion reference
export const DURATION = 18;    // seconds
export const FPS = 30;

const params = new URLSearchParams(location.search);
const EXPORT = params.has('export');
if (EXPORT) document.documentElement.classList.add('export');

// ---------------------------------------------------------------- WebGL
const canvas = document.getElementById('art');
const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
if (!gl) throw new Error('WebGL2 not available');

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, vertexSrc));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragmentSrc));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);

const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const aPos = gl.getAttribLocation(prog, 'aPos');
gl.enableVertexAttribArray(aPos);
gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
const uRes = gl.getUniformLocation(prog, 'uRes');
const uScale = gl.getUniformLocation(prog, 'uScale');
const uT = gl.getUniformLocation(prog, 'uT');

// Render scale: export = exactly 1920x992 device px; preview = devicePixelRatio-aware.
const renderScale = EXPORT ? 1 : Math.min(window.devicePixelRatio || 1, 2);
canvas.width = Math.round(DESIGN_W * renderScale);
canvas.height = Math.round(DESIGN_H * renderScale);

function drawArt(t) {
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(uRes, canvas.width, canvas.height);
  gl.uniform1f(uScale, renderScale);
  gl.uniform1f(uT, t);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---------------------------------------------------------------- Logo masks
// Each logo is drawn white-on-black into a design-space canvas and handed to the shader,
// which lays it down as watercolor pigment, sub-block by sub-block.
const MASK_SCALE = 2;
async function svgPath(url) {
  const txt = await (await fetch(url)).text();
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  const [vx, vy, vw, vh] = svg.getAttribute('viewBox').split(/[ ,]+/).map(Number);
  return { path: new Path2D(doc.querySelector('path').getAttribute('d')), vx, vy, vw, vh };
}
function drawMark(ctx, m, x, y, h) {
  const s = h / m.vh;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.translate(-m.vx, -m.vy);
  ctx.fill(m.path, 'evenodd');
  ctx.restore();
  return m.vw * s;
}
function maskCanvas(draw) {
  const c = document.createElement('canvas');
  c.width = DESIGN_W * MASK_SCALE;
  c.height = DESIGN_H * MASK_SCALE;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(MASK_SCALE, MASK_SCALE);
  ctx.fillStyle = '#fff';
  draw(ctx);
  return c;
}
const CX = DESIGN_W / 2, CY = 136 + 360; // centre of the grid
function wordmark(ctx, text, size, tracking) {
  ctx.font = `600 ${size}px "Inter Tight"`;
  ctx.letterSpacing = `${tracking}px`;
  ctx.textBaseline = 'alphabetic';
  return ctx.measureText(text).width;
}
async function buildLogos() {
  await document.fonts.load('600 100px "Inter Tight"');
  const [rMark, pMark] = await Promise.all([svgPath('assets/logos/reducto-mark.svg'), svgPath('assets/logos/ramp-mark.svg')]);

  // Reducto: mark + "reducto"
  const reducto = maskCanvas((ctx) => {
    const size = 190, gap = 40;
    const tw = wordmark(ctx, 'reducto', size, -7);
    const mh = size * 0.74, mw = rMark.vw * (mh / rMark.vh);
    const x0 = CX - (mw + gap + tw) / 2;
    const base = CY + size * 0.36;
    drawMark(ctx, rMark, x0, base - mh, mh);
    ctx.fillText('reducto', x0 + mw + gap, base);
  });
  // Ramp: "ramp" + mark
  const ramp = maskCanvas((ctx) => {
    const size = 210, gap = 36;
    const tw = wordmark(ctx, 'ramp', size, -6);
    const mh = size * 0.74, mw = pMark.vw * (mh / pMark.vh);
    const x0 = CX - (tw + gap + mw) / 2;
    const base = CY + size * 0.2;
    ctx.fillText('ramp', x0, base);
    drawMark(ctx, pMark, x0 + tw + gap, base - mh, mh);
  });
  return { reducto, ramp };
}
function uploadMask(unit, canvasEl, name) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(prog, name), unit);
}
const logos = await buildLogos();
uploadMask(0, logos.reducto, 'uLogoR');
uploadMask(1, logos.ramp, 'uLogoP');

export function renderAt(t) {
  drawArt(t);
}

// ---------------------------------------------------------------- Stage fit + preview controls
const stage = document.getElementById('stage');
function fit() {
  if (EXPORT) return;
  const pad = 32, ctrl = 56;
  const s = Math.min((innerWidth - pad * 2) / DESIGN_W, (innerHeight - pad * 2 - ctrl) / DESIGN_H);
  stage.style.transform = `scale(${s})`;
  stage.parentElement.style.width = `${DESIGN_W * s}px`;
  stage.parentElement.style.height = `${DESIGN_H * s}px`;
}
addEventListener('resize', fit);
fit();

let playing = !EXPORT;
let t = Number(params.get('t') ?? 0);
let last = performance.now();
const scrub = document.getElementById('scrub');
const playBtn = document.getElementById('play');
const timeLabel = document.getElementById('time');

function sync() {
  scrub.value = String(t);
  timeLabel.textContent = `${t.toFixed(2)}s / ${DURATION}s`;
  playBtn.textContent = playing ? 'Pause' : 'Play';
}
if (!EXPORT) {
  scrub.max = String(DURATION);
  scrub.addEventListener('input', () => { t = Number(scrub.value); playing = false; renderAt(t); sync(); });
  playBtn.addEventListener('click', () => { if (t >= DURATION) t = 0; playing = !playing; last = performance.now(); sync(); });
  addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); playBtn.click(); } });
  const loop = (now) => {
    if (playing) {
      t += (now - last) / 1000;
      if (t >= DURATION) { t = DURATION; playing = false; }
      renderAt(t);
      sync();
    }
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

renderAt(t);
sync();
window.renderAt = renderAt;
window.__meta = { DESIGN_W, DESIGN_H, DURATION, FPS };
window.__ready = true;
