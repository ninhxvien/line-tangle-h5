/**
 * Pure headless simulation for Line Tangle (Untangle Puzzle).
 * - Reconstructed crossing-order graph (higher index = upper layer)
 * - Fast multi-tap clearing: once a ribbon commits clearing, players can tap next free ribbon immediately
 * - Blocked bounce timing: advance to blocker -> 32ms hold -> -1 heart at contact -> 215ms return
 * - Ice mechanic on advanced levels: locked ribbon thaws (-1 layer) whenever another ribbon clears
 * - Combo window 1.5s, smart Hint solver (picks highest-impact unblocked ribbon), Revive +2 hearts
 */
import { parseSvgPathToPolyline, findCrossings, pointAtS, distPointToCurve } from './spline.mjs';

export const START_HEARTS = 3;
export const COMBO_WINDOW_SEC = 1.5;
export const BLOCK_HOLD_SEC = 0.032;
export const BLOCK_RETURN_SEC = 0.215;

// High-contrast color palette (solves player complaint about similar colors on dense boards)
const CONTRAST_PALETTE = [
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

export function classifyDifficulty(levelNumber, ribbonCount) {
  if (ribbonCount >= 36 || levelNumber % 20 === 0) return 'NIGHTMARE';
  if (ribbonCount >= 22 || levelNumber % 10 === 0) return 'EXTRA HARD';
  return '';
}

export function createTangleSim({ levelNumber = 1, levelSpec } = {}) {
  const rows = levelSpec?.rows || [];
  const ribbons = rows.map((r, idx) => {
    const curve = parseSvgPathToPolyline(r.d, 3.4);
    const color = r.color || CONTRAST_PALETTE[idx % CONTRAST_PALETTE.length];
    return {
      id: idx,
      wireId: r.wireId ?? (idx + 1),
      d: r.d,
      color,
      width: Math.max(2.6, Math.min(4.8, (r.width || 2.5) * 1.35)),
      curve,
      state: 'active', // 'active' | 'clearing' | 'blocked' | 'removed'
      left: 0,
      right: 1,
      anim: null,
      iceLayers: 0,
      crossings: [], // [{ s, blockerId }] from upper layers j > idx
      flashUntil: 0,
    };
  });

  // Precompute upper-layer crossing graph (j > i sits above i)
  for (let i = 0; i < ribbons.length; i++) {
    for (let j = i + 1; j < ribbons.length; j++) {
      const hits = findCrossings(ribbons[i].curve, ribbons[j].curve);
      for (const s of hits) {
        ribbons[i].crossings.push({ s, blockerId: j });
      }
    }
    ribbons[i].crossings.sort((a, b) => a.s - b.s);
  }

  // Add Ice mechanic gently on selected deeper levels (never locks all free moves!)
  if (levelNumber >= 14 && ribbons.length >= 10) {
    const candidates = ribbons.filter(r => r.crossings.length > 0).slice(0, Math.min(2, Math.floor(levelNumber / 14)));
    for (const c of candidates) c.iceLayers = 2;
  }

  let hearts = START_HEARTS;
  let moves = 0;
  let mistakes = 0;
  let combo = 0;
  let lastClearTime = -999;
  let time = 0;
  let phase = 'live'; // 'live' | 'win' | 'lose'
  let hintedId = -1;
  let hintUntil = 0;
  let freeReviveUsed = false;
  let lastFailReason = '';
  const difficulty = classifyDifficulty(levelNumber, ribbons.length);
  const events = [];

  const pushEvent = (type, data = {}) => events.push({ type, time, ...data });

  function getActiveBlockers(r) {
    return r.crossings.filter(c => {
      const b = ribbons[c.blockerId];
      return b && (b.state === 'active' || b.state === 'blocked');
    });
  }

  function isUnblocked(r) {
    return r.state === 'active' && r.iceLayers <= 0 && getActiveBlockers(r).length === 0;
  }

  function findHintTarget() {
    let best = null;
    let bestScore = -1;
    for (const r of ribbons) {
      if (!isUnblocked(r)) continue;
      // Prefer ribbon that unblocks the most lower ribbons
      let score = 0;
      for (const other of ribbons) {
        if (other.state === 'active' && other.crossings.some(c => c.blockerId === r.id)) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        best = r;
      }
    }
    return best ? best.id : -1;
  }

  function thawIceExcept(clearedId) {
    for (const r of ribbons) {
      if (r.id !== clearedId && r.state === 'active' && r.iceLayers > 0) {
        r.iceLayers = Math.max(0, r.iceLayers - 1);
        pushEvent('iceThaw', { id: r.id, iceLayers: r.iceLayers });
      }
    }
  }

  function tapRibbon(id) {
    if (phase !== 'live') return { ok: false, reason: 'not_live' };
    const r = ribbons[id];
    if (!r || r.state !== 'active') return { ok: false, reason: 'unavailable' };

    if (r.iceLayers > 0) {
      r.flashUntil = time + 0.35;
      pushEvent('iceLocked', { id, iceLayers: r.iceLayers });
      return { ok: false, reason: 'ice_locked' };
    }

    // Block taps while another ribbon is actively bouncing from a mistake
    if (ribbons.some(o => o.state === 'blocked')) {
      return { ok: false, reason: 'recovering' };
    }

    moves++;
    const blockers = getActiveBlockers(r);
    if (blockers.length === 0) {
      r.state = 'clearing';
      const dur = Math.max(0.24, Math.min(0.46, 0.21 + r.curve.totalLen / 1150));
      r.anim = { kind: 'clear', elapsed: 0, dur };
      if (hintedId === id) { hintedId = -1; hintUntil = 0; }

      combo = (time - lastClearTime <= COMBO_WINDOW_SEC) ? combo + 1 : 1;
      lastClearTime = time;
      thawIceExcept(id);
      pushEvent('clearStart', { id, color: r.color, combo });
      return { ok: true, cleared: true, id, combo };
    }

    // Blocked! Find nearest crossing from left (0 -> s) and right (1 -> s)
    const firstS = blockers[0].s;
    const lastS = blockers[blockers.length - 1].s;
    const gapS = Math.min(0.14, 11 / Math.max(40, r.curve.totalLen));
    const leftStop = Math.max(0.03, firstS - gapS);
    const rightStop = Math.min(0.97, lastS + gapS);
    const travel = Math.max(leftStop, 1 - rightStop);
    const advDur = Math.max(0.11, Math.min(0.26, 0.08 + travel * 0.24));

    r.state = 'blocked';
    r.anim = {
      kind: 'blocked',
      stage: 'advance',
      elapsed: 0,
      advDur,
      leftStop,
      rightStop,
      hitPoint: pointAtS(r.curve, firstS),
      blockerIds: [...new Set(blockers.map(b => b.blockerId))],
      heartDeducted: false,
    };
    combo = 0;
    pushEvent('blockStart', { id, blockerIds: r.anim.blockerIds });
    return { ok: true, cleared: false, blocked: true, id, blockerIds: r.anim.blockerIds };
  }

  function pickRibbonAt(bx, by, hitRadius = 15) {
    // Test from top-most layer down to bottom-most layer (natural visual z-order!)
    let bestId = -1;
    let bestDist = hitRadius;
    for (let i = ribbons.length - 1; i >= 0; i--) {
      const r = ribbons[i];
      if (r.state !== 'active') continue;
      const d = distPointToCurve(bx, by, r.curve);
      if (d <= hitRadius) {
        // Upper layer wins immediately if touch is right on its body; else choose closest
        if (d <= Math.max(6.5, r.width * 1.45)) return r.id;
        if (d < bestDist) {
          bestDist = d;
          bestId = r.id;
        }
      }
    }
    return bestId;
  }

  function step(dt) {
    if (phase === 'win' || phase === 'lose') return;
    time += dt;
    if (hintedId >= 0 && time > hintUntil) hintedId = -1;

    let anyClearingDone = false;

    for (const r of ribbons) {
      if (r.state === 'clearing' && r.anim) {
        r.anim.elapsed += dt;
        const u = Math.min(1, r.anim.elapsed / r.anim.dur);
        const eased = u * u * (3 - 2 * u);
        r.left = 0.5 * eased;
        r.right = 1 - 0.5 * eased;
        if (u >= 1) {
          r.state = 'removed';
          r.anim = null;
          const mid = pointAtS(r.curve, 0.5);
          pushEvent('splash', { id: r.id, x: mid.x, y: mid.y, color: r.color, combo });
          anyClearingDone = true;
        }
      } else if (r.state === 'blocked' && r.anim) {
        const a = r.anim;
        a.elapsed += dt;
        if (a.stage === 'advance') {
          const u = Math.min(1, a.elapsed / a.advDur);
          const eased = 1 - (1 - u) * (1 - u);
          r.left = a.leftStop * eased;
          r.right = 1 - (1 - a.rightStop) * eased;
          if (u >= 1) {
            a.stage = 'hold';
            a.elapsed = 0;
            if (!a.heartDeducted) {
              a.heartDeducted = true;
              mistakes++;
              hearts = Math.max(0, hearts - 1);
              for (const bid of a.blockerIds) {
                if (ribbons[bid]) ribbons[bid].flashUntil = time + 0.55;
              }
              pushEvent('hit', {
                id: r.id,
                x: a.hitPoint.x,
                y: a.hitPoint.y,
                hearts,
                blockerIds: a.blockerIds,
              });
            }
          }
        } else if (a.stage === 'hold') {
          if (a.elapsed >= BLOCK_HOLD_SEC) {
            a.stage = 'return';
            a.elapsed = 0;
          }
        } else if (a.stage === 'return') {
          const u = Math.min(1, a.elapsed / BLOCK_RETURN_SEC);
          const eased = 1 - (1 - u) * (1 - u);
          r.left = a.leftStop * (1 - eased);
          r.right = a.rightStop + (1 - a.rightStop) * eased;
          if (u >= 1) {
            r.left = 0;
            r.right = 1;
            r.state = 'active';
            r.anim = null;
            if (hearts <= 0) {
              phase = 'lose';
              lastFailReason = 'A top ribbon was still crossing over that thread.';
              pushEvent('lose', { reason: lastFailReason });
              return;
            }
          }
        }
      }
    }

    if (anyClearingDone && ribbons.every(r => r.state === 'removed')) {
      phase = 'win';
      pushEvent('win', { moves, mistakes });
    }
  }

  function requestHint() {
    if (phase !== 'live') return -1;
    const target = findHintTarget();
    if (target >= 0) {
      hintedId = target;
      hintUntil = time + 3.2;
      pushEvent('hint', { id: target });
    }
    return target;
  }

  function revive({ free = true } = {}) {
    if (phase !== 'lose') return false;
    if (free) {
      if (freeReviveUsed) return false;
      freeReviveUsed = true;
    }
    hearts = 2;
    phase = 'live';
    pushEvent('revive', { free, hearts });
    return true;
  }

  function getSnapshot() {
    const total = ribbons.length;
    const cleared = ribbons.filter(r => r.state === 'removed' || r.state === 'clearing').length;
    return {
      levelNumber,
      name: levelSpec?.name || `Pattern ${levelNumber}`,
      tip: levelSpec?.tip || 'Clear upper ribbons first.',
      difficulty,
      phase,
      hearts,
      maxHearts: START_HEARTS,
      totalRibbons: total,
      clearedRibbons: cleared,
      progressPct: total ? Math.round((cleared / total) * 100) : 0,
      moves,
      mistakes,
      combo,
      hintedId,
      freeReviveLeft: !freeReviveUsed,
      lastFailReason,
      ribbons,
      time,
    };
  }

  return {
    tapRibbon,
    pickRibbonAt,
    findHintTarget,
    requestHint,
    revive,
    step,
    drainEvents() {
      const out = events.slice();
      events.length = 0;
      return out;
    },
    getSnapshot,
  };
}
