/**
 * Canvas 2D 3D Tubular Thread, Soft Drop Shadow, Glossy Beads & Paint Splash Renderer for Line Tangle.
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
    const pulse = 1 + Math.sin(animTime * 9) * 0.18;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.65 * pulse, 0, TAU);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  if (iceLayers > 0) {
    ctx.beginPath();
    ctx.arc(x, y, r * 1.25, 0, TAU);
    ctx.fillStyle = 'rgba(125, 226, 255, 0.62)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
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

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Soft directional drop shadow (clearly communicates over/under crossing order)
  ctx.save();
  ctx.translate(1.5, 2.8);
  ctx.strokeStyle = darkMode ? 'rgba(0, 0, 0, 0.52)' : 'rgba(68, 52, 32, 0.22)';
  ctx.lineWidth = tubeW + 1.8;
  strokePolyline(ctx, pts);
  ctx.restore();

  if (flashing || isHinted) {
    ctx.strokeStyle = flashing ? 'rgba(239, 68, 68, 0.65)' : 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = tubeW + 6.5;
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = Math.max(1.3, tubeW * 0.28);
  strokePolyline(ctx, pts);
  ctx.restore();

  const pA = pointAtS(r.curve, r.left);
  const pB = pointAtS(r.curve, r.right);
  const beadR = Math.max(5.2, tubeW * 0.96);
  drawGlossyBead(ctx, pA.x, pA.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime);
  drawGlossyBead(ctx, pB.x, pB.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime);
  ctx.restore();
}

export function renderTangleFrame({
  bg, ov, w, h, ovW, ovH, baseScale, baseOffX, baseOffY, cam,
  snap, mode, finishAge, darkMode, animTime, splashes, hitBursts, floatingTexts, confetti,
}) {
  bg.clearRect(0, 0, w, h);
  bg.save();
  bg.translate(baseOffX, baseOffY);
  bg.scale(baseScale, baseScale);
  bg.translate(cam.x, cam.y);
  bg.scale(cam.z, cam.z);

  // Grey completed motif reveal (learned from video 00:08, 00:25, 01:14)
  const motifAlpha = mode === 'won'
    ? Math.min(0.92, Math.max(0.18, (finishAge - 0.12) / 0.26))
    : (darkMode ? 0.12 : 0.16);
  bg.save();
  bg.lineCap = 'round';
  bg.lineJoin = 'round';
  bg.globalAlpha = motifAlpha;
  bg.strokeStyle = darkMode ? '#9aa5be' : '#9c9382';
  for (const r of snap.ribbons) {
    bg.lineWidth = mode === 'won' ? 2.4 : 1.5;
    strokePolyline(bg, r.curve.points);
    if (mode === 'won') {
      const p0 = r.curve.points[0], p1 = r.curve.points[r.curve.points.length - 1];
      bg.fillStyle = darkMode ? '#cbd5e1' : '#807768';
      bg.beginPath(); bg.arc(p0.x, p0.y, 3.2, 0, TAU); bg.fill();
      bg.beginPath(); bg.arc(p1.x, p1.y, 3.2, 0, TAU); bg.fill();
    }
  }
  bg.restore();

  for (const r of snap.ribbons) {
    if (r.state === 'removed') continue;
    drawRibbon(bg, r, r.id === snap.hintedId, darkMode, animTime);
  }

  for (const sp of splashes) {
    const u = sp.age / sp.life;
    if (u >= 1) continue;
    const ease = 1 - (1 - u) * (1 - u);
    bg.save();
    bg.globalAlpha = Math.max(0, 1 - u * 1.15);
    bg.beginPath(); bg.arc(sp.x, sp.y, 6 + ease * 18, 0, TAU);
    bg.strokeStyle = sp.color; bg.lineWidth = 3 * (1 - u); bg.stroke();
    bg.fillStyle = sp.color;
    for (const d of sp.drops) {
      bg.beginPath(); bg.arc(sp.x + d.dx * ease, sp.y + d.dy * ease, d.r * (1 - u * 0.55), 0, TAU); bg.fill();
    }
    bg.restore();
  }

  for (const hb of hitBursts) {
    const u = hb.age / hb.life;
    if (u >= 1) continue;
    bg.save(); bg.globalAlpha = 1 - u; bg.strokeStyle = '#ef4444'; bg.lineWidth = 3.2 * (1 - u * 0.5);
    bg.beginPath(); bg.arc(hb.x, hb.y, 7 + u * 22, 0, TAU); bg.stroke(); bg.restore();
  }

  for (const ft of floatingTexts) {
    const u = ft.age / ft.life;
    if (u >= 1) continue;
    bg.save();
    bg.globalAlpha = Math.min(1, (1 - u) * 1.8);
    bg.font = '900 15px "Nunito", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.fillStyle = '#ffffff'; bg.strokeStyle = ft.color; bg.lineWidth = 4;
    bg.strokeText(ft.text, ft.x, ft.y - u * 28);
    bg.fillText(ft.text, ft.x, ft.y - u * 28);
    bg.restore();
  }

  if (mode === 'won' && finishAge >= 0.34) {
    const u = Math.min(1, (finishAge - 0.34) / 0.25);
    bg.save(); bg.globalAlpha = u;
    bg.font = '900 22px "Nunito", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.fillStyle = darkMode ? '#f8fafc' : '#5b4028';
    bg.fillText(snap.mistakes === 0 ? 'Brilliant!' : 'Well Done!', BOARD_W * 0.5, BOARD_H - 22);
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
