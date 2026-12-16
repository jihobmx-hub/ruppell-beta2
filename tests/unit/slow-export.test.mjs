import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFor } from '../../video/save-plan.js';

const span = { a: 0, n: 60, step: 1/30 };
function plan(fps, first, sp, quality) {
  const times = Array.from({ length: fps * 2 }, (_, i) => [first + i/fps, 1/fps]);
  const info = { w: 2160, h: 3840, fps, times, trust: first === 0 };
  return planFor(info, span, quality, sp, false);
}

for (const first of [0, 0.005]) {
  for (const [sp, real, rate] of [[1,120,60], [0.5,240,60], [0.25,240,30]]) {
    test('120fps, start=' + first + ', speed=' + sp, () => {
      const p = plan(120, first, sp, 'max');
      assert.equal(p.real, real);
      assert.equal(p.shots, real);
      assert.ok(Math.abs(p.seconds - 2/sp) < 0.001);
      assert.ok(Math.abs(p.fps - rate) < 0.01);
      assert.ok(p.list.every((f, i) => f.rep === 1 && (!i || f.t > p.list[i-1].t)));
    });
  }
}
test('60fps, normal, 0.5x, no trusted timeline', () => {
  const p = plan(60, 0.005, 0.5, 'normal');
  assert.deepEqual([p.real, p.shots], [120, 120]);
});
for (const fps of [65, 90]) {
  test('2 second CFR to 60fps, input fps=' + fps, () => {
    const p = plan(fps, 0, 1, 'high');
    assert.ok(p.fps <= 60.001 && p.real <= 120);
    assert.ok(p.real >= 119 && p.list.every(f => f.rep === 1));
    assert.ok(Math.abs(p.seconds - 2) <= 1/fps);
  });
}
