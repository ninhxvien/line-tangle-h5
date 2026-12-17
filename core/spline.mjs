/**
 * Pure JS SVG path (M/L/Q/C) parser + uniform arc-length sampler + crossing & hit-test math.
 * Zero DOM dependencies: replaces slow SVGPathElement.getPointAtLength() for 60/120 FPS Canvas rendering.
 */

const TOKEN_RE = /[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;

function evalQuad(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function evalCubic(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

export function parseSvgPathToPolyline(d, maxSegLen = 3.4) {
  const tokens = String(d || '').match(TOKEN_RE) || [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const raw = [];

  const pushPt = (x, y) => {
    const prev = raw[raw.length - 1];
    if (!prev || Math.hypot(x - prev.x, y - prev.y) > 0.25) raw.push({ x, y });
  };
  const nextNum = () => Number(tokens[i++]);
  const isCmd = tok => /^[a-zA-Z]$/.test(tok || '');

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    if (!cmd) break;

    if (cmd === 'M' || cmd === 'm') {
      const x = nextNum() + (cmd === 'm' ? cx : 0);
      const y = nextNum() + (cmd === 'm' ? cy : 0);
      cx = sx = x; cy = sy = y;
      pushPt(cx, cy);
      cmd = cmd === 'm' ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const x = nextNum() + (cmd === 'l' ? cx : 0);
      const y = nextNum() + (cmd === 'l' ? cy : 0);
      const dist = Math.hypot(x - cx, y - cy);
      const steps = Math.max(1, Math.ceil(dist / maxSegLen));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        pushPt(cx + (x - cx) * t, cy + (y - cy) * t);
      }
      cx = x; cy = y;
    } else if (cmd === 'H' || cmd === 'h') {
      const x = nextNum() + (cmd === 'h' ? cx : 0);
      const steps = Math.max(1, Math.ceil(Math.abs(x - cx) / maxSegLen));
      for (let k = 1; k <= steps; k++) pushPt(cx + (x - cx) * (k / steps), cy);
      cx = x;
    } else if (cmd === 'V' || cmd === 'v') {
      const y = nextNum() + (cmd === 'v' ? cy : 0);
      const steps = Math.max(1, Math.ceil(Math.abs(y - cy) / maxSegLen));
      for (let k = 1; k <= steps; k++) pushPt(cx, cy + (y - cy) * (k / steps));
      cy = y;
    } else if (cmd === 'Q' || cmd === 'q') {
      const p0 = { x: cx, y: cy };
      const p1 = { x: nextNum() + (cmd === 'q' ? cx : 0), y: nextNum() + (cmd === 'q' ? cy : 0) };
      const p2 = { x: nextNum() + (cmd === 'q' ? cx : 0), y: nextNum() + (cmd === 'q' ? cy : 0) };
      const est = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const steps = Math.max(4, Math.ceil(est / maxSegLen));
      for (let k = 1; k <= steps; k++) {
        const pt = evalQuad(p0, p1, p2, k / steps);
        pushPt(pt.x, pt.y);
      }
      cx = p2.x; cy = p2.y;
    } else if (cmd === 'C' || cmd === 'c') {
      const p0 = { x: cx, y: cy };
      const p1 = { x: nextNum() + (cmd === 'c' ? cx : 0), y: nextNum() + (cmd === 'c' ? cy : 0) };
      const p2 = { x: nextNum() + (cmd === 'c' ? cx : 0), y: nextNum() + (cmd === 'c' ? cy : 0) };
      const p3 = { x: nextNum() + (cmd === 'c' ? cx : 0), y: nextNum() + (cmd === 'c' ? cy : 0) };
      const est = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y);
      const steps = Math.max(6, Math.ceil(est / maxSegLen));
      for (let k = 1; k <= steps; k++) {
        const pt = evalCubic(p0, p1, p2, p3, k / steps);
        pushPt(pt.x, pt.y);
      }
      cx = p3.x; cy = p3.y;
    } else if (cmd === 'Z' || cmd === 'z') {
      pushPt(sx, sy);
      cx = sx; cy = sy;
      cmd = '';
    } else {
      break;
    }
  }

  if (raw.length < 2) {
    return {
      points: [{ x: cx, y: cy, dist: 0, s: 0 }, { x: cx + 1, y: cy, dist: 1, s: 1 }],
      totalLen: 1,
      bbox: { minX: cx, minY: cy, maxX: cx + 1, maxY: cy },
    };
  }

  let totalLen = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const pts = raw.map((p, idx) => {
    if (idx > 0) totalLen += Math.hypot(p.x - raw[idx - 1].x, p.y - raw[idx - 1].y);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    return { x: p.x, y: p.y, dist: totalLen, s: 0 };
  });
  const inv = totalLen > 1e-6 ? 1 / totalLen : 1;
  for (const p of pts) p.s = p.dist * inv;

  return { points: pts, totalLen: Math.max(1, totalLen), bbox: { minX, minY, maxX, maxY } };
}

export function pointAtS(curve, s) {
  const u = Math.max(0, Math.min(1, s));
  const pts = curve.points;
  const n = pts.length;
  if (u <= 0) return { x: pts[0].x, y: pts[0].y };
  if (u >= 1) return { x: pts[n - 1].x, y: pts[n - 1].y };
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s <= u) lo = mid; else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1e-8, b.s - a.s);
  const t = (u - a.s) / span;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function sliceCurve(curve, s0, s1) {
  const a = Math.max(0, Math.min(1, s0));
  const b = Math.max(a, Math.min(1, s1));
  if (b - a < 1e-4) return [pointAtS(curve, a)];
  const out = [pointAtS(curve, a)];
  const pts = curve.points;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].s > a && pts[i].s < b) out.push({ x: pts[i].x, y: pts[i].y });
  }
  out.push(pointAtS(curve, b));
  return out;
}

function segCrossT(a, b, c, d) {
  const rx = b.x - a.x, ry = b.y - a.y;
  const sx = d.x - c.x, sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-7) return null;
  const qx = c.x - a.x, qy = c.y - a.y;
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * ry - qy * rx) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

function bboxOverlap(a, b, pad = 2) {
  return !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxY + pad < b.minY || b.maxY + pad < a.minY);
}

/** Return sorted parameter positions s in [0, 1] along curveA where curveB crosses it. */
export function findCrossings(curveA, curveB) {
  if (!bboxOverlap(curveA.bbox, curveB.bbox)) return [];
  const pa = curveA.points;
  const pb = curveB.points;
  const hits = [];
  for (let i = 1; i < pa.length; i++) {
    const a0 = pa[i - 1], a1 = pa[i];
    const minAx = Math.min(a0.x, a1.x), maxAx = Math.max(a0.x, a1.x);
    const minAy = Math.min(a0.y, a1.y), maxAy = Math.max(a0.y, a1.y);
    for (let j = 1; j < pb.length; j++) {
      const b0 = pb[j - 1], b1 = pb[j];
      if (maxAx < Math.min(b0.x, b1.x) || Math.max(b0.x, b1.x) < minAx ||
          maxAy < Math.min(b0.y, b1.y) || Math.max(b0.y, b1.y) < minAy) continue;
      const t = segCrossT(a0, a1, b0, b1);
      if (t !== null) {
        const s = a0.s + (a1.s - a0.s) * t;
        if (!hits.some(v => Math.abs(v - s) < 0.018)) hits.push(s);
      }
    }
  }
  return hits.sort((x, y) => x - y);
}

export function distPointToCurve(px, py, curve) {
  const b = curve.bbox;
  const dxBox = px < b.minX ? b.minX - px : px > b.maxX ? px - b.maxX : 0;
  const dyBox = py < b.minY ? b.minY - py : py > b.maxY ? py - b.maxY : 0;
  const lowerBound = Math.hypot(dxBox, dyBox);
  if (lowerBound > 40) return lowerBound;

  const pts = curve.points;
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i];
    const abx = c.x - a.x, aby = c.y - a.y;
    const len2 = abx * abx + aby * aby;
    let d;
    if (len2 <= 1e-8) d = Math.hypot(px - a.x, py - a.y);
    else {
      const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / len2));
      d = Math.hypot(px - (a.x + abx * t), py - (a.y + aby * t));
    }
    if (d < best) best = d;
  }
  return best;
}
