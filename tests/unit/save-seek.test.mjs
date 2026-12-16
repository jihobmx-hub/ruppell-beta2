// 넘기기 저장의 장면 확인 검사(가짜 영상 요소 사용, 브라우저 없이 돈다).  실행: npm run test:unit
// 3차 검토(2026-12-16): "알림은 오는데 시각이 틀린 경우에도 저장이 끝나던 문제"를 재현하고 막는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seekShown, seekSave } from '../../video/save-seek.js';
import { planFor } from '../../video/save-plan.js';

// 가짜 영상 요소. show(t): t 초로 넘겼을 때 올라오는 장면의 시각(mediaTime)을 정한다. null 이면 알림을 주지 않는다.
function fake(show, { cb = true } = {}){
  const v = { __n: cb ? 0 : undefined, __mt: null, cur: null, seeks: [] };
  const io = { now: () => v.clock, sleep: async ms => { v.clock += ms; }, waitSeek: async (vv, t) => {
    v.seeks.push(t); v.clock += 5;
    const mt = show(t, v.seeks.length);
    if(cb && mt !== null && mt !== undefined && (mt !== v.cur || v.always)){ v.cur = mt; v.__mt = mt; v.__n++; }
  } };
  v.clock = 0; v.io = io; return v;
}
const run = async (v, L, plan, sd) => {
  const added = [], drawn = [];
  const st = await seekSave(L, plan, { v, sd, check(){}, seek: (T, ok, wait) => seekShown(v, T, ok, wait, v.io), draw: (f, mt) => drawn.push([f.ts, mt]), add: async (ot, od) => { added.push([ot, od]); } });
  return { st, added, drawn };
};
const times = (fps, n, start = 0) => Array.from({ length: n }, (_, i) => [start + i/fps, 1/fps]);
const frameAt = (fps, start = 0) => t => start + Math.floor((t - start)*fps + 1e-9)/fps;   // 정상 브라우저: 그 시각에 떠 있는 장면의 시각
const span = { a: 0, n: 2, step: 1/30, b: 8/120 };

test('정상: 120fps 8장을 시각표로 넘기면 8장이 모두 확인되고 길이는 계획과 같다', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: times(120, 8), trust: true }, span, 'high', 0.25, false);
  assert.equal(p.real, 8);
  const { st, added, drawn } = await run(fake(frameAt(120)), p.list, p, 1/120);
  assert.equal(st.verify, 'on'); assert.equal(st.k, 8); assert.equal(st.verified, 8); assert.equal(st.fails.length, 0);
  assert.equal(added.length, 8); assert.deepEqual(drawn.map(x => x[1]), p.list.map(f => f.ts));
  assert.ok(Math.abs(added[7][0] + added[7][1] - p.seconds) < 1e-9);
});
test('재현(GPT): 알림은 오는데 시각이 계속 0초 → 시각표 경로는 저장을 그만둔다(예전: 8장을 넣고 내려받음)', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: times(120, 8), trust: true }, span, 'high', 0.25, false);
  const v = fake(() => 0); v.always = true;
  const added = [];
  await assert.rejects(seekSave(p.list, p, { v, sd: 1/120, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async (a, b) => { added.push([a, b]); } }),
    e => e.code === 'verify' && e.detail.fails[0].i === 1 && e.detail.fails[0].got === 0 && e.detail.fails[0].cb === true && e.detail.fails[0].tries === 3);
  assert.equal(added.length, 0, '확인 못 한 장면이 있으면 인코더에 아무것도 넘기지 않은 채 멈춘다');
});
test('재현(GPT): 알림은 오는데 시각이 계속 0초 → 고른 간격 경로도 저장을 그만둔다(예전: 1장만 넣고 내려받음)', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: null }, span, 'high', 0.25, false);
  assert.equal(p.grid, true); assert.equal(p.real, 8);
  const v = fake(() => 0); v.always = true;
  await assert.rejects(seekSave(p.list, p, { v, sd: 1/120, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async () => {} }), e => e.code === 'verify');
});
test('장면 알림 기능이 없는 브라우저: 확인 없이 넘기고(예전 방식) 그 사실을 기록한다', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: null }, span, 'high', 0.25, false);
  const { st, added } = await run(fake(frameAt(120), { cb: false }), p.list, p, 1/120);
  assert.equal(st.verify, 'none'); assert.equal(st.why, '장면 알림 기능 없음'); assert.equal(added.length, 8); assert.equal(st.verified, 0);
});
test('기능은 있지만 멈춘 화면에서는 알림을 주지 않는 브라우저: 확인 불가로 기록하고 넘긴다(틀린 시각을 주는 경우와 가린다)', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: null }, span, 'high', 0.25, false);
  const { st, added } = await run(fake(() => null), p.list, p, 1/120);
  assert.equal(st.verify, 'none'); assert.equal(st.why, '장면 알림이 오지 않음'); assert.equal(added.length, 8); assert.equal(st.dups, 0);
});
test('한 장면 늦게 올라오는 브라우저(앞 장면이 그대로 보임): 다시 넘겨서 맞으면 넣고, 다시 넘긴 횟수를 기록한다', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: times(120, 8), trust: true }, span, 'high', 0.25, false);
  const seen = new Map(), f = frameAt(120);
  const v = fake(t => { const k = Math.round(t*1e4); const n = (seen.get(k) || 0) + 1; seen.set(k, n); return f(t); });
  // 3번째 장면만 첫 요청에서 앞 장면이 그대로 남는다
  const io0 = v.io.waitSeek; let hit = 0;
  v.io.waitSeek = async (vv, t) => { if(Math.abs(t - (2/120 + 1/240)) < 1e-6 && !hit++){ v.seeks.push(t); v.clock += 5; return; } return io0(vv, t); };
  const { st, added } = await run(v, p.list, p, 1/120);
  assert.equal(added.length, 8); assert.equal(st.verified, 8); assert.equal(st.retries, 1); assert.equal(st.fails.length, 0);
});
test('고른 간격에서 끝부분에 같은 장면이 되풀이 올라와도(원본이 더 느림) 전체 길이가 줄지 않는다', async () => {
  // 원본 fps 를 모르는 영상(실제로는 15fps)을 1/30초 간격으로 넘긴다 → 두 번에 한 번은 같은 장면
  const sp = { a: 0, n: 8, step: 1/30, b: 8/30 };
  const p = planFor({ w: 720, h: 1280, fps: null, times: null }, sp, 'high', 0.5, false);
  assert.equal(p.grid, true); assert.equal(p.real, 8); assert.equal(p.fpsKnown, false);
  const { st, added } = await run(fake(frameAt(15)), p.list, p, 0);
  assert.equal(st.verify, 'weak'); assert.equal(st.dups, 4); assert.equal(added.length, 4);
  const end = added[added.length - 1][0] + added[added.length - 1][1];
  assert.ok(Math.abs(end - p.seconds) < 1e-9, '끝 시각 ' + end + ' / 계획 ' + p.seconds);
  for(let i = 1; i < added.length; i++) assert.ok(Math.abs(added[i-1][0] + added[i-1][1] - added[i][0]) < 1e-9, '장면 사이에 빈 시간이 없다');
});
test('파일 첫 시각이 0.125초인 영상(화면에서는 0초부터): 넘기는 시각과 확인하는 시각이 모두 화면 시각이다', async () => {
  const info = { w: 720, h: 1280, fps: 120, times: times(120, 8, 0.125), trust: false, offsetSec: -0.125 };
  const p = planFor(info, span, 'high', 0.25, false);
  assert.equal(p.real, 8); assert.ok(Math.abs(p.list[0].t - 0.125) < 1e-9); assert.ok(Math.abs(p.list[0].ts) < 1e-9);
  const v = fake(frameAt(120)), { st, drawn } = await run(v, p.list, p, 1/120);
  assert.equal(st.verified, 8);
  assert.ok(v.seeks.every(t => t < 8/120 + 0.001), '파일 시각(0.125초~)으로 넘기지 않는다: ' + v.seeks.slice(0, 4));
  assert.ok(drawn.every(([ts, mt]) => Math.abs(ts - mt) < 1e-6));
});
