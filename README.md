# Reducto → Ramp — LinkedIn announcement

An 18-second, browser-rendered watercolor animation (1920×992, the same ~1.94:1 frame as the motion reference).

**Final video:** `output/announcement.mp4` (H.264, 30 fps, yuv420p, faststart; ready for LinkedIn upload)

## Sequence
| Time | Beat |
|---|---|
| 0–2s | Plum hairlines draw across a paper grid (from the motion reference's line/dot/block grid) |
| 2–6s | Cells bloom into translucent Reducto watercolor blocks in waves; vertical washes slide over them to form a plaid |
| 6–11s | Ramp lime spreads out from the centre as a wet-in-wet front, bleeding through every block |
| 11–13s | The grid resolves right-to-left into a single plaid composition in Ramp's palette |
| 12.5–18s | Logos and roles come into focus beside it |

## Preview / edit
ES modules need an HTTP server, so `file://` won't work:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
Space toggles play/pause; drag the scrubber to inspect any moment. `?t=14` opens at a given second.

- Watercolor engine and choreography: `src/shader.js` (timeline constants, palettes, layout at the top)
- Typography timing: `src/main.js` (`reveals`)
- Copy and type styles: `index.html`

## Export
Requires Node, Playwright (Chromium) and ffmpeg.

```bash
node render/render.mjs                 # output/announcement.mp4 (30 fps)
node render/render.mjs --fps 60 --out output/announcement-60.mp4
node render/render.mjs --stills 3,8,16 # PNG stills to output/stills/
```
Rendering is frame-accurate: each frame is a pure function of time, so it doesn't depend on machine speed.

## Brand sources
- Reducto mark and plum `#5B0F5C`: `reductoai/parsejudge` on GitHub (`apps/web/public/logos/reducto.svg`)
- Ramp mark and lime `#F5FF78`: Ramp's official GitHub org avatar, vector-traced (`assets/logos/ramp-mark.svg`).
  If you have the official Ramp SVG, drop it in at that path.
- Type: Instrument Serif and Inter Tight (OFL, from Google Fonts)
