# Line Tangle — Cozy String Art Puzzle (H5)

HTML5 mobile-first edition of **Line Tangle**, built with a zero-DOM spline parser & crossing graph solver (`core/spline.mjs`, `core/tangle-sim.mjs`) and a 60 FPS Canvas 2D 3D tubular thread renderer (`core/tangle-render.mjs`).

## Features
- **100 Verified Solvable Boards (3–51 Ribbons):** 100% verified deadlock-free via automated Hint solver unit tests, plus Daily Challenge.
- **Silky 60 FPS Canvas Renderer:** 3-pass 3D tubular threads with soft directional drop shadows (clear over/under crossing order), glossy 3D beads, paint-splash clear VFX, and completed grey motif reveal + 2-layer confetti.
- **Enhanced UX:** Smooth multi-tap clearing, smart Hint solver, Ice lock/thaw mechanic, Combo streaks (`1.5s` window), Pinch/Wheel Zoom up to **4.0×** + Drag Pan + Fit 100%, auto-fit framing, and **Dark Mode** toggle.
- **Complete Meta & Audio:** Hearts regen, Coins, Daily 7-day rewards, Cozy Shop, Gallery, Profile, Web Audio acoustic pop/splash SFX & gentle BGM.

## Local Run & Tests
```bash
node --test tests/*.test.mjs
python tools/serve.py 8197
```
