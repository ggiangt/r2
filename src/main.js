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

// ---------------------------------------------------------------- Typography
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOut = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

// [selector, start time, duration]
const reveals = [
  ['.kicker', 12.55, 1.3],
  ['.entry-reducto .company', 12.95, 1.3],
  ['.entry-reducto .role', 13.2, 1.5],
  ['.entry-ramp .company', 13.85, 1.3],
  ['.entry-ramp .role', 14.1, 1.5],
].map(([sel, start, dur]) => ({ el: document.querySelector(sel), start, dur }));
const divider = document.querySelector('.divider');

function drawType(t) {
  for (const { el, start, dur } of reveals) {
    const k = easeOut((t - start) / dur);
    el.style.opacity = k.toFixed(4);
    el.style.transform = `translateY(${((1 - k) * 16).toFixed(2)}px)`;
    el.style.filter = k >= 1 ? 'none' : `blur(${((1 - k) * 7).toFixed(2)}px)`;
  }
  const d = easeInOut((t - 13.45) / 1.2);
  divider.style.transform = `scaleX(${d.toFixed(4)})`;
}

export function renderAt(t) {
  drawArt(t);
  drawType(t);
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
await document.fonts.ready;
window.renderAt = renderAt;
window.__meta = { DESIGN_W, DESIGN_H, DURATION, FPS };
window.__ready = true;
