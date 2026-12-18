/**
 * Canvas 2D High-Craft 3D Glass-Marble Bead, Sleek Glossy Cord & Watercolor VFX Renderer.
 * Matches reference gameplay videos (v1_45s.png & v2_32s.png):
 * - Real soft diffused Canvas drop shadows under every cord & marble (clear 3D z-depth)
 * - Deep, saturated jewel-like 3D glass marbles (color-tinted caustic bounce, rich dark rim,
 *   crisp pinpoint top-left white specular oval + rim gleam — zero chalky white wash!)
 * - Sleek glossy colored cord with subtle color-tinted top highlight ridge
 * - Diagonal-striped frosted Ice marbles, draw-in + bead spring pop intro
 * - Feathery watercolor brushstroke trails & organic multi-lobed watercolor ink-blot splashes
 */
import { pointAtS, sliceCurve } from './spline.mjs';

const TAU = Math.PI * 2;
const colorCache = new Map();

/** Shift a #RRGGBB color lighter (+amt) or darker (-amt), cached for 60/120fps zero-GC rendering. */
function shadeHex(hex, amt) {
  const key = `${hex}|${amt}`;
  const hit = colorCache.get(key);
  if (hit) return hit;
  let c = String(hex || '#e03e52').replace('#', '');
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  const n = parseInt(c, 16);
  if (Number.isNaN(n)) return hex || '#e03e52';
  const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + amt);
  const g = clamp(((n >> 8) & 255) + amt);
  const b = clamp((n & 255) + amt);
  const out = `rgb(${r},${g},${b})`;
  colorCache.set(key, out);
  return out;
}

function strokePolyline(ctx, pts) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}

function drawFourPointStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.32;
    const a = (TAU * i) / 8;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a candy-acrylic Fresnel 3D sphere matching macro_v2_bottle.png & macro_v1_spheres.png:
 * Down-left soft drop shadow + luminous Fresnel-rimmed sphere body + subtle directional
 * 3D shading + signature 2-part curved white studio reflection arc & companion dot on the right!
 */
function drawGlassMarbleBead(ctx, x, y, r, color, iceLayers, isHinted, darkMode, animTime, scale = 1) {
  const rad = r * scale;
  if (scale <= 0.02 || rad <= 0.5) return;
  const coreCol = shadeHex(color, -10);
  const innerEdgeCol = shadeHex(color, 36);
  const fresnelRimCol = shadeHex(color, 76);

  ctx.save();

  // 1. Soft diffused ground drop shadow offset DOWN-LEFT (matching top-right studio light)
  const shX = x - rad * 0.30;
  const shY = y + rad * 0.32;
  const shG = ctx.createRadialGradient(shX, shY, 0, shX, shY, rad * 1.24);
  shG.addColorStop(0, darkMode ? 'rgba(0, 0, 0, 0.58)' : 'rgba(28, 20, 12, 0.36)');
  shG.addColorStop(0.58, darkMode ? 'rgba(0, 0, 0, 0.22)' : 'rgba(28, 20, 12, 0.14)');
  shG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shG;
  ctx.beginPath();
  ctx.arc(shX, shY, rad * 1.24, 0, TAU);
  ctx.fill();

  // 2. Luminous Fresnel-rimmed sphere body (bright luminous rim, NO dark rim)
  const bodyG = ctx.createRadialGradient(
    x - rad * 0.10, y + rad * 0.10, 0,
    x, y, rad
  );
  bodyG.addColorStop(0, coreCol);
  bodyG.addColorStop(0.56, color);
  bodyG.addColorStop(0.84, innerEdgeCol);
  bodyG.addColorStop(1, fresnelRimCol);
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, TAU);
  ctx.fillStyle = bodyG;
  ctx.fill();

  // Subtle clipped 3D directional shading pass (top-right light to bottom-left depth)
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, TAU);
  ctx.clip();
  const dirG = ctx.createLinearGradient(x + rad, y - rad, x - rad, y + rad);
  dirG.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  dirG.addColorStop(0.48, 'rgba(255, 255, 255, 0)');
  dirG.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
  ctx.fillStyle = dirG;
  ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  ctx.restore();

  // 3. Signature 2-part curved white studio reflection on the RIGHT arc
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.1, rad * 0.175);
  ctx.beginPath();
  ctx.arc(x, y, rad * 0.63, -0.92, -0.22);
  ctx.stroke();
  ctx.restore();

  // Companion crisp dot right below the arc
  const dotX = x + Math.cos(0.22) * rad * 0.63;
  const dotY = y + Math.sin(0.22) * rad * 0.63;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(dotX, dotY, Math.max(0.65, rad * 0.095), 0, TAU);
  ctx.fill();

  // Delicate bright edge kiss
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, rad - 0.3), 0, TAU);
  ctx.stroke();

  // Hint golden ring pulse
  if (isHinted) {
    const pulse = 1 + Math.sin(animTime * 9) * 0.16;
    ctx.beginPath();
    ctx.arc(x, y, rad * 1.5 * pulse, 0, TAU);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.0;
    ctx.stroke();
  }

  // Frosted Ice bead (diagonal ice stripes + frost crystal badge like v1_sheet1!)
  if (iceLayers > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, rad * 1.18, 0, TAU);
    ctx.clip();
    const ig = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, rad * 0.1, x, y, rad * 1.18);
    ig.addColorStop(0, 'rgba(235, 249, 255, 0.94)');
    ig.addColorStop(0.55, 'rgba(96, 198, 250, 0.82)');
    ig.addColorStop(1, 'rgba(14, 116, 184, 0.88)');
    ctx.fillStyle = ig;
    ctx.fillRect(x - rad * 1.3, y - rad * 1.3, rad * 2.6, rad * 2.6);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(1.3, rad * 0.24);
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(x - rad * 1.2 + k * rad * 0.6, y + rad * 1.2);
      ctx.lineTo(x + rad * 1.2 + k * rad * 0.6, y - rad * 1.2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(x, y, rad * 1.18, 0, TAU);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = '#0c4a6e';
    ctx.font = `900 ${Math.max(8, Math.round(rad * 1.1))}px "Nunito", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(iceLayers), x, y + 0.5);
  }
  ctx.restore();
}

function drawRibbon(ctx, r, idx, totalRibbons, isHinted, darkMode, animTime, introAge, baseScale) {
  // Smooth staggered draw-in animation on level load (0 -> 0.34s)
  const delay = (idx / Math.max(1, totalRibbons)) * 0.16;
  const lineU = introAge < 0.7 ? Math.max(0, Math.min(1, (introAge - delay) / 0.24)) : 1;
  if (lineU <= 0.01) return;
  const easedLine = 1 - (1 - lineU) * (1 - lineU);

  const lFrac = r.left;
  const rFrac = r.left + (r.right - r.left) * easedLine;
  const pts = (lFrac <= 0.001 && rFrac >= 0.999) ? r.curve.points : sliceCurve(r.curve, lFrac, rFrac);

  // Visually consistent screen-proportional silky cord & Fresnel sphere sizing across ALL levels
  const invScale = 1 / Math.max(0.75, Math.min(1.6, baseScale || 1));
  const densityFactor = Math.max(0.72, Math.min(1.0, 1.06 - totalRibbons * 0.0065));
  const beadR = Math.max(5.0, Math.min(7.2, 7.0 * densityFactor * invScale));
  const wireW = Math.max(2.1, Math.min(3.1, beadR * 0.43));

  const flashing = animTime < r.flashUntil;
  const blockedWiggle = r.state === 'blocked' && r.anim?.stage === 'hold' ? Math.sin(animTime * 90) * 1.4 : 0;

  ctx.save();
  if (blockedWiggle) ctx.translate(blockedWiggle, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Glow halo when hinted or blocked
  if (flashing || isHinted) {
    ctx.strokeStyle = flashing ? 'rgba(239, 68, 68, 0.56)' : 'rgba(245, 158, 11, 0.48)';
    ctx.lineWidth = wireW + 5.8 * invScale;
    strokePolyline(ctx, pts);
  }

  // Single crisp solid colored cord pass with delicate down-left soft shadow (matching macro_v2_bottle.png)
  ctx.save();
  ctx.shadowColor = darkMode ? 'rgba(0, 0, 0, 0.48)' : 'rgba(38, 28, 18, 0.18)';
  ctx.shadowBlur = 2.6;
  ctx.shadowOffsetX = -0.7;
  ctx.shadowOffsetY = 1.8;
  ctx.strokeStyle = r.color;
  ctx.lineWidth = wireW;
  strokePolyline(ctx, pts);
  ctx.restore();

  // Flowing golden sparkle along Hinted thread
  if (isHinted && easedLine >= 0.99) {
    const sPos = (animTime * 0.85) % 1;
    const hp = pointAtS(r.curve, sPos);
    drawFourPointStar(ctx, hp.x, hp.y, 6.5 * invScale, '#fff6c2');
  }

  // Pop-in spring scale for 3D glass marble beads
  const beadU = introAge < 0.85 ? Math.max(0, Math.min(1, (introAge - delay - 0.14) / 0.24)) : 1;
  const beadScale = beadU < 1
    ? (beadU < 0.65 ? (beadU / 0.65) * 1.18 : 1.18 - ((beadU - 0.65) / 0.35) * 0.18)
    : 1;

  if (beadScale > 0.02) {
    const pA = pointAtS(r.curve, r.left);
    const pB = pointAtS(r.curve, r.right);
    drawGlassMarbleBead(ctx, pA.x, pA.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime, beadScale);
    drawGlassMarbleBead(ctx, pB.x, pB.y, beadR, r.color, r.iceLayers, isHinted, darkMode, animTime, beadScale);
  }
  ctx.restore();
}

/** Draw soft organic watercolor ink-blot splash (matching v2_32s.png!). */
function drawWatercolorSplash(ctx, sp) {
  const u = sp.age / sp.life;
  if (u >= 1) return;
  const bloom = 1 - Math.pow(1 - Math.min(1, u * 2.1), 3);
  const fade = u < 0.38 ? 1 : Math.max(0, 1 - (u - 0.38) / 0.62);

  ctx.save();
  for (const lb of sp.lobes) {
    const lx = sp.x + lb.dx * bloom;
    const ly = sp.y + lb.dy * bloom;
    const lr = lb.r * (0.45 + 0.62 * bloom);
    const g = ctx.createRadialGradient(lx, ly, lr * 0.1, lx, ly, lr);
    g.addColorStop(0, sp.color);
    g.addColorStop(0.68, sp.color);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.globalAlpha = lb.alpha * fade;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, TAU);
    ctx.fill();
  }

  const cg = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, 14 * bloom + 4);
  cg.addColorStop(0, `rgba(255, 255, 255, ${0.42 * fade})`);
  cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 14 * bloom + 4, 0, TAU);
  ctx.fill();

  ctx.fillStyle = sp.color;
  for (const d of sp.drops) {
    const px = sp.x + d.dx * bloom;
    const py = sp.y + d.dy * bloom;
    ctx.globalAlpha = d.alpha * fade;
    ctx.beginPath();
    ctx.ellipse(px, py, d.r * 1.25, d.r * 0.85, d.ang, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function renderTangleFrame({
  bg, ov, w, h, ovW, ovH, baseScale, baseOffX, baseOffY, cam,
  snap, mode, finishAge, introAge, darkMode, animTime,
  splashes, trailDots, iceShards, hitBursts, floatingTexts, confetti,
}) {
  bg.clearRect(0, 0, w, h);
  bg.save();
  bg.translate(baseOffX, baseOffY);
  bg.scale(baseScale, baseScale);
  bg.translate(cam.x, cam.y);
  bg.scale(cam.z, cam.z);

  // Staggered delicate grey completed silhouette reveal on Win (matching v2_sheet1 row 5 col 4!)
  if (mode === 'won') {
    bg.save();
    bg.lineCap = 'round';
    bg.lineJoin = 'round';
    bg.strokeStyle = darkMode ? '#94a3b8' : '#b8b0a2';
    const totalR = Math.max(1, snap.ribbons.length);
    snap.ribbons.forEach((r, idx) => {
      const delay = 0.06 + (idx / totalR) * 0.22;
      const a = Math.min(0.62, Math.max(0, (finishAge - delay) / 0.22));
      if (a <= 0.01) return;
      bg.globalAlpha = a;
      bg.lineWidth = 1.75;
      strokePolyline(bg, r.curve.points);
      const p0 = r.curve.points[0], p1 = r.curve.points[r.curve.points.length - 1];
      bg.fillStyle = darkMode ? '#cbd5e1' : '#a8a092';
      bg.beginPath(); bg.arc(p0.x, p0.y, 2.5, 0, TAU); bg.fill();
      bg.beginPath(); bg.arc(p1.x, p1.y, 2.5, 0, TAU); bg.fill();
    });
    bg.restore();
  }

  for (const sp of splashes) drawWatercolorSplash(bg, sp);

  for (const td of trailDots) {
    const u = td.age / td.life;
    if (u >= 1) continue;
    bg.save();
    bg.translate(td.x, td.y);
    bg.rotate(td.ang || 0);
    bg.globalAlpha = (1 - u) * (td.alpha || 0.45);
    bg.fillStyle = td.color;
    bg.beginPath();
    bg.ellipse(0, 0, td.r * (1.85 - u * 0.7), td.r * (0.68 - u * 0.25), 0, 0, TAU);
    bg.fill();
    bg.restore();
  }

  const totalRibbons = snap.ribbons.length;
  for (let i = 0; i < totalRibbons; i++) {
    const r = snap.ribbons[i];
    if (r.state === 'removed') continue;
    drawRibbon(bg, r, i, totalRibbons, r.id === snap.hintedId, darkMode, animTime, introAge, baseScale);
  }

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

  for (const hb of hitBursts) {
    const u = hb.age / hb.life;
    if (u >= 1) continue;
    bg.save();
    bg.globalAlpha = 1 - u;
    bg.strokeStyle = '#ef4444';
    bg.lineWidth = 2.6 * (1 - u * 0.45);
    bg.beginPath(); bg.arc(hb.x, hb.y, 7 + u * 22, 0, TAU); bg.stroke();
    const xr = 6 + u * 5;
    bg.lineCap = 'round';
    bg.beginPath();
    bg.moveTo(hb.x - xr, hb.y - xr); bg.lineTo(hb.x + xr, hb.y + xr);
    bg.moveTo(hb.x + xr, hb.y - xr); bg.lineTo(hb.x - xr, hb.y + xr);
    bg.stroke();
    bg.restore();
  }

  for (const ft of floatingTexts) {
    const u = ft.age / ft.life;
    if (u >= 1) continue;
    const pop = u < 0.2 ? 0.75 + (u / 0.2) * 0.35 : 1.05;
    bg.save();
    bg.translate(ft.x, ft.y - u * 28);
    bg.scale(pop, pop);
    bg.globalAlpha = Math.min(1, (1 - u) * 1.9);
    bg.font = '800 14px "Fredoka", "Nunito", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.fillStyle = '#ffffff'; bg.strokeStyle = ft.color; bg.lineWidth = 3.8;
    bg.strokeText(ft.text, 0, 0);
    bg.fillText(ft.text, 0, 0);
    bg.restore();
  }
  bg.restore();

  ov.clearRect(0, 0, ovW, ovH);
  for (const f of confetti) {
    const u = (animTime - f.at) / f.life;
    if (u < 0 || u >= 1) continue;
    const age = animTime - f.at;
    const drag = (1 - Math.exp(-2.1 * age)) / 2.1;
    const tilt = Math.cos(f.a + age * f.spin * 0.55);
    ov.save();
    ov.translate(f.x + f.dx * drag + age * 18 * Math.sin(f.a + age * 6.5), f.y + f.dy * drag + 390 * age * age);
    ov.globalAlpha = Math.max(0, Math.min(1, (1 - u) * 3.6));
    ov.rotate(f.a + age * f.spin);
    if (f.curly) {
      ov.strokeStyle = f.c;
      ov.lineWidth = 2.2;
      ov.lineCap = 'round';
      ov.beginPath();
      for (let k = 0; k <= 10; k++) {
        const px = -9 + k * 1.8;
        const py = Math.sin(k * 1.45) * 3.6;
        if (k === 0) ov.moveTo(px, py);
        else ov.lineTo(px, py);
      }
      ov.stroke();
    } else {
      ov.scale(0.24 + 0.76 * Math.abs(tilt), 1);
      ov.fillStyle = tilt >= 0 ? f.c : f.fold;
      ov.fillRect(-f.r, -f.r * 0.56, 2 * f.r, 1.12 * f.r);
    }
    ov.restore();
  }
}
