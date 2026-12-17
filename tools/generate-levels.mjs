/**
 * Geometry-Guided 100-Level Remix Generator & Validator for Line Tangle.
 * Uses the original artist-crafted vector geometry (commit 8b021da) as structural base,
 * applies coherent artistic variations (mirroring, subtle rotation, smooth low-frequency
 * organic warp, adding/removing 1-3 harmonious ribbons, fresh z-layering & high-contrast
 * color remapping), and verifies 100/100 Hint-solver + Ice-mechanic solvability.
 */
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { createTangleSim } from '../core/tangle-sim.mjs';
import { parseSvgPathToPolyline, findCrossings } from '../core/spline.mjs';

const CX = 180;
const CY = 198;

const PALETTE = [
  '#e03e52', // Crimson
  '#1d78d8', // Royal Blue
  '#1f9d68', // Emerald
  '#f08c1a', // Tangerine
  '#7c45c8', // Vivid Violet
  '#0f9aa8', // Teal
  '#d9468f', // Berry Pink
  '#c99714', // Warm Gold
  '#8c5332', // Chestnut
  '#4f63d6', // Indigo
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const f2 = n => Number(n.toFixed(2));

/** Parse absolute M/L/Q/C SVG path into command list with coordinate pairs. */
function parsePathCmds(d) {
  const tokens = String(d || '').match(TOKEN_RE) || [];
  const cmds = [];
  let i = 0;
  let cmd = '';
  const isCmd = tok => /^[a-zA-Z]$/.test(tok || '');
  const pairCounts = { M: 1, L: 1, Q: 2, C: 3 };
  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    const pairs = pairCounts[cmd];
    if (!pairs) break;
    const pts = [];
    for (let k = 0; k < pairs; k++) {
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
    }
    if (pts.length === pairs) cmds.push({ cmd, pts });
    if (cmd === 'M') cmd = 'L';
  }
  return cmds;
}

/** Serialize command list back to SVG path string. */
function serializePathCmds(cmds) {
  return cmds.map(c => c.cmd + ' ' + c.pts.map(([x, y]) => `${f2(x)} ${f2(y)}`).join(' ')).join(' ');
}

/** Transform every coordinate pair in an SVG path using fn(x, y) -> [nx, ny]. */
function mapPath(d, fn) {
  const cmds = parsePathCmds(d);
  for (const c of cmds) {
    c.pts = c.pts.map(([x, y]) => fn(x, y));
  }
  return serializePathCmds(cmds);
}

/** Compute bounding box of all paths in a level. */
function computeBBox(paths) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const d of paths) {
    for (const c of parsePathCmds(d)) {
      for (const [x, y] of c.pts) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
}

/** Create a coherent artistic variation of an original level's paths. */
function remixLevelPaths(origRows, levelNum, rng) {
  const rawPaths = origRows.map(r => r.d);
  const bb = computeBBox(rawPaths);

  // Coherent artistic transform: optional horizontal flip, subtle tilt, gentle stretch, smooth wave warp
  const flipX = levelNum > 1 && rng() < 0.52;
  const angle = levelNum === 1 ? 0.08 : (rng() - 0.5) * 0.24; // ±7°
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const sx = 0.94 + rng() * 0.12;
  const sy = 0.94 + rng() * 0.12;
  const warpAmp = levelNum <= 5 ? 3.2 : 4.8 + rng() * 2.8;
  const warpPhaseX = rng() * Math.PI * 2;
  const warpPhaseY = rng() * Math.PI * 2;

  const transformPt = (x, y) => {
    let dx = (x - bb.cx) * sx;
    let dy = (y - bb.cy) * sy;
    if (flipX) dx = -dx;
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    // Low-frequency smooth field keeps strokes cohesive & recognizable
    const wx = Math.sin(ry * 0.022 + warpPhaseX) * warpAmp;
    const wy = Math.cos(rx * 0.022 + warpPhaseY) * warpAmp;
    return [CX + rx + wx, CY + ry + wy];
  };

  let items = origRows.map((r, idx) => ({
    d: mapPath(r.d, transformPt),
    origColor: r.color,
    width: r.width || 2.0,
    len: parseSvgPathToPolyline(r.d, 5.0).totalLen,
    idx,
  }));

  // Add or remove 1-3 ribbons tastefully (skip Lv 1 to keep crisp 3-ribbon tutorial)
  if (levelNum >= 2) {
    const mode = levelNum % 3;
    if (mode === 0 && items.length >= 8) {
      // Remove 1-2 shorter non-dominant ribbons
      const removeCount = items.length >= 24 ? 2 : 1;
      const byLen = items.map((it, i) => ({ i, len: it.len })).sort((a, b) => a.len - b.len);
      const dropSet = new Set(byLen.slice(0, removeCount).map(x => x.i));
      items = items.filter((_, i) => !dropSet.has(i));
    } else if (mode === 1 || items.length < 8) {
      // Add 1-2 harmonious offset-echo accent ribbons from medium/long expressive strokes
      const addCount = items.length >= 26 ? 2 : 1;
      const candidates = items.filter(it => it.len >= 55);
      for (let k = 0; k < addCount && candidates.length > 0; k++) {
        const pick = candidates[Math.floor(rng() * candidates.length)];
        const offX = (k % 2 === 0 ? 1 : -1) * (8 + rng() * 7);
        const offY = (rng() < 0.5 ? 1 : -1) * (7 + rng() * 7);
        const scaleLocal = 0.90 + rng() * 0.16;
        const pbb = computeBBox([pick.d]);
        const newD = mapPath(pick.d, (x, y) => [
          pbb.cx + (x - pbb.cx) * scaleLocal + offX,
          pbb.cy + (y - pbb.cy) * scaleLocal + offY,
        ]);
        items.push({
          d: newD,
          origColor: PALETTE[(levelNum + k * 3) % PALETTE.length],
          width: pick.width,
          len: pick.len,
          idx: items.length,
        });
      }
    } else if (items.length >= 12) {
      // Swap: remove 1 short ribbon and add 1 fresh accent ribbon (same count, new geometry!)
      const shortestIdx = items.reduce((best, it, i) => it.len < items[best].len ? i : best, 0);
      items.splice(shortestIdx, 1);
      const pick = items[Math.floor(rng() * items.length)];
      const pbb = computeBBox([pick.d]);
      const newD = mapPath(pick.d, (x, y) => [
        pbb.cx + (x - pbb.cx) * 0.94 + 9,
        pbb.cy + (y - pbb.cy) * 0.94 - 8,
      ]);
      items.push({ d: newD, origColor: PALETTE[levelNum % PALETTE.length], width: pick.width, len: pick.len, idx: items.length });
    }
  }

  // Fit neatly inside board bounds [24..336] x [32..364] preserving exact aspect ratio
  const fitBB = computeBBox(items.map(it => it.d));
  const w = Math.max(1e-3, fitBB.maxX - fitBB.minX);
  const h = Math.max(1e-3, fitBB.maxY - fitBB.minY);
  const maxW = 300, maxH = 316;
  const fitScale = Math.min(1.06, Math.min(maxW / w, maxH / h));
  items = items.map(it => ({
    ...it,
    d: mapPath(it.d, (x, y) => [
      CX + (x - fitBB.cx) * fitScale,
      CY + (y - fitBB.cy) * fitScale,
    ]),
  }));

  // Fresh z-layering order so the untangle solution sequence is genuinely new!
  if (levelNum % 2 === 0) items.reverse();
  const shift = Math.floor(rng() * items.length);
  items = [...items.slice(shift), ...items.slice(0, shift)];

  // Greedy high-contrast coloring on crossing graph (fresh vibrant colors!)
  const curves = items.map(it => parseSvgPathToPolyline(it.d, 4.0));
  const adj = Array.from({ length: items.length }, () => new Set());
  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      if (findCrossings(curves[i], curves[j]).length > 0) {
        adj[i].add(j);
        adj[j].add(i);
      }
    }
  }

  const paletteShift = (levelNum * 3) % PALETTE.length;
  const chosen = new Array(items.length).fill(-1);
  for (let i = 0; i < items.length; i++) {
    const used = new Set();
    for (const nb of adj[i]) if (chosen[nb] >= 0) used.add(chosen[nb]);
    let pick = (i + paletteShift) % PALETTE.length;
    if (used.has(pick)) {
      for (let step = 1; step < PALETTE.length; step++) {
        const cand = (pick + step) % PALETTE.length;
        if (!used.has(cand)) { pick = cand; break; }
      }
    }
    chosen[i] = pick;
  }

  return items.map((it, idx) => ({
    d: it.d,
    color: PALETTE[chosen[idx]],
    width: Number(it.width.toFixed(2)),
    wireId: idx + 1,
  }));
}

function main() {
  const rng = mulberry32(20261217);
  const origRaw = JSON.parse(
    execSync('git show 8b021da:core/levels-100.json', {
      cwd: new URL('..', import.meta.url),
      maxBuffer: 20 * 1024 * 1024,
    }).toString('utf8')
  );
  const origLevels = origRaw.levels;

  const levels = [];
  for (let i = 0; i < 100; i++) {
    const n = i + 1;
    const src = origLevels[i];
    const rows = remixLevelPaths(src.rows, n, rng);
    const spec = {
      level: n,
      name: src.name,
      tip: src.tip || 'Clear upper ribbons at crossings first.',
      rows,
    };

    // Verify 100% solvability via headless Hint solver (including Ice mechanic)
    const sim = createTangleSim({ levelNumber: n, levelSpec: spec });
    const snap0 = sim.getSnapshot();
    const totalCrossings = snap0.ribbons.reduce((a, r) => a + r.crossings.length, 0);
    if (totalCrossings < 1) {
      throw new Error(`Level ${n} (${spec.name}) has 0 crossings!`);
    }
    for (let guard = 0; guard < rows.length + 5 && sim.getSnapshot().phase === 'live'; guard++) {
      const target = sim.findHintTarget();
      if (target < 0) throw new Error(`Level ${n} (${spec.name}) deadlocked!`);
      const res = sim.tapRibbon(target);
      if (!res.cleared) throw new Error(`Level ${n} hint ribbon ${target} failed to clear!`);
      for (let f = 0; f < 35; f++) sim.step(1 / 60);
    }
    if (sim.getSnapshot().phase !== 'win') {
      throw new Error(`Level ${n} (${spec.name}) did not finish in win state!`);
    }

    levels.push(spec);
  }

  const out = { version: 4, generator: 'tangle-geometry-remix-v3', levels };
  const outPath = new URL('../core/levels-100.json', import.meta.url);
  fs.writeFileSync(outPath, JSON.stringify(out));
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Generated line-tangle/core/levels-100.json (${kb} KB)`);
  for (let b = 0; b < 10; b++) {
    const slice = levels.slice(b * 10, (b + 1) * 10);
    const rc = slice.map(l => l.rows.length);
    let crossSum = 0;
    for (const l of slice) {
      const s = createTangleSim({ levelNumber: l.level, levelSpec: l }).getSnapshot();
      crossSum += s.ribbons.reduce((a, r) => a + r.crossings.length, 0);
    }
    console.log(`  Lv ${String(b*10+1).padStart(2)}-${String((b+1)*10).padStart(3)}: rows=${Math.min(...rc)}..${Math.max(...rc)} (avg ${(rc.reduce((a,c)=>a+c,0)/10).toFixed(1)}), avgCrossings=${(crossSum/10).toFixed(1)}`);
  }
}

main();
