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
// ── 4차(2026-12-16) 기대값 변경 기록 ──────────────────────────────────────────
// 바꾸기 전(3차까지)의 두 검사:
//   '장면 알림 기능이 없는 브라우저: 확인 없이 넘기고(예전 방식) 그 사실을 기록한다'  → verify 'none', why '장면 알림 기능 없음', 넣은 장면 8, 확인 0  (= 저장 성공)
//   '기능은 있지만 멈춘 화면에서는 알림을 주지 않는 브라우저: 확인 불가로 기록하고 넘긴다' → verify 'none', why '장면 알림이 오지 않음', 넣은 장면 8  (= 저장 성공)
// 바꾼 뒤: 둘 다 한 장도 넣지 않고 VerifyError(code 'verify').
// 이유: 4차 지시의 정책 변경 — "기본 저장에서 검증 없이 성공하는 경로를 제거". 확인하지 못한 장면이 파일에 들어가면 앞 장면이 그대로 찍혀도 알 길이 없다.
//       이것은 예전부터 지켜지던 규칙이 아니라 이번에 새로 엄격하게 바꾼 것이다. 다른 방식(바로 풀기)으로 다시 해 볼지는 app.js 가 정한다.
test('[4차 정책] 장면 알림 기능이 없는 브라우저: 한 장도 넣지 않고 그만둔다(no_api)', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: null }, span, 'high', 0.25, false);
  const v = fake(frameAt(120), { cb: false }), added = [];
  await assert.rejects(seekSave(p.list, p, { v, sd: 1/120, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async (ot, od) => { added.push([ot, od]); } }),
    e => e.code === 'verify' && e.reason === 'no_api' && e.detail.verify === 'none' && e.detail.k === 0 && e.detail.verified === 0);
  assert.equal(added.length, 0); assert.equal(v.seeks.length, 0, '확인할 수 없는 방식으로는 넘기지도 않는다');
});
test('[4차 정책] 기능은 있지만 알림이 한 번도 오지 않는 브라우저: 세 번 넘겨 보고 그만둔다(no_callback). 틀린 시각을 주는 경우(mismatch)와 가린다', async () => {
  const p = planFor({ w: 720, h: 1280, fps: 120, times: null }, span, 'high', 0.25, false);
  const v = fake(() => null), added = [];
  await assert.rejects(seekSave(p.list, p, { v, sd: 1/120, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async (ot, od) => { added.push([ot, od]); } }),
    e => e.code === 'verify' && e.reason === 'no_callback' && e.detail.k === 0);
  assert.equal(added.length, 0); assert.equal(v.seeks.length, 3, '서로 다른 장면으로 세 번만 넘겨 본다(끝없이 되풀이하지 않는다)');
  const v2 = fake(() => 0); v2.always = true;
  await assert.rejects(seekSave(p.list, p, { v: v2, sd: 1/120, check(){}, seek: (T, ok, w) => seekShown(v2, T, ok, w, v2.io), draw(){}, add: async () => {} }), e => e.code === 'verify' && e.reason === 'mismatch');
});
// 원본 fps 를 모를 때(느슨한 확인) 장면 시각이 멈추는 경우
const weakPlan = sec => planFor({ w: 720, h: 1280, fps: null, times: null }, { a: 0, n: Math.ceil(30*sec), step: 1/30, b: sec }, 'high', 0.5, false);
const weakRun = async (report, sec = 2) => { const p = weakPlan(sec), v = fake(report), added = []; const st = await seekSave(p.list, p, { v, sd: 0, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async (ot, od) => { added.push([ot, od]); } }); return { p, st, added }; };
test('[4차] fps 모름: 30fps 로 오던 장면 시각이 0.2초 동안 멈추면 다시 넘겨 확인하고, 그래도 같으면 그만둔다(stall)', async () => {
  const f = frameAt(30);
  const p = weakPlan(2), v = fake(t => t >= 0.5 && t < 0.7 ? 0.5 : f(t)), added = [];
  let err = null;
  try{ await seekSave(p.list, p, { v, sd: 0, check(){}, seek: (T, ok, w) => seekShown(v, T, ok, w, v.io), draw(){}, add: async (ot, od) => { added.push([ot, od]); } }); }catch(e){ err = e; }
  assert.ok(err && err.code === 'verify' && err.reason === 'stall', '멈춤으로 그만둬야 한다');
  assert.equal(err.detail.fails[0].tries, 3, '세 번 다시 넘겨 확인한 뒤에 그만둔다');
  assert.ok(err.detail.fails[0].i >= 17 && err.detail.fails[0].i <= 19, '멈춘 지 서너 칸 안에 알아챈다: ' + err.detail.fails[0].i);
});
test('[4차] fps 모름: 장면이 한두 개 빠진 30fps 영상(같은 장면이 2~3칸)은 멈춤으로 보지 않는다. 겹친 장면만 빼고 길이를 지킨다', async () => {
  const f = frameAt(30);
  const { p, st, added } = await weakRun(t => t >= 0.5 && t < 0.5 + 2/30 - 1e-9 ? 0.5 : (t >= 1.0 && t < 1.1 - 1e-9 ? 1.0 : f(t)));
  assert.equal(st.verify, 'weak'); assert.equal(st.dups, 3); assert.equal(added.length, p.list.length - 3);
  assert.ok(Math.abs(added.at(-1)[0] + added.at(-1)[1] - p.seconds) < 1e-9);
});
test('[4차] fps 모름: 처음부터 10fps 인 영상(같은 장면이 늘 3칸)은 정상이다', async () => {
  const { p, st, added } = await weakRun(frameAt(10), 1);
  assert.equal(st.dups, 20); assert.equal(added.length, 10); assert.ok(Math.abs(added.at(-1)[0] + added.at(-1)[1] - p.seconds) < 1e-9);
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
