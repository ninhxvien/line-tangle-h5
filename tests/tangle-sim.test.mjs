import test from 'node:test';
import assert from 'node:assert/strict';
import { createTangleSim } from '../core/tangle-sim.mjs';
import { loadTangleDataset, getTangleLevel } from '../core/level-data.mjs';

test('blocked ribbon bounces back and deducts 1 heart, unblocked ribbon clears and triggers win', async () => {
  const dataset = await loadTangleDataset();
  const lv1 = getTangleLevel(dataset, 1);
  const sim = createTangleSim({ levelNumber: 1, levelSpec: lv1 });

  // Find a blocked ribbon (if any) and verify heart deduction
  const snap0 = sim.getSnapshot();
  const blockedRibbon = snap0.ribbons.find(r => r.crossings.length > 0);
  if (blockedRibbon) {
    const res = sim.tapRibbon(blockedRibbon.id);
    assert.equal(res.blocked, true);
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    assert.equal(sim.getSnapshot().hearts, 2);
    assert.equal(sim.getSnapshot().mistakes, 1);
  }

  // Solve remaining ribbons via hint solver
  for (let guard = 0; guard < 20 && sim.getSnapshot().phase === 'live'; guard++) {
    const nextId = sim.findHintTarget();
    assert.ok(nextId >= 0, 'expected an unblocked hint ribbon');
    const r = sim.tapRibbon(nextId);
    assert.equal(r.cleared, true);
    for (let f = 0; f < 40; f++) sim.step(1 / 60);
  }
  assert.equal(sim.getSnapshot().phase, 'win');
});

test('all 100/100 campaign levels are 100% solvable via Hint solver without deadlocks', async () => {
  const dataset = await loadTangleDataset();
  assert.equal(dataset.levels.length, 100);

  for (let n = 1; n <= 100; n++) {
    const spec = getTangleLevel(dataset, n);
    const sim = createTangleSim({ levelNumber: n, levelSpec: spec });
    const total = sim.getSnapshot().totalRibbons;
    let cleared = 0;
    for (let guard = 0; guard < total + 5 && sim.getSnapshot().phase === 'live'; guard++) {
      const target = sim.findHintTarget();
      assert.ok(target >= 0, `Level ${n} (${spec.name}) deadlocked at ${cleared}/${total}`);
      const r = sim.tapRibbon(target);
      assert.equal(r.cleared, true, `Level ${n} hint ribbon ${target} should clear`);
      cleared++;
      for (let f = 0; f < 35; f++) sim.step(1 / 60);
    }
    assert.equal(sim.getSnapshot().phase, 'win', `Level ${n} should finish in win state`);
  }
});

test('ice mechanic locks ribbon until other ribbons clear and thaw it', async () => {
  const dataset = await loadTangleDataset();
  const lv20 = getTangleLevel(dataset, 20);
  const sim = createTangleSim({ levelNumber: 20, levelSpec: lv20 });
  const frozen = sim.getSnapshot().ribbons.find(r => r.iceLayers > 0);
  assert.ok(frozen, 'Level 20 should have at least 1 iced ribbon');
  const startLayers = frozen.iceLayers;

  const lockTap = sim.tapRibbon(frozen.id);
  assert.equal(lockTap.ok, false);
  assert.equal(lockTap.reason, 'ice_locked');

  const freeId = sim.findHintTarget();
  assert.ok(freeId >= 0);
  sim.tapRibbon(freeId);
  assert.equal(frozen.iceLayers, startLayers - 1);
});

test('3 mistakes trigger lose and free Revive restores 2 hearts', async () => {
  const dataset = await loadTangleDataset();
  const lv1 = getTangleLevel(dataset, 1);
  const sim = createTangleSim({ levelNumber: 1, levelSpec: lv1 });
  const blocked = sim.getSnapshot().ribbons.find(r => r.crossings.length > 0);
  assert.ok(blocked);

  for (let m = 0; m < 3; m++) {
    sim.tapRibbon(blocked.id);
    for (let f = 0; f < 60; f++) sim.step(1 / 60);
  }
  assert.equal(sim.getSnapshot().phase, 'lose');
  assert.equal(sim.getSnapshot().hearts, 0);

  assert.equal(sim.revive({ free: true }), true);
  assert.equal(sim.getSnapshot().phase, 'live');
  assert.equal(sim.getSnapshot().hearts, 2);
});
