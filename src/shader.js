// Watercolor grid shader.
// Everything is a pure function of time (uT) so frames render deterministically for export.
// Coordinates are in "design pixels" (1920 x 992, origin top-left).

export const vertexSrc = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const fragmentSrc = /* glsl */ `#version 300 es
precision highp float;

uniform vec2  uRes;    // framebuffer size in device px
uniform float uScale;  // device px per design px
uniform float uT;      // seconds
out vec4 outColor;

// ---------- layout ----------
const vec2  G0   = vec2(96.0, 136.0);   // grid origin
const vec2  CELL = vec2(72.0, 60.0);    // cell size
const float COLS = 24.0;
const float ROWS = 12.0;
const float ART_COLS = 10.0;            // final composition occupies cols 0..9

// ---------- timeline (seconds) ----------
const float T_LINES  = 0.25;  // hairlines start drawing
const float T_BLOOM  = 2.1;   // blocks begin to bloom
const float T_VERT   = 3.6;   // vertical washes enter
const float T_SWEEP  = 6.4;   // Ramp pigment starts to spread
const float T_GATHER = 11.2;  // grid resolves into final composition

// ---------- palettes (transmittance colours, multiplied onto paper) ----------
// Reducto: plum #5B0F5C and tints
const vec3 R0 = vec3(0.357, 0.059, 0.361); // #5B0F5C plum
const vec3 R1 = vec3(0.600, 0.250, 0.560); // orchid
const vec3 R2 = vec3(0.835, 0.620, 0.800); // lilac
const vec3 R3 = vec3(0.925, 0.745, 0.800); // blush
// Ramp: lime #F5FF78 + ink
const vec3 P0 = vec3(0.900, 0.955, 0.200); // saturated lime
const vec3 P1 = vec3(0.961, 1.000, 0.471); // #F5FF78
const vec3 P2 = vec3(0.770, 0.840, 0.150); // chartreuse
const vec3 P3 = vec3(0.180, 0.180, 0.150); // ink

const vec3 PAPER = vec3(0.965, 0.953, 0.925);

// ---------- noise ----------
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float h31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x),
             mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 5; k++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
float fbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 3; k++) { s += a * vnoise(p); p = p * 2.07 + 5.3; a *= 0.5; }
  return s / 0.875;
}

float ss(float a, float b, float x) { return smoothstep(a, b, x); }
float ease(float x) { x = clamp(x, 0.0, 1.0); return x < 0.5 ? 4.0*x*x*x : 1.0 - pow(-2.0*x + 2.0, 3.0) * 0.5; }

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// ---------- choreography ----------
// Global "how much of the grid is in bloom" envelope: breathes in pulses.
float envelope(float t) {
  float e = 0.0;
  e += 0.42 * ss(T_BLOOM, T_BLOOM + 1.4, t);
  e -= 0.18 * ss(3.6, 4.4, t);
  e += 0.32 * ss(4.3, 5.6, t);
  e -= 0.10 * ss(6.2, 7.2, t);
  e += 0.08 * ss(7.6, 8.6, t);
  e -= 0.12 * ss(9.4, 10.6, t);
  return e;
}

// Plaid weight: centre of the grid blooms more readily (as in the references).
float plaidWeight(float i, float j) {
  float cx = (i - (COLS - 1.0) * 0.5) / 7.5;
  float cy = (j - (ROWS - 1.0) * 0.5) / 4.2;
  return 0.55 + 0.75 * exp(-(cx*cx + cy*cy) * 0.9);
}

// Gather progress for a column: right-most columns resolve first, sweeping left.
float gather(float i, float t) {
  return ease((t - T_GATHER - (COLS - 1.0 - i) * 0.045) / 1.35);
}

// Final composition mask (cross with cut corners, like the plaid reference).
float finalMaskH(float i, float j) {
  if (i >= ART_COLS) return 0.0;
  bool edgeCol = (i <= 1.0 || i >= ART_COLS - 2.0);
  bool edgeRow = (j <= 1.0 || j >= ROWS - 2.0);
  return (edgeCol && edgeRow) ? 0.0 : 1.0;
}

// Coverage of a horizontal cell: 0 = hairline/dot, 1 = full block.
float coverH(float i, float j, float t) {
  const float STEP = 1.05;
  float off = h21(vec2(i, j) + 7.13) * STEP;
  float s = (t + off) / STEP;
  float k = floor(s), f = fract(s);
  float thr = h21(vec2(i, j) * 1.7 + 3.1);
  float w = plaidWeight(i, j);
  // spatially-coherent drifting field => blocks appear in waves, not as static noise
  float na = vnoise(vec2(i * 0.32 + k * 0.41, j * 0.45 - k * 0.23)) - 0.5;
  float nb = vnoise(vec2(i * 0.32 + (k+1.0) * 0.41, j * 0.45 - (k+1.0) * 0.23)) - 0.5;
  float ea = envelope(k * STEP - off), eb = envelope((k + 1.0) * STEP - off);
  float a = step(thr * 0.75 + na * 0.6 + 0.12, ea * w);
  float b = step(thr * 0.75 + nb * 0.6 + 0.12, eb * w);
  float c = mix(a, b, ss(0.18, 0.92, f));
  float g = gather(i, t);
  return mix(c, finalMaskH(i, j), g);
}

// ---------- colour-sweep field (Reducto -> Ramp) ----------
// Signed distance of pixel to a noisy, organically-spreading front. >0 means Ramp pigment has arrived.
float sweepField(vec2 p, float t) {
  vec2 origin = vec2(760.0, 470.0);
  float d = length((p - origin) * vec2(0.82, 1.0));
  float n = (fbm(p * 0.0028 + 3.0) - 0.5) * 520.0 + (fbm(p * 0.011 + 9.0) - 0.5) * 120.0;
  float r = max(t - T_SWEEP, 0.0);
  float radius = 330.0 * r * (0.65 + 0.35 * ss(0.0, 2.0, r)) - 120.0; // gentle acceleration
  return radius - d - n;
}

// Wash density inside a block, with edge darkening (pigment pooling at edges).
float washAlpha(float d, float soft, float rimK, float densN) {
  float inside = 1.0 - ss(-soft, soft, d);
  float rim = exp(-max(-d, 0.0) / 3.2);
  return inside * (0.82 + 0.38 * (densN - 0.5) * 2.0) * (1.0 + rimK * rim);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float t = uT;

  // shared paper-space noise fields
  float nWob  = fbm3(p * 0.045);
  float nWob2 = fbm3(p * 0.012 + 40.0);
  float nDens = fbm(p * 0.0065 + 11.0);
  float grain = vnoise(p * 0.95 + 3.7);
  float gran  = vnoise(p * 0.17 + 21.0);
  float speck = h21(floor(p * 1.0) + 0.5);

  // colour sweep
  float sf = sweepField(p, t);
  float prog = max(ss(-55.0, 55.0, sf), ss(T_GATHER - 0.6, T_GATHER + 0.4, t)); // 0 = Reducto, 1 = Ramp
  float wetFront = exp(-pow(sf / 90.0, 2.0)) * ss(T_SWEEP, T_SWEEP + 0.6, t) * (1.0 - ss(T_GATHER, T_GATHER + 1.5, t));
  float feather = (vnoise(p * 0.08 + t * 0.6) - 0.5) * wetFront;  // cauliflower bloom at the front

  vec3 col = PAPER;
  // paper fibres + tooth
  col *= 0.975 + 0.035 * fbm(p * vec2(0.03, 0.09) + 2.0) + 0.012 * (grain - 0.5);

  float lineFade = 1.0;
  // ---------------- horizontal cells ----------------
  vec2 gp = (p - G0) / CELL;
  vec2 ci = floor(gp);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 c = ci + vec2(dx, dy);
      if (c.x < 0.0 || c.y < 0.0 || c.x >= COLS || c.y >= ROWS) continue;
      float i = c.x, j = c.y;
      float g = gather(i, t);

      // hairline reveal (left -> right, staggered by row)
      float revealT = T_LINES + j * 0.07 + h21(vec2(j, 2.0)) * 0.25;
      float reveal = ease((t - revealT) / 1.6);
      float revealX = G0.x + reveal * (COLS * CELL.x + 40.0);
      float edgeN = (nWob2 - 0.5) * 30.0;
      float revealMask = 1.0 - ss(-8.0, 8.0, p.x - revealX + edgeN);

      float cov = coverH(i, j, t);
      cov = clamp(cov + wetFront * 0.12 * (1.0 - cov) * (1.0 - g), 0.0, 1.0);

      // dots: some cells read as a small dot in the hairline state (as in the motion reference)
      float dotHash = h21(vec2(i, j) + floor(t * 0.9 + h21(vec2(j, i)) * 3.0) * 1.37);
      bool isDot = dotHash < 0.16 && t < T_GATHER + 1.0;
      float lineW = isDot ? 7.0 : CELL.x - 1.0;
      float lineH = 4.2;
      vec2 hs = vec2(mix(lineW, CELL.x + 1.5, cov), mix(lineH, CELL.y + 1.5, cov)) * 0.5;
      vec2 center = G0 + (c + 0.5) * CELL;

      float wet = wetFront;
      float wob = mix(0.6, 2.2, cov) + wet * mix(0.8, 4.0, cov);
      float d = sdBox(p - center, hs) + (nWob - 0.5) * 2.0 * wob + (nWob2 - 0.5) * 3.0 * cov + feather * 5.0 * cov;
      float soft = mix(0.7, 1.3, cov) + wet * mix(1.0, 7.0, cov);

      // per-cell pigment choice and strength
      float hc = h21(vec2(i, j) * 3.3 + 1.0);
      float w = plaidWeight(i, j);
      float strength = mix(0.86, 0.50 + 0.28 * w, cov);
      vec3 rc = hc < 0.22 ? R0 : (hc < 0.55 ? R1 : (hc < 0.82 ? R2 : R3));
      if (cov < 0.5) rc = mix(R0, R1, hc * 0.6);         // hairlines in deep plum
      vec3 pc = hc < 0.07 ? P3 : (hc < 0.42 ? P0 : (hc < 0.70 ? P2 : P1));
      float pStrength = hc < 0.07 ? 0.28 : 1.0;
      if (cov < 0.5) { pc = mix(P2, P3, 0.55); pStrength = 0.8; }

      // final composition: rows weighted toward centre
      float fv = j - 5.5;
      vec3 fc = abs(fv) < 1.0 ? P2 : (abs(fv) < 3.5 ? P0 : P1);
      float fStrength = 0.26 + 0.52 * exp(-fv * fv / 7.0) + (h21(vec2(j, 9.0)) - 0.5) * 0.22;
      fStrength *= 0.92 + 0.08 * sin(t * 0.9 + j * 0.7); // breathing
      pc = mix(pc, fc, g);
      pStrength = mix(pStrength, 1.0, g);
      strength = mix(strength, fStrength, g * finalMaskH(i, j));

      float a = washAlpha(d, soft, 0.55 * cov + wet * 0.45 * cov, nDens) * strength * revealMask;
      // the hairline state fades away during the gather
      a *= mix(1.0, ss(0.15, 0.6, cov), g);
      // granulation + riso-like speckle
      a *= (0.74 + 0.52 * grain) * (0.86 + 0.28 * gran);
      a *= mix(1.0, 0.55 + 0.9 * step(0.12, speck), 0.35);
      a = clamp(a, 0.0, 1.0);

      vec3 tr = mix(vec3(1.0), rc, a * (1.0 - prog)) * mix(vec3(1.0), pc, clamp(a * prog * pStrength * 1.1, 0.0, 1.0));
      col *= tr;
    }
  }

  // ---------------- vertical washes (the plaid) ----------------
  float vDrift = sin(t * 0.35) * 0.22 * CELL.x * (1.0 - ss(T_GATHER, T_GATHER + 1.5, t));
  float vx = (p.x - G0.x - vDrift) / CELL.x;
  float vi0 = floor(vx);
  for (int dx = -1; dx <= 1; dx++) {
    float i = vi0 + float(dx);
    if (i < 0.0 || i >= COLS) continue;
    float g = gather(i, t);

    // width of the vertical wash breathes in quantised steps
    const float VSTEP = 1.6;
    float off = h21(vec2(i, 4.0)) * VSTEP;
    float s = (t + off) / VSTEP;
    float k = floor(s), f = fract(s);
    float wa = h21(vec2(i, k)) , wb = h21(vec2(i, k + 1.0));
    float on = ss(T_VERT, T_VERT + 1.2, t + h21(vec2(i, 2.0)) * 0.8);
    float centerW = exp(-pow((i - 11.5) / 6.5, 2.0));
    float wA = step(0.45 - 0.25 * centerW, wa) * (0.35 + 0.65 * wa);
    float wB = step(0.45 - 0.25 * centerW, wb) * (0.35 + 0.65 * wb);
    float wv = mix(wA, wB, ss(0.2, 0.9, f)) * on;

    // final: every art column present, outer columns shortened
    bool edgeCol = (i <= 1.0 || i >= ART_COLS - 2.0);
    float fW = i < ART_COLS ? 1.0 : 0.0;
    wv = mix(wv, fW, g);
    if (wv < 0.003) continue;

    float y0 = mix(G0.y, G0.y + (edgeCol ? 2.0 : 0.0) * CELL.y, g);
    float y1 = mix(G0.y + ROWS * CELL.y, G0.y + (edgeCol ? ROWS - 2.0 : ROWS) * CELL.y, g);
    vec2 center = vec2(G0.x + vDrift * (1.0 - g) + (i + 0.5) * CELL.x, (y0 + y1) * 0.5);
    vec2 hs = vec2(CELL.x * 0.5 * wv + 0.75, (y1 - y0) * 0.5);
    float d = sdBox(p - center, hs) + (nWob - 0.5) * 2.0 * (2.0 + wetFront * 5.0) + (nWob2 - 0.5) * 4.0 + feather * 4.0;

    float hv = h21(vec2(i, 77.0));
    vec3 rc = hv < 0.5 ? R2 : (hv < 0.8 ? R1 : vec3(0.80, 0.74, 0.90));
    vec3 pc = hv < 0.2 ? mix(P3, vec3(1.0), 0.62) : (hv < 0.65 ? P1 : P0);
    // final: centre columns chartreuse, outer columns a soft ink grey (like the lavender sides)
    float fu = i - 4.5;
    vec3 fc = abs(fu) < 1.0 ? P2 : (abs(fu) < 3.0 ? P0 : mix(P3, vec3(1.0), 0.72));
    pc = mix(pc, fc, g);
    float strength = mix(0.30 + 0.22 * hv, 0.16 + 0.42 * exp(-fu * fu / 4.0) + (hv - 0.5) * 0.12, g);
    strength *= 0.94 + 0.06 * sin(t * 0.7 + i);

    float a = washAlpha(d, 1.2 + wetFront * 8.0, 0.45 + wetFront * 0.6, fbm3(p * 0.008 + i * 3.1)) * strength;
    a *= (0.72 + 0.56 * grain) * (0.86 + 0.28 * gran);
    a = clamp(a, 0.0, 1.0);
    col *= mix(vec3(1.0), rc, a * (1.0 - prog)) * mix(vec3(1.0), pc, a * prog);
  }

  // subtle vignette + dithering
  vec2 q = p / vec2(1920.0, 992.0) - 0.5;
  col *= 1.0 - 0.06 * dot(q, q);
  col += (h21(gl_FragCoord.xy + fract(t) * 91.0) - 0.5) / 255.0;
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
