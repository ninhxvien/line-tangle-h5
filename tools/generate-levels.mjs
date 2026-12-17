/**
 * Original 100-Level String-Art & Ribbon-Weave Generator & Validator for Line Tangle.
 * Generates 100 unique, visually balanced SVG Bézier ribbon puzzles across 10 motif families
 * with matched 10-chapter difficulty progression (3 -> 50 ribbons), greedy crossing-graph
 * high-contrast coloring, and 100/100 Hint-solver + Ice-mechanic verification.
 */
import fs from 'node:fs';
import { createTangleSim } from '../core/tangle-sim.mjs';
import { parseSvgPathToPolyline, findCrossings } from '../core/spline.mjs';

const TAU = Math.PI * 2;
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

const f1 = n => Number(n.toFixed(2));
const clampX = x => Math.max(36, Math.min(324, x));
const clampY = y => Math.max(48, Math.min(348, y));

function cubicD(p0, p1, p2, p3) {
  return `M ${f1(clampX(p0[0]))} ${f1(clampY(p0[1]))} C ${f1(clampX(p1[0]))} ${f1(clampY(p1[1]))} ${f1(clampX(p2[0]))} ${f1(clampY(p2[1]))} ${f1(clampX(p3[0]))} ${f1(clampY(p3[1]))}`;
}

function quadD(p0, p1, p2) {
  return `M ${f1(clampX(p0[0]))} ${f1(clampY(p0[1]))} Q ${f1(clampX(p1[0]))} ${f1(clampY(p1[1]))} ${f1(clampX(p2[0]))} ${f1(clampY(p2[1]))}`;
}

function multiCubicD(pts) {
  // Smooth Catmull-Rom-like cubic spline through array of [x, y]
  if (pts.length < 3) return quadD(pts[0], [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], pts[1]);
  let d = `M ${f1(clampX(pts[0][0]))} ${f1(clampY(pts[0][1]))}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${f1(clampX(c1[0]))} ${f1(clampY(c1[1]))} ${f1(clampX(c2[0]))} ${f1(clampY(c2[1]))} ${f1(clampX(p2[0]))} ${f1(clampY(p2[1]))}`;
  }
  return d;
}

function rotPt(x, y, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [CX + x * c - y * s, CY + x * s + y * c];
}

// Helper: scale individual arc span down as ribbon count grows so dense levels stay crisp (2-5 crossings/ribbon)
function arcSpanScale(count) {
  if (count <= 10) return 1.0;
  if (count <= 20) return 0.78;
  if (count <= 32) return 0.62;
  return 0.50;
}

// 10 distinct artistic motif families (balanced regional arcs so crossing density matches original ~6..115)
function genWeaveLattice(count, rng, rot) {
  const paths = [];
  const half = Math.ceil(count / 2);
  const rest = count - half;
  const span = 122;
  const segLen = span * 2 * Math.min(1, 0.42 + 6 / Math.max(6, count));
  for (let i = 0; i < half; i++) {
    const u = half === 1 ? 0 : (i / (half - 1)) * 2 - 1;
    const y = u * span * 0.86;
    const xCenter = count > 12 ? (((i % 3) - 1) * (span - segLen * 0.5)) : 0;
    const x0 = Math.max(-span, xCenter - segLen * 0.5);
    const x1 = Math.min(span, xCenter + segLen * 0.5);
    const wave = (i % 2 === 0 ? 1 : -1) * (14 + rng() * 14);
    const pts = [
      rotPt(x0, y, rot),
      rotPt(x0 + (x1 - x0) * 0.33, y + wave, rot),
      rotPt(x0 + (x1 - x0) * 0.67, y - wave, rot),
      rotPt(x1, y, rot),
    ];
    paths.push(cubicD(pts[0], pts[1], pts[2], pts[3]));
  }
  for (let i = 0; i < rest; i++) {
    const u = rest === 1 ? 0 : (i / (rest - 1)) * 2 - 1;
    const x = u * span * 0.86;
    const yCenter = count > 12 ? ((((i + 1) % 3) - 1) * (span - segLen * 0.5)) : 0;
    const y0 = Math.max(-span, yCenter - segLen * 0.5);
    const y1 = Math.min(span, yCenter + segLen * 0.5);
    const wave = (i % 2 === 0 ? -1 : 1) * (14 + rng() * 14);
    const pts = [
      rotPt(x, y0, rot),
      rotPt(x + wave, y0 + (y1 - y0) * 0.33, rot),
      rotPt(x - wave, y0 + (y1 - y0) * 0.67, rot),
      rotPt(x, y1, rot),
    ];
    paths.push(cubicD(pts[0], pts[1], pts[2], pts[3]));
  }
  return paths;
}

function genPetalRosette(count, rng, rot) {
  const paths = [];
  const R = 124;
  const s = arcSpanScale(count);
  for (let i = 0; i < count; i++) {
    const ring = count > 16 ? (i % 2) : 0;
    const r0 = R * (ring === 0 ? 0.92 : 0.58);
    const a1 = rot + (TAU * i) / count;
    const minDelta = (TAU / Math.max(3, count)) * 1.42;
    const delta = Math.max(minDelta, (0.72 + (i % 3) * 0.28) * s + 0.38);
    const a2 = a1 + delta;
    const midA = (a1 + a2) * 0.5;
    const rIn = r0 * (0.48 + rng() * 0.24);
    const p0 = [CX + Math.cos(a1) * r0, CY + Math.sin(a1) * r0];
    const p3 = [CX + Math.cos(a2) * r0, CY + Math.sin(a2) * r0];
    const p1 = [CX + Math.cos(a1 + delta * 0.3) * rIn, CY + Math.sin(a1 + delta * 0.3) * rIn];
    const p2 = [CX + Math.cos(midA) * (rIn * 1.15), CY + Math.sin(midA) * (rIn * 1.15)];
    paths.push(cubicD(p0, p1, p2, p3));
  }
  return paths;
}

function genSilkButterfly(count, rng, rot) {
  const paths = [];
  const pairs = Math.floor(count / 2);
  const s = arcSpanScale(count);
  for (let i = 0; i < pairs; i++) {
    const t = pairs === 1 ? 0.5 : i / (pairs - 1);
    const yTop = -114 + t * 224;
    const w = 68 + Math.sin(t * Math.PI) * 58;
    const crossX = w * (0.25 + 0.45 * s);
    const bulge = (18 + (i % 3) * 12) * s + 6;
    const lPts = [
      rotPt(-w, yTop - 14 * s, rot),
      rotPt(-w * 0.45, yTop - bulge, rot),
      rotPt(-w * 0.1 + crossX * 0.25, yTop + bulge * 0.7, rot),
      rotPt(crossX * 0.42, yTop + 14 * s, rot),
    ];
    const rPts = [
      rotPt(w, yTop - 14 * s, rot),
      rotPt(w * 0.45, yTop - bulge, rot),
      rotPt(w * 0.1 - crossX * 0.25, yTop + bulge * 0.7, rot),
      rotPt(-crossX * 0.42, yTop + 14 * s, rot),
    ];
    paths.push(cubicD(lPts[0], lPts[1], lPts[2], lPts[3]));
    paths.push(cubicD(rPts[0], rPts[1], rPts[2], rPts[3]));
  }
  if (count % 2 === 1) {
    paths.push(cubicD(rotPt(0, -118, rot), rotPt(-20, -36, rot), rotPt(20, 36, rot), rotPt(0, 118, rot)));
  }
  return paths;
}

function genCelticBraid(count, rng, rot) {
  const paths = [];
  const bands = count <= 10 ? 1 : count <= 22 ? 2 : 3;
  const bandH = 210 / bands;
  const s = arcSpanScale(count);
  for (let i = 0; i < count; i++) {
    const b = i % bands;
    const yCenter = -105 + (b + 0.5) * bandH;
    const amp = bandH * (0.42 + (i % 3) * 0.08);
    const xSpan = 240 * Math.min(1, 0.48 + 0.52 * s);
    const xShift = bands > 1 ? (((Math.floor(i / bands) % 3) - 1) * (120 - xSpan * 0.5)) : 0;
    const phase = i * 1.15;
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      const x = xShift - xSpan * 0.5 + u * xSpan;
      const y = yCenter + Math.sin(u * Math.PI * 1.6 + phase) * amp;
      pts.push(rotPt(x, y, rot));
    }
    paths.push(multiCubicD(pts));
  }
  return paths;
}

function genSpiralShell(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  for (let i = 0; i < count; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const baseA = rot + (TAU * i) / count;
    const band = count > 16 ? (i % 2) : 0;
    const rStart = band === 0 ? 24 : 64;
    const rEnd = band === 0 ? (count > 16 ? 86 : 118) : 122;
    const sweep = dir * (0.9 + 1.1 * s);
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      const a = baseA + u * sweep;
      const r = rStart + (rEnd - rStart) * u;
      pts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r]);
    }
    paths.push(multiCubicD(pts));
  }
  return paths;
}

function genDiamondKite(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  const R = 124;
  for (let i = 0; i < count; i++) {
    const ring = count > 18 ? (i % 2) : 0;
    const rad = ring === 0 ? R : R * 0.62;
    const a1 = rot + (TAU * i) / count;
    const minDelta = (TAU / Math.max(3, count)) * 1.42;
    const a2 = a1 + Math.max(minDelta, (0.65 + 0.95 * s) + (i % 2) * 0.25);
    const p0 = [CX + Math.cos(a1) * rad, CY + Math.sin(a1) * rad];
    const p3 = [CX + Math.cos(a2) * rad, CY + Math.sin(a2) * rad];
    const midA = (a1 + a2) * 0.5;
    const ctrlR = rad * (0.58 + (i % 3) * 0.14);
    const ctrl = [CX + Math.cos(midA) * ctrlR, CY + Math.sin(midA) * ctrlR];
    paths.push(quadD(p0, ctrl, p3));
  }
  return paths;
}

function genOceanWave(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  const segW = 240 * Math.min(1, 0.45 + 0.55 * s);
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
    const yBase = u * 102;
    const xCenter = count > 12 ? (((i % 3) - 1) * (120 - segW * 0.5)) : 0;
    const slope = (i % 3 === 0 ? 1 : -1) * (24 + (i % 2) * 14);
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const x = xCenter - segW * 0.5 + t * segW;
      const crest = Math.sin(t * TAU + i * 0.9) * (16 + (i % 3) * 5);
      pts.push(rotPt(x, yBase + (t - 0.5) * slope + crest, rot));
    }
    paths.push(multiCubicD(pts));
  }
  return paths;
}

function genHeartTapestry(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  const heartPt = (t, sc) => {
    const x = 16 * Math.pow(Math.sin(t), 3) * sc;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * sc;
    return rotPt(x, y, rot);
  };
  for (let i = 0; i < count; i++) {
    const t1 = (TAU * i) / count;
    const t2 = t1 + 0.72 + 0.95 * s;
    const sc = (count > 16 && i % 2 === 1) ? 4.8 : 7.0;
    const p0 = heartPt(t1, sc);
    const p3 = heartPt(t2, sc);
    const mid = [(p0[0] + p3[0]) * 0.5, (p0[1] + p3[1]) * 0.5];
    const c1 = [p0[0] * 0.78 + CX * 0.22, p0[1] * 0.78 + CY * 0.22];
    const c2 = [mid[0] * 0.82 + CX * 0.18, mid[1] * 0.82 + CY * 0.18];
    paths.push(cubicD(p0, c1, c2, p3));
  }
  return paths;
}

function genStarburstCrown(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  const rays = Math.ceil(count * 0.62);
  const hoops = count - rays;
  for (let i = 0; i < rays; i++) {
    const a = rot + (TAU * i) / rays;
    const r0 = count > 16 && i % 2 === 1 ? 58 : 26;
    const r1 = 122;
    const a2 = a + (0.42 + 0.55 * s) * (i % 2 === 0 ? 1 : -1);
    const p0 = [CX + Math.cos(a) * r0, CY + Math.sin(a) * r0];
    const p3 = [CX + Math.cos(a2) * r1, CY + Math.sin(a2) * r1];
    const midA = (a + a2) * 0.5;
    const ctrl = [CX + Math.cos(midA + 0.2) * ((r0 + r1) * 0.52), CY + Math.sin(midA + 0.2) * ((r0 + r1) * 0.52)];
    paths.push(quadD(p0, ctrl, p3));
  }
  for (let i = 0; i < hoops; i++) {
    const r = 46 + (i / Math.max(1, hoops - 1)) * 72;
    const a0 = rot + i * 1.1;
    const span = Math.PI * (0.55 + 0.5 * s);
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const a = a0 + (span * k) / 4;
      pts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r]);
    }
    paths.push(multiCubicD(pts));
  }
  return paths;
}

function genGrandMandala(count, rng, rot) {
  const paths = [];
  const s = arcSpanScale(count);
  const rings = count <= 18 ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const ring = i % rings;
    const dir = i % 2 === 0 ? 1 : -1;
    const r1 = 30 + ring * 24;
    const r2 = Math.min(124, r1 + 48);
    const a1 = rot + (TAU * i) / count;
    const span = dir * Math.max((TAU / count) * 1.6, 0.55 + 0.72 * s);
    const a2 = a1 + span;
    const p0 = [CX + Math.cos(a1) * r1, CY + Math.sin(a1) * r1];
    const p3 = [CX + Math.cos(a2) * r2, CY + Math.sin(a2) * r2];
    const mA = (a1 + a2) * 0.5;
    const c1 = [CX + Math.cos(a1 + span * 0.35) * r2, CY + Math.sin(a1 + span * 0.35) * r2];
    const c2 = [CX + Math.cos(mA) * ((r1 + r2) * 0.45), CY + Math.sin(mA) * ((r1 + r2) * 0.45)];
    paths.push(cubicD(p0, c1, c2, p3));
  }
  return paths;
}

const MOTIFS = [
  ['Weave Lattice', genWeaveLattice, 'Tap the top uncrossed ribbon first.'],
  ['Petal Rosette', genPetalRosette, 'Follow each curved petal to find the top thread.'],
  ['Silk Butterfly', genSilkButterfly, 'Peel the upper wing threads outward to clear the center.'],
  ['Celtic Braid', genCelticBraid, 'Trace the braid crossings from top layer down.'],
  ['Spiral Shell', genSpiralShell, 'Unwind outer spiral threads that sit above the core.'],
  ['Diamond Kite', genDiamondKite, 'Spot the cleanest top chord before tapping.'],
  ['Ocean Wave', genOceanWave, 'Clear the cresting top waves to unlock lower currents.'],
  ['Heart Tapestry', genHeartTapestry, 'Unstitch the upper arches to free the inner weave.'],
  ['Starburst Crown', genStarburstCrown, 'Remove overlapping hoops and top rays in order.'],
  ['Grand Mandala', genGrandMandala, 'Pinch to zoom in on dense mandala crossings.'],
];

// Target ribbon count matching the 10-chapter curve (3 -> 50) with sawtooth breathers
function targetRibbonCount(levelNum) {
  if (levelNum <= 10) return [3, 4, 5, 6, 7, 8, 9, 10, 12, 14][levelNum - 1];
  const chapter = Math.floor((levelNum - 1) / 10); // 1..9
  const pos = ((levelNum - 1) % 10) + 1; // 1..10
  const base = 11 + chapter * 3.8;
  const wave = pos === 1 ? -1.8 : pos === 5 ? 1.5 : pos === 10 ? 3.2 : (pos - 5) * 0.45;
  return Math.max(11, Math.min(50, Math.round(base + wave)));
}

function targetWidth(ribbonCount) {
  if (ribbonCount <= 6) return 2.5;
  if (ribbonCount <= 14) return 2.25;
  if (ribbonCount <= 22) return 2.0;
  if (ribbonCount <= 30) return 1.8;
  if (ribbonCount <= 38) return 1.65;
  return 1.48;
}

/** Shuffle layering order slightly while keeping top ribbons clean, then greedy graph-color crossings. */
function buildLevelRows(paths, width, rng) {
  // Deterministic Fisher-Yates shuffle so visual z-order isn't trivially sequential
  const ordered = paths.slice();
  for (let i = ordered.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  }

  const curves = ordered.map(d => parseSvgPathToPolyline(d, 4.0));
  const adj = Array.from({ length: ordered.length }, () => new Set());
  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      if (findCrossings(curves[i], curves[j]).length > 0) {
        adj[i].add(j);
        adj[j].add(i);
      }
    }
  }

  // Greedy high-contrast coloring so crossing neighbors use distinct colors
  const colorIdx = new Array(ordered.length).fill(-1);
  for (let i = 0; i < ordered.length; i++) {
    const used = new Set();
    for (const nb of adj[i]) {
      if (colorIdx[nb] >= 0) used.add(colorIdx[nb]);
    }
    let pick = i % PALETTE.length;
    for (let step = 0; step < PALETTE.length; step++) {
      const cand = (i + step) % PALETTE.length;
      if (!used.has(cand)) { pick = cand; break; }
    }
    colorIdx[i] = pick;
  }

  return ordered.map((d, idx) => ({
    d,
    color: PALETTE[colorIdx[idx]],
    width,
    wireId: idx + 1,
  }));
}

function main() {
  const rng = mulberry32(20261217);
  const levels = [];

  for (let n = 1; n <= 100; n++) {
    const count = targetRibbonCount(n);
    const width = targetWidth(count);
    const motifIdx = (n - 1) % MOTIFS.length;
    const [motifName, genFn, tip] = MOTIFS[motifIdx];
    const chapter = Math.floor((n - 1) / 10) + 1;
    const rot = n === 1 ? 0.12 : ((n * 0.43) % TAU);

    let rows;
    if (n === 1) {
      // Crisp 3-ribbon onboarding level with guaranteed crossings
      rows = buildLevelRows([
        'M 110 72 C 118 164 212 184 236 314',
        'M 62 246 C 146 210 198 134 304 108',
        'M 68 136 C 134 140 190 218 298 242',
      ], 2.5, rng);
    } else {
      const rawPaths = genFn(count, rng, rot);
      rows = buildLevelRows(rawPaths, width, rng);
    }

    const name = n === 1 ? 'First Stitch'
      : n === 100 ? 'Grand Tapestry'
      : `${motifName} ${chapter > 1 ? `· Ch.${chapter}` : ''}`.trim();

    const spec = { level: n, name, tip, rows };

    // Verify 100% solvability via headless Hint solver (including Ice mechanic)
    const sim = createTangleSim({ levelNumber: n, levelSpec: spec });
    const snap0 = sim.getSnapshot();
    const totalCrossings = snap0.ribbons.reduce((a, r) => a + r.crossings.length, 0);
    if (totalCrossings < 2) {
      throw new Error(`Level ${n} (${name}) has too few crossings (${totalCrossings})`);
    }
    for (let guard = 0; guard < count + 5 && sim.getSnapshot().phase === 'live'; guard++) {
      const target = sim.findHintTarget();
      if (target < 0) throw new Error(`Level ${n} (${name}) deadlocked!`);
      const res = sim.tapRibbon(target);
      if (!res.cleared) throw new Error(`Level ${n} hint ribbon ${target} failed to clear!`);
      for (let f = 0; f < 35; f++) sim.step(1 / 60);
    }
    if (sim.getSnapshot().phase !== 'win') {
      throw new Error(`Level ${n} (${name}) did not finish in win state!`);
    }

    levels.push(spec);
  }

  const out = { version: 2, generator: 'tangle-original-v1', levels };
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
