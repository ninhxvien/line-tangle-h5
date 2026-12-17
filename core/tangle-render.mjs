/**
 * Canvas 2D 3D Tubular Thread & Rich VFX Renderer for Line Tangle.
 * Includes: Soft directional shadows, glossy beads, flowing Hint shimmer,
 * bead motion sparkle trails, teardrop paint-splash bursts, ice-crystal shatter shards,
 * crossing X-impact flashes, staggered grey motif win reveal, and 2-layer confetti.
 */
import { pointAtS, sliceCurve } from './spline.mjs';

const TAU = Math.PI * 2;
const BOARD_W = 360;
const BOARD_H = 396;

function strokePolyline(ctx, pts) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function drawFourPointStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.34;
    const a = (TAU * i) / 8;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGlossyBead(ctx, x, y, r, color, iceLayers, isHinted, darkMode, animTime) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + 1.4, y + 2.2, r * 1.05, 0, TAU);
  ctx.fillStyle = darkMode ? 'rgba(0,0,0,0.45)' : 'rgba(54, 42, 26, 0.24)';
  ctx.fill();

  const g = ctx.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.12, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.24, color);
  g.addColorStop(0.8, color);
  g.addColorStop(1, '#1a1e24');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();

  if (isHinted) {
    const pulse = 1 + Math.sin(animTime * 9) * 0.2;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.65 * pulse, 0, TAU);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  if (iceLayers > 0) {
    ctx.beginPath();
    ctx.arc(x, y, r * 1.28, 0, TAU);
    ctx.fillStyle = 'rgba(125, 226, 255, 0.68)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.fillStyle = '#0c4a6e';
    ctx.font = '900 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(iceLayers), x, y + 0.5);
  }
  ctx.restore();
}

function drawRibbon(ctx, r, isHinted, darkMode, animTime) {
  const pts = (r.left <= 0.001 && r.right >= 0.999) ? r.curve.points : sliceCurve(r.curve, r.left, r.right);
  const tubeW = Math.max(4.6, r.width * 1.75);
  const flashing = animTime < r.flashUntil;
  const blockedWiggle = r.state === 'blocked' && r.anim?.stage === 'hold' ? Math.sin(animTime * 90) * 1.6 : 0;

  ctx.save();
  if (blockedWiggle) ctx.translate(blockedWiggle, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Soft directional drop shadow (over/under visual depth cue)
  ctx.save();
  ctx.translate(1.5, 2.8);
  ctx.strokeStyle = darkMode ? 'rgba(0, 0, 0, 0.52)' : 'rgba(68, 52, 32, 0.22)';
  ctx.lineWidth = tubeW + 1.8;
  strokePolyline(ctx, pts);
  ctx.restore();

  if (flashing || isHinted) {
    ctx.strokeStyle = flashing ? 'rgba(239, 68, 68, 0.72)' : 'rgba(245, 158, 11, 0.6)';
    ctx.lineWidth = tubeW + 7.2;
    strokePolyline(ctx, pts);
  }

  // Pass 2: Rim + main vivid color tube
  ctx.strokeStyle = darkMode ? 'rgba(0,0,0,0.45)' : 'rgba(30, 24, 18, 0.22)';
  ctx.lineWidth = tubeW + 1.4;
  strokePolyline(ctx, pts);

  ctx.strokeStyle = r.color;
  ctx.lineWidth = tubeW;
  strokePolyline(ctx, pts);

  // Pass 3: Specular highlight along top edge
  ctx.save();
  ctx.translate(-0.7, -1.0);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
  ctx.lineWidth = Math.max(1.3, tubeW * 0.28);
  strokePolyline(ctx, pts);
  ctx.restore();

  // Flowing golden shimmer dot traveling along Hinted ribbon
  if (isHinted) {
    const sPos = (animTime * 0.85) % 1;
    const hp = pointAtS(r.curve, sPos);
    drawFourPointStar(ctx, hp.x, hp.y, 7.5, '#fff6c2');
  }

  const pA = pointAtS(r.curve, r.left);
  const pB = pointAtS(r.curve, r.right);
  const beadR = Math.max(5.2, tubeW * 0.96);
  drawGlossyBead(ctx, pA.x, pA.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime);
  drawGlossyBead(ctx, pB.x, pB.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime);
  ctx.restore();
}

export function renderTangleFrame({
  bg, ov, w, h, ovW, ovH, baseScale, baseOffX, baseOffY, cam,
  snap, mode, finishAge, darkMode, animTime,
  splashes, trailDots, iceShards, hitBursts, floatingTexts, confetti,
}) {
  bg.clearRect(0, 0, w, h);
  bg.save();
  bg.translate(baseOffX, baseOffY);
  bg.scale(baseScale, baseScale);
  bg.translate(cam.x, cam.y);
  bg.scale(cam.z, cam.z);

  // Warm win celebration glow behind completed grey motif
  if (mode === 'won' && finishAge > 0.12) {
    const u = Math.min(1, (finishAge - 0.12) / 0.4);
    const wg = bg.createRadialGradient(BOARD_W * 0.5, BOARD_H * 0.5, 10, BOARD_W * 0.5, BOARD_H * 0.5, 190);
    wg.addColorStop(0, `rgba(255, 214, 102, ${u * 0.26})`);
    wg.addColorStop(1, 'rgba(255, 214, 102, 0)');
    bg.fillStyle = wg;
    bg.fillRect(0, 0, BOARD_W, BOARD_H);
  }

  // Staggered grey completed motif reveal
  bg.save();
  bg.lineCap = 'round';
  bg.lineJoin = 'round';
  bg.strokeStyle = darkMode ? '#9aa5be' : '#968b78';
  const totalR = Math.max(1, snap.ribbons.length);
  snap.ribbons.forEach((r, idx) => {
    const delay = mode === 'won' ? 0.1 + (idx / totalR) * 0.24 : 0;
    const alpha = mode === 'won'
      ? Math.min(0.92, Math.max(0.14, (finishAge - delay) / 0.18))
      : (darkMode ? 0.12 : 0.16);
    bg.globalAlpha = alpha;
    bg.lineWidth = mode === 'won' ? 2.4 : 1.5;
    strokePolyline(bg, r.curve.points);
    if (mode === 'won' && finishAge >= delay + 0.08) {
      const p0 = r.curve.points[0], p1 = r.curve.points[r.curve.points.length - 1];
      bg.fillStyle = darkMode ? '#cbd5e1' : '#7b705f';
      bg.beginPath(); bg.arc(p0.x, p0.y, 3.2, 0, TAU); bg.fill();
      bg.beginPath(); bg.arc(p1.x, p1.y, 3.2, 0, TAU); bg.fill();
    }
  });
  bg.restore();

  for (const r of snap.ribbons) {
    if (r.state === 'removed') continue;
    drawRibbon(bg, r, r.id === snap.hintedId, darkMode, animTime);
  }

  // Sparkle motion trail dots behind racing beads
  for (const td of trailDots) {
    const u = td.age / td.life;
    if (u >= 1) continue;
    bg.save();
    bg.globalAlpha = (1 - u) * 0.72;
    bg.fillStyle = td.color;
    bg.beginPath();
    bg.arc(td.x, td.y, td.r * (1 - u * 0.55), 0, TAU);
    bg.fill();
    bg.restore();
  }

  // Upgraded teardrop paint-splash bursts + sparkle stars (matching YouTube gameplay reference)
  for (const sp of splashes) {
    const u = sp.age / sp.life;
    if (u >= 1) continue;
    const ease = 1 - (1 - u) * (1 - u);
    bg.save();
    // Soft ink blot settling on paper
    bg.globalAlpha = Math.max(0, (1 - u) * 0.24);
    bg.fillStyle = sp.color;
    bg.beginPath();
    bg.arc(sp.x, sp.y, 10 + ease * 14, 0, TAU);
    bg.fill();

    // Crisp outer splash ring
    bg.globalAlpha = Math.max(0, 1 - u * 1.15);
    bg.beginPath(); bg.arc(sp.x, sp.y, 6 + ease * 21, 0, TAU);
    bg.strokeStyle = sp.color; bg.lineWidth = 3.2 * (1 - u); bg.stroke();

    // Elongated paint droplets radiating outward
    bg.fillStyle = sp.color;
    for (const d of sp.drops) {
      const px = sp.x + d.dx * ease;
      const py = sp.y + d.dy * ease;
      bg.save();
      bg.translate(px, py);
      bg.rotate(d.ang);
      bg.beginPath();
      bg.ellipse(0, 0, d.r * 1.55 * (1 - u * 0.45), d.r * 0.78 * (1 - u * 0.45), 0, 0, TAU);
      bg.fill();
      bg.restore();
    }
    if (u < 0.65) {
      drawFourPointStar(bg, sp.x, sp.y, 9 * (1 - u), '#ffffff');
    }
    bg.restore();
  }

  // Ice crystal shatter shards
  for (const sh of iceShards) {
    const u = sh.age / sh.life;
    if (u >= 1) continue;
    bg.save();
    bg.translate(sh.x, sh.y);
    bg.rotate(sh.rot + sh.spin * sh.age);
    bg.globalAlpha = 1 - u;
    bg.fillStyle = '#bae6fd';
    bg.strokeStyle = '#ffffff';
    bg.lineWidth = 1;
    bg.beginPath();
    bg.moveTo(0, -sh.size); bg.lineTo(sh.size * 0.8, sh.size * 0.7); bg.lineTo(-sh.size * 0.8, sh.size * 0.7);
    bg.closePath(); bg.fill(); bg.stroke();
    bg.restore();
  }

  // Red crossing-blocked X-impact + shockwave
  for (const hb of hitBursts) {
    const u = hb.age / hb.life;
    if (u >= 1) continue;
    bg.save();
    bg.globalAlpha = 1 - u;
    bg.strokeStyle = '#ef4444';
    bg.lineWidth = 3.2 * (1 - u * 0.45);
    bg.beginPath(); bg.arc(hb.x, hb.y, 7 + u * 24, 0, TAU); bg.stroke();
    const xr = 7 + u * 5;
    bg.lineCap = 'round';
    bg.beginPath();
    bg.moveTo(hb.x - xr, hb.y - xr); bg.lineTo(hb.x + xr, hb.y + xr);
    bg.moveTo(hb.x + xr, hb.y - xr); bg.lineTo(hb.x - xr, hb.y + xr);
    bg.stroke();
    bg.restore();
  }

  // Floating combo & mistake callouts
  for (const ft of floatingTexts) {
    const u = ft.age / ft.life;
    if (u >= 1) continue;
    const pop = u < 0.2 ? 0.75 + (u / 0.2) * 0.35 : 1.05;
    bg.save();
    bg.translate(ft.x, ft.y - u * 30);
    bg.scale(pop, pop);
    bg.globalAlpha = Math.min(1, (1 - u) * 1.9);
    bg.font = '900 15px "Fredoka", "Nunito", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.fillStyle = '#ffffff'; bg.strokeStyle = ft.color; bg.lineWidth = 4;
    bg.strokeText(ft.text, 0, 0);
    bg.fillText(ft.text, 0, 0);
    bg.restore();
  }

  if (mode === 'won' && finishAge >= 0.34) {
    const u = Math.min(1, (finishAge - 0.34) / 0.28);
    const spring = u < 0.7 ? 0.65 + (u / 0.7) * 0.48 : 1.13 - ((u - 0.7) / 0.3) * 0.13;
    bg.save();
    bg.translate(BOARD_W * 0.5, BOARD_H - 24);
    bg.scale(spring, spring);
    bg.globalAlpha = u;
    bg.font = '700 24px "Fredoka", "Nunito", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.fillStyle = darkMode ? '#f8fafc' : '#5b4028';
    bg.fillText(snap.mistakes === 0 ? 'Brilliant!' : 'Well Done!', 0, 0);
    bg.restore();
  }
  bg.restore();

  ov.clearRect(0, 0, ovW, ovH);
  for (const f of confetti) {
    const u = (animTime - f.at) / f.life;
    if (u < 0 || u >= 1) continue;
    const age = animTime - f.at;
    const drag = (1 - Math.exp(-2.2 * age)) / 2.2;
    const tilt = Math.cos(f.a + age * f.spin * 0.55);
    ov.save();
    ov.translate(f.x + f.dx * drag + age * 16 * Math.sin(f.a + age * 7), f.y + f.dy * drag + 410 * age * age);
    ov.globalAlpha = Math.max(0, Math.min(1, (1 - u) * 3.8));
    ov.rotate(f.a + age * f.spin);
    ov.scale(0.24 + 0.76 * Math.abs(tilt), 1);
    ov.fillStyle = tilt >= 0 ? f.c : f.fold;
    ov.fillRect(-f.r, -f.r * 0.56, 2 * f.r, 1.12 * f.r);
    ov.restore();
  }
}
