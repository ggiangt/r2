# Reducto → Ramp — LinkedIn announcement

An 18-second, browser-rendered watercolor animation (1920×992, the same ~1.94:1 frame as the motion reference).

**Final video:** `output/announcement.mp4` (H.264, 30 fps, yuv420p, faststart; ready for LinkedIn upload)

## Sequence
| Time | Beat |
|---|---|
| 0–2s | Plum hairlines draw across a paper grid (from the motion reference's line/dot/block grid) |
| 2–6s | Cells bloom into translucent Reducto watercolor blocks in waves; vertical washes slide over them to form a plaid |
| 3–7s | The Reducto logo is woven from the grid itself: each cell splits into 4×4 watercolor squares, logo squares start as pale as the decoys around them, then deepen until the letters become legible |
| 7.7–13s | Ramp lime moves across from left to right as a wet front; the Reducto logo dissolves just ahead of it |
| 9–14s | The Ramp logo emerges the same way in deep chartreuse in the front's wake, then the composition settles and holds |

## Preview / edit
ES modules need an HTTP server, so `file://` won't work:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
Space toggles play/pause; drag the scrubber to inspect any moment. `?t=14` opens at a given second.

- Watercolor engine and choreography: `src/shader.js` (timeline constants, palettes, layout at the top)
- Logo lockups (size, spacing, wordmark font): `src/main.js` (`buildLogos`)

## Export
Requires Node, Playwright (Chromium) and ffmpeg.

```bash
node render/render.mjs                 # output/announcement.mp4 (30 fps)
node render/render.mjs --fps 60 --out output/announcement-60.mp4
node render/render.mjs --stills 3,8,16 # PNG stills to output/stills/
```
Rendering is frame-accurate: each frame is a pure function of time, so it doesn't depend on machine speed.

## How the logos are made
The logo artwork is never drawn on screen. It is only read as a density map, sampled once per grid sub-cell (18×15 px, a quarter of a grid cell each way). Those values set each watercolor square's color, opacity and timing, so the letters share the grid, pigment and texture of the rest of the piece.

## Brand sources
- Reducto mark and plum `#5B0F5C`: `reductoai/parsejudge` on GitHub (`apps/web/public/logos/reducto.svg`)
- Ramp mark and lime `#F5FF78`: Ramp's official GitHub org avatar, vector-traced (`assets/logos/ramp-mark.svg`).
  If you have the official Ramp SVG, drop it in at that path.
- Wordmarks are set in Inter Tight SemiBold (OFL) as a stand-in for the official wordmarks
