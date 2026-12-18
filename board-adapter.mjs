/**
 * Line Tangle — 60/120 FPS Board Adapter (Pinch/Wheel Zoom 4.0x, Pan, Auto-Fit & Rich VFX).
 */
import { GAME_CONFIG } from './config.mjs';
import { createTangleSim } from './core/tangle-sim.mjs';
import { pointAtS } from './core/spline.mjs';
import { renderTangleFrame } from './core/tangle-render.mjs';

const TAU = Math.PI * 2;
const BOARD_W = 360;
const BOARD_H = 396;
const MAX_ZOOM = 4.0;
const CONFETTI_INKS = [
  ['#e03e52', '#a82234'], ['#1d78d8', '#124f96'], ['#1f9d68', '#126b45'],
  ['#f08c1a', '#b5600a'], ['#7c45c8', '#522691'], ['#f4c430', '#b88b12'],
  ['#ec4899', '#a62666'], ['#22b8cf', '#117a8b'],
];
const PRAISE_WORDS = ['Nice!', 'Great!', 'Smooth!', 'Brilliant!', 'Master!'];

export function createBoardAdapter({
  playEl, stageEl, boardCanvas, overlayCanvas, audio, onStateChange, onWinReady, onFull,
}) {
  let w = 390, h = 500, ovW = 390, ovH = 740;
  let bg = null, ov = null, darkMode = false;
  let baseScale = 1, baseOffX = 0, baseOffY = 0;
  let contentBox = { minX: 0, minY: 0, w: BOARD_W, h: BOARD_H };
  const cam = { z: 1, x: 0, y: 0 };

  let sim = null;
  let currentEntry = { level: 1, label: 'Level 1', modeType: 'levels' };
  let mode = 'idle', paused = false, animTime = 0, finishAge = 0, introAge = 0;
  let winNotified = false, winConfettiFired = false, trailTimer = 0;
  let levelElapsedSec = 0, maxCombo = 0, hintsUsed = 0;
  let lastNow = performance.now(), frameStart = null, frameCount = 0, fps = 0, rafId = 0, destroyed = false;

  const splashes = [], trailDots = [], iceShards = [], floatingTexts = [], hitBursts = [], confetti = [];
  const pointers = new Map();
  let touchMode = 'none', downInfo = null, pinchRef = null, cachedRect = null;

  function setupCtx(canvas, cw, ch) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function clampCam(z, x, y) {
    cam.z = Math.max(1, Math.min(MAX_ZOOM, z));
    const minX = contentBox.minX - (cam.z - 1) * contentBox.w;
    const maxX = contentBox.minX;
    const minY = contentBox.minY - (cam.z - 1) * contentBox.h;
    const maxY = contentBox.minY;
    cam.x = Math.max(minX - contentBox.minX * cam.z, Math.min(maxX - contentBox.minX * cam.z, x));
    cam.y = Math.max(minY - contentBox.minY * cam.z, Math.min(maxY - contentBox.minY * cam.z, y));
  }

  const emitState = () => onStateChange?.(getSnapshot());
  function resetCamera() { clampCam(1, 0, 0); emitState(); }
  function zoomBy(factor, anchorUx = contentBox.minX + contentBox.w * 0.5, anchorUy = contentBox.minY + contentBox.h * 0.5) {
    const prevZ = cam.z;
    const nextZ = Math.max(1, Math.min(MAX_ZOOM, prevZ * factor));
    const ratio = nextZ / prevZ;
    clampCam(nextZ, anchorUx - (anchorUx - cam.x) * ratio, anchorUy - (anchorUy - cam.y) * ratio);
    emitState();
  }

  function resize() {
    if (!stageEl || !playEl) return;
    w = Math.max(120, stageEl.clientWidth);
    h = Math.max(120, stageEl.clientHeight);
    ovW = Math.max(120, playEl.clientWidth);
    ovH = Math.max(120, playEl.clientHeight);
    const padX = Math.max(24, w * 0.085);
    const padY = Math.max(28, h * 0.075);
    const fitScale = Math.min((w - padX * 2) / contentBox.w, (h - padY * 2) / contentBox.h);
    const maxNaturalScale = Math.min(w / 336, h / 372);
    baseScale = Math.min(fitScale, maxNaturalScale);
    baseOffX = (w - contentBox.w * baseScale) * 0.5 - contentBox.minX * baseScale;
    baseOffY = (h - contentBox.h * baseScale) * 0.5 - contentBox.minY * baseScale;
    bg = setupCtx(boardCanvas, w, h);
    ov = setupCtx(overlayCanvas, ovW, ovH);
    cachedRect = boardCanvas.getBoundingClientRect();
  }

  function clientToBoard(clientX, clientY) {
    const r = cachedRect || boardCanvas.getBoundingClientRect();
    const ux = (clientX - r.left - baseOffX) / baseScale;
    const uy = (clientY - r.top - baseOffY) / baseScale;
    return { ux, uy, bx: (ux - cam.x) / cam.z, by: (uy - cam.y) / cam.z };
  }

  function spawnPaintSplash(bx, by, color) {
    // Soft multi-lobed watercolor ink blot (matches v2_32s.png organic watercolor wash!)
    const lobes = Array.from({ length: 16 }, (_, i) => {
      const a = (TAU * i) / 16 + (Math.random() - 0.5) * 0.45;
      const dist = 3 + Math.random() * 14;
      return { dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, r: 9 + Math.random() * 13, alpha: 0.08 + Math.random() * 0.09 };
    });
    const drops = Array.from({ length: 22 }, (_, i) => {
      const a = (TAU * i) / 22 + (Math.random() - 0.5) * 0.35;
      const dist = 16 + Math.random() * 22;
      return { ang: a, dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, r: 1.2 + Math.random() * 2.4, alpha: 0.25 + Math.random() * 0.35 };
    });
    splashes.push({ x: bx, y: by, color, age: 0, life: 0.72, lobes, drops });
  }

  function spawnIceShatter(ribbon) {
    if (!ribbon) return;
    for (const s of [0, 1]) {
      const pt = pointAtS(ribbon.curve, s);
      for (let i = 0; i < 6; i++) {
        const a = (TAU * i) / 6 + Math.random() * 0.5;
        const spd = 28 + Math.random() * 55;
        iceShards.push({
          x: pt.x, y: pt.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 16,
          size: 3.5 + Math.random() * 3, rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 10,
          age: 0, life: 0.46,
        });
      }
    }
  }

  function spawnWinConfetti() {
    confetti.length = 0;
    for (let i = 0; i < 110; i++) {
      const fromLeft = i % 2 === 0;
      const pair = CONFETTI_INKS[i % CONFETTI_INKS.length];
      confetti.push({
        x: i < 74 ? ovW * (0.18 + Math.random() * 0.64) : (fromLeft ? 18 : ovW - 18),
        y: i < 74 ? ovH * (0.36 + Math.random() * 0.16) : ovH * (0.34 + Math.random() * 0.24),
        at: animTime + Math.random() * 0.14,
        life: 1.55 + Math.random() * 0.65,
        dx: i < 74 ? (Math.random() - 0.5) * 420 : (fromLeft ? 1 : -1) * (210 + Math.random() * 310),
        dy: -(420 + Math.random() * 520),
        c: pair[0], fold: pair[1], r: 4.4 + Math.random() * 4.2, spin: 7 + Math.random() * 11, a: Math.random() * TAU,
        curly: i % 8 === 0,
      });
    }
  }

  function loadLevel(entry) {
    currentEntry = entry;
    sim = createTangleSim({ levelNumber: entry.level, levelSpec: entry.spec });
    const ribs = sim.getSnapshot().ribbons;
    if (ribs.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const r of ribs) {
        if (r.curve.bbox.minX < minX) minX = r.curve.bbox.minX;
        if (r.curve.bbox.minY < minY) minY = r.curve.bbox.minY;
        if (r.curve.bbox.maxX > maxX) maxX = r.curve.bbox.maxX;
        if (r.curve.bbox.maxY > maxY) maxY = r.curve.bbox.maxY;
      }
      const pad = 18;
      contentBox = {
        minX: minX - pad, minY: minY - pad,
        w: Math.max(160, (maxX - minX) + pad * 2),
        h: Math.max(160, (maxY - minY) + pad * 2),
      };
    } else {
      contentBox = { minX: 0, minY: 0, w: BOARD_W, h: BOARD_H };
    }
    mode = 'live'; finishAge = 0; introAge = 0; levelElapsedSec = 0; maxCombo = 0; hintsUsed = 0;
    winNotified = false; winConfettiFired = false;
    splashes.length = 0; trailDots.length = 0; iceShards.length = 0; floatingTexts.length = 0; hitBursts.length = 0; confetti.length = 0;
    pointers.clear(); touchMode = 'none'; downInfo = null; pinchRef = null;
    clampCam(1, 0, 0);
    resize();
    requestAnimationFrame(() => resize());
    emitState();
  }

  function handleSimEvents() {
    if (!sim) return;
    const evs = sim.drainEvents();
    const snap = sim.getSnapshot();
    let changed = false;
    for (const e of evs) {
      changed = true;
      if (e.type === 'clearStart') {
        if (e.combo > maxCombo) maxCombo = e.combo;
        audio?.playSfx('tap');
      }
      else if (e.type === 'splash') {
        spawnPaintSplash(e.x, e.y, e.color);
        audio?.playSfx('splash', { combo: e.combo });
        if (e.combo >= 3) {
          const word = PRAISE_WORDS[Math.min(PRAISE_WORDS.length - 1, e.combo - 3)];
          floatingTexts.push({ x: e.x, y: e.y - 10, text: `${word} ×${e.combo}`, color: e.color, age: 0, life: 0.82 });
        }
      } else if (e.type === 'hit') {
        hitBursts.push({ x: e.x, y: e.y, age: 0, life: 0.44 });
        floatingTexts.push({ x: e.x, y: e.y - 8, text: 'Blocked! -1', color: '#dc2626', age: 0, life: 0.75 });
        audio?.playSfx('hit');
      } else if (e.type === 'iceLocked') {
        const rib = snap.ribbons[e.id];
        if (rib) {
          const pt = pointAtS(rib.curve, 0.5);
          floatingTexts.push({ x: pt.x, y: pt.y - 6, text: 'Frozen!', color: '#0284c7', age: 0, life: 0.72 });
        }
        audio?.playSfx('ice');
      } else if (e.type === 'iceThaw') {
        spawnIceShatter(snap.ribbons[e.id]);
        audio?.playSfx('ice');
      } else if (e.type === 'hint') { hintsUsed++; audio?.playSfx('hint'); }
      else if (e.type === 'win') { mode = 'won'; finishAge = 0; winNotified = false; winConfettiFired = false; clampCam(1, 0, 0); audio?.playSfx('win'); emitState(); }
      else if (e.type === 'lose') { mode = 'full'; audio?.playSfx('fail'); emitState(); onFull?.(getSnapshot()); return; }
    }
    if (changed) emitState();
  }

  function pointerPair() {
    const vals = Array.from(pointers.values());
    if (vals.length < 2) return null;
    const [a, b] = vals;
    return { cx: (a.ux + b.ux) * 0.5, cy: (a.uy + b.uy) * 0.5, dist: Math.hypot(a.ux - b.ux, a.uy - b.uy) };
  }

  function onPointerDown(e) {
    if (paused || mode !== 'live' || !sim) return;
    if (e.button !== undefined && e.button !== 0) return;
    audio?.unlock();
    cachedRect = boardCanvas.getBoundingClientRect();
    const p = clientToBoard(e.clientX, e.clientY);
    pointers.set(e.pointerId, p);
    try { boardCanvas.setPointerCapture(e.pointerId); } catch {}
    if (pointers.size === 1) { touchMode = 'tap'; downInfo = { id: e.pointerId, ux: p.ux, uy: p.uy }; }
    else if (pointers.size === 2) { touchMode = 'pinch'; downInfo = null; const pair = pointerPair(); if (pair) pinchRef = { ...pair, z: cam.z }; }
    else { touchMode = 'none'; downInfo = null; }
  }

  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const p = clientToBoard(e.clientX, e.clientY);
    pointers.set(e.pointerId, p);
    if (touchMode === 'pinch' && pinchRef) {
      const q = pointerPair();
      if (!q || pinchRef.dist <= 2) return;
      const targetZ = Math.max(1, Math.min(MAX_ZOOM, (pinchRef.z * q.dist) / pinchRef.dist));
      const ratio = targetZ / cam.z;
      clampCam(targetZ, q.cx - (pinchRef.cx - cam.x) * ratio, q.cy - (pinchRef.cy - cam.y) * ratio);
      pinchRef = { ...q, z: cam.z };
      emitState();
      return;
    }
    if (downInfo && downInfo.id === e.pointerId) {
      if (Math.hypot(p.ux - downInfo.ux, p.uy - downInfo.uy) > 7) touchMode = 'pan';
      if (touchMode === 'pan' && cam.z > 1.01) clampCam(cam.z, cam.x + (p.ux - prev.ux), cam.y + (p.uy - prev.uy));
    }
  }

  function onPointerUp(e, allowTap) {
    if (!pointers.has(e.pointerId)) return;
    const isTap = allowTap && touchMode === 'tap' && downInfo?.id === e.pointerId && pointers.size === 1;
    const p = clientToBoard(e.clientX, e.clientY);
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { touchMode = 'none'; downInfo = null; pinchRef = null; }
    if (isTap && !paused && mode === 'live' && sim) {
      const id = sim.pickRibbonAt(p.bx, p.by, Math.max(9, 17 / Math.sqrt(cam.z)));
      if (id >= 0) { sim.tapRibbon(id); handleSimEvents(); }
    }
  }

  function onWheel(e) {
    if (paused || mode !== 'live') return;
    e.preventDefault();
    cachedRect = boardCanvas.getBoundingClientRect();
    const p = clientToBoard(e.clientX, e.clientY);
    zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, p.ux, p.uy);
  }

  const upHandler = e => onPointerUp(e, true);
  const cancelHandler = e => onPointerUp(e, false);
  boardCanvas.addEventListener('pointerdown', onPointerDown);
  boardCanvas.addEventListener('pointermove', onPointerMove);
  boardCanvas.addEventListener('pointerup', upHandler);
  boardCanvas.addEventListener('pointercancel', cancelHandler);
  boardCanvas.addEventListener('wheel', onWheel, { passive: false });

  function loop(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(loop);
    if (paused || document.hidden || mode === 'idle') { lastNow = now; return; }
    if (frameStart === null) frameStart = now;
    frameCount++;
    if (now - frameStart >= 500) {
      fps = Math.round((frameCount * 1000) / (now - frameStart));
      frameCount = 0; frameStart = now; emitState();
    }

    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now; animTime += dt;
    for (const list of [splashes, trailDots, hitBursts, floatingTexts]) {
      for (let i = list.length - 1; i >= 0; i--) {
        list[i].age += dt;
        if (list[i].age >= list[i].life) list.splice(i, 1);
      }
    }
    for (let i = iceShards.length - 1; i >= 0; i--) {
      const sh = iceShards[i];
      sh.age += dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.vy += 120 * dt;
      if (sh.age >= sh.life) iceShards.splice(i, 1);
    }

    if (mode === 'live' && sim) {
      introAge += dt;
      levelElapsedSec += dt;
      sim.step(dt);
      handleSimEvents();
      // Emit feathery watercolor brushstroke trail behind racing beads (matching v2_32s.png!)
      trailTimer += dt;
      if (trailTimer >= 0.016) {
        trailTimer = 0;
        for (const r of sim.getSnapshot().ribbons) {
          if (r.state === 'clearing') {
            for (const sVal of [r.left, r.right]) {
              const p = pointAtS(r.curve, sVal);
              const pNext = pointAtS(r.curve, Math.min(1, sVal + 0.03));
              const ang = Math.atan2(pNext.y - p.y, pNext.x - p.x);
              for (let k = 0; k < 2; k++) {
                trailDots.push({
                  x: p.x + (Math.random() - 0.5) * 4.5,
                  y: p.y + (Math.random() - 0.5) * 4.5,
                  ang, color: r.color, r: 1.8 + Math.random() * 2.4,
                  alpha: 0.22 + Math.random() * 0.22, age: 0, life: 0.34,
                });
              }
            }
          }
        }
      }
    } else if (mode === 'won') {
      finishAge += dt;
      if (!winConfettiFired && finishAge >= 0.28) { winConfettiFired = true; spawnWinConfetti(); }
      if (!winNotified && finishAge >= 1.48) { winNotified = true; onWinReady?.(getSnapshot()); }
    }
    if (bg && ov && sim) {
      renderTangleFrame({
        bg, ov, w, h, ovW, ovH, baseScale, baseOffX, baseOffY, cam,
        snap: sim.getSnapshot(), mode, finishAge, introAge, darkMode, animTime,
        splashes, trailDots, iceShards, hitBursts, floatingTexts, confetti,
      });
    }
  }
  rafId = requestAnimationFrame(loop);

  function getSnapshot() {
    const s = sim ? sim.getSnapshot() : null;
    const moves = s?.moves || 0;
    const mistakes = s?.mistakes || 0;
    const accuracyPct = moves > 0 ? Math.max(0, Math.round(((moves - mistakes) / moves) * 100)) : 100;
    const score = Math.max(100, (s?.totalRibbons || 3) * 45 + (mistakes === 0 ? 300 : 0) + maxCombo * 25 - Math.round(levelElapsedSec * 2));
    return {
      level: currentEntry.level, label: currentEntry.label || `Level ${currentEntry.level}`,
      name: s?.name || currentEntry.label || `Level ${currentEntry.level}`, tip: s?.tip || '',
      modeType: currentEntry.modeType || 'levels', difficulty: s?.difficulty || '', mode,
      moves, mistakes, hearts: s?.hearts ?? 3, maxHearts: s?.maxHearts ?? 3,
      totalRibbons: s?.totalRibbons || 0, clearedRibbons: s?.clearedRibbons || 0, progressPct: s?.progressPct || 0,
      combo: s?.combo || 0, maxCombo, hintsUsed, elapsedSec: Math.round(levelElapsedSec), accuracyPct, score,
      zoomPct: Math.round(cam.z * 100), freeRescueLeft: s?.freeReviveLeft ?? true, fps,
    };
  }

  return {
    loadLevel, resize, resetCamera,
    zoomIn: () => zoomBy(1.32), zoomOut: () => zoomBy(1 / 1.32),
    setDarkMode(flag) { darkMode = Boolean(flag); },
    requestHint() { if (!sim || mode !== 'live') return -1; const target = sim.requestHint(); handleSimEvents(); return target; },
    setPaused(flag) {
      paused = Boolean(flag); pointers.clear(); touchMode = 'none';
      lastNow = performance.now(); frameStart = null; frameCount = 0;
    },
    rescue({ free = true } = {}) {
      if (!sim || mode !== 'full') return false;
      const ok = sim.revive({ free }); if (!ok) return false;
      mode = 'live'; audio?.playSfx('rescue'); emitState(); return true;
    },
    getSnapshot,
    destroy() {
      destroyed = true; cancelAnimationFrame(rafId);
      boardCanvas.removeEventListener('pointerdown', onPointerDown);
      boardCanvas.removeEventListener('pointermove', onPointerMove);
      boardCanvas.removeEventListener('pointerup', upHandler);
      boardCanvas.removeEventListener('pointercancel', cancelHandler);
      boardCanvas.removeEventListener('wheel', onWheel);
    },
  };
}
