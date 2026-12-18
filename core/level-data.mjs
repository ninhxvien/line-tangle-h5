/**
 * Level dataset loader for Line Tangle (100 curated + APK spline levels + Daily Challenge).
 */
let cachedDataset = null;

export async function loadTangleDataset() {
  if (cachedDataset) return cachedDataset;
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const res = await fetch('./core/levels-100.json?v=8');
    if (!res.ok) throw new Error(`Failed to load Line Tangle levels (${res.status})`);
    cachedDataset = await res.json();
    return cachedDataset;
  }
  const { readFileSync } = await import('node:fs');
  const fileUrl = new URL('./levels-100.json', import.meta.url);
  cachedDataset = JSON.parse(readFileSync(fileUrl, 'utf8'));
  return cachedDataset;
}

export function getTangleLevel(dataset, levelNumber) {
  const arr = dataset?.levels || [];
  if (!arr.length) return { level: 1, name: 'First Stitch', tip: 'Tap top ribbon.', rows: [] };
  const idx = Math.max(0, Math.min(arr.length - 1, Math.trunc(levelNumber) - 1));
  return arr[idx];
}

export function getDailyTangleLevel(dataset, dateKey) {
  const arr = dataset?.levels || [];
  // Pick from challenging mid-to-dense boards (Lv 25..100) deterministically per calendar date
  const pool = arr.slice(24);
  const src = pool.length ? pool : arr;
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const spec = src[Math.abs(hash) % Math.max(1, src.length)];
  return {
    level: spec.level,
    label: `Daily · ${dateKey}`,
    modeType: 'daily',
    spec,
  };
}
