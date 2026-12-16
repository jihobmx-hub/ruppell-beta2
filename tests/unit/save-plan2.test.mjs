// 2차 교차 검토(2026-12-15)에서 나온 저장 계산 문제의 재현 검사.  실행: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as SP from '../../video/save-plan.js';
const { planSave, planFor, saveBitrate, SAVE_Q, SAVE_MAX_MB } = SP;

const times = (fps, sec, start = 0) => Array.from({ length: Math.round(fps*sec) }, (_, i) => [start + i/fps, 1/fps]);
const span = (sec, a = 0) => ({ a, n: Math.round(sec*30), step: 1/30 });
const near = (x, y, tol, msg) => assert.ok(Math.abs(x - y) <= tol, (msg || '') + ' 기대 ' + y + ' 실제 ' + x);
// 한 장면을 여러 번 넣은 횟수의 합(= 파일에 들어가는 장면 수)과 실제 원본 장면 수가 같아야 "되풀이 없음"
const noRepeat = p => assert.equal(p.shots, p.real, '같은 장면을 되풀이해 넣음: 실제 ' + p.real + '장, 파일 ' + p.shots + '장');

// GPT 재현 조건: 120fps 원본 2초, 첫 장면 시각 +0.005초, 시각표를 믿지 못함(trust=false), 최고 화질, 넘기기(seek) 경로
const src120 = { w: 1080, h: 1920, fps: 120, times: times(120, 2, 0.005), trust: false };
for (const [sp, sec, fps, real] of [[1, 2, 60, 120], [0.5, 4, 60, 240], [0.25, 8, 30, 240]]){
  test('120fps 원본, 시각표를 못 쓰는 넘기기 저장, ' + sp + '배 → ' + sec + '초 · ' + fps + 'fps · 실제 장면 ' + real + '장', () => {
    const p = planFor(src120, span(2), 'max', sp, false);
    near(p.seconds, sec, 0.02, '길이'); near(p.fps, fps, 0.3, '저장 fps'); assert.equal(p.real, real, '실제 원본 장면 수'); noRepeat(p);
  });
}
test('120fps 원본, 시각표를 쓰는 저장도 같은 결과(1배 120장 · 0.5배 240장 · 0.25배 240장)', () => {
  const s = { w: 1080, h: 1920, fps: 120, times: times(120, 2), trust: true };
  for (const [sp, fps, real] of [[1, 60, 120], [0.5, 60, 240], [0.25, 30, 240]]){
    const p = planFor(s, span(2), 'max', sp, true);
    near(p.fps, fps, 0.3, sp + '배 저장 fps'); assert.equal(p.real, real); noRepeat(p);
  }
});
for (const timed of [true, false]){
  test('65fps 원본(' + (timed ? '시각표 있음' : '시각표 못 씀') + '): 60fps 한도를 넘지 않는다', () => {
    const s = { w: 1080, h: 1920, fps: 65, times: times(65, 2), trust: timed };
    const p = planFor(s, span(2), 'high', 1, timed);
    assert.ok(p.fps <= 60.3, '저장 fps ' + p.fps.toFixed(2)); assert.ok(p.fps >= 59, '저장 fps ' + p.fps.toFixed(2)); noRepeat(p);
  });
  test('90fps 원본(' + (timed ? '시각표 있음' : '시각표 못 씀') + '): 45fps 로 떨어지지 않고 60fps 로 저장한다', () => {
    const s = { w: 1080, h: 1920, fps: 90, times: times(90, 2), trust: timed };
    const p = planFor(s, span(2), 'high', 1, timed);
    near(p.fps, 60, 0.6, '저장 fps'); noRepeat(p);
    const half = planFor(s, span(2), 'high', 0.5, timed);   // 0.5배: 90장/초 × 0.5 = 45fps, 원본 장면을 모두 쓴다
    near(half.fps, 45, 0.6, '0.5배 저장 fps'); assert.ok(Math.abs(half.real - 180) <= 1, '0.5배 실제 장면 ' + half.real); noRepeat(half);
  });
}
test('장면 시각이 1ms 단위로 반올림된 60fps 원본(16·17·17ms): 한도 60fps 에서 장면을 버리지 않는다', () => {
  const t = []; let x = 0; for (let i = 0; i < 120; i++){ const d = [0.016, 0.017, 0.017][i % 3]; t.push([x, d]); x += d; }
  const p = planSave({ w: 1080, h: 1920, fps: 60, times: t }, span(2), 'high', 1);
  assert.equal(p.real, 120); noRepeat(p);
});
test('걸러 낸 뒤에도 저장 시각은 늘 앞으로만 가고, 원본 장면의 실제 시각을 따른다(섞거나 새로 만들지 않는다)', () => {
  const s = { w: 1080, h: 1920, fps: 90, times: times(90, 2) }, p = planSave(s, span(2), 'high', 1);
  const all = new Set(s.times.map(x => x[0].toFixed(5)));
  for (let i = 0; i < p.list.length; i++){
    assert.ok(all.has(p.list[i].t.toFixed(5)), '원본에 없는 시각 ' + p.list[i].t);
    if (i) assert.ok(p.list[i].ot > p.list[i-1].ot);
    near(p.list[i].ot, p.list[i].t - p.list[0].t, 1e-6, '저장 시각');
  }
});

// ---- 저장 확정(settle): 경로·크기·비트레이트·용량을 다 정한 뒤에 인코더를 만든다 ----
const info4k = () => ({ w: 2160, h: 3840, fps: 60, times: times(60, 30), trust: true, track: {}, canDecode: true, hdr: false });
test('settle 이 있다(경로와 크기를 확정하는 계산)', () => { assert.equal(typeof SP.settle, 'function'); assert.equal(typeof SP.fitPlan, 'function'); });
test('인코더가 4K 를 못 만들어 낮추면 용량도 낮춘 크기로 다시 계산한다(낮추면 저장할 수 있는데 막지 않는다)', async () => {
  const pc = { handheld: false, roomy: true, forced: null };
  const first = planFor(info4k(), span(30), 'max', 0.5, true);
  assert.ok(first.mb > SAVE_MAX_MB, '원본 크기로는 한도를 넘는 조건이어야 한다: ' + Math.round(first.mb) + 'MB');
  const S = await SP.settle(info4k(), span(30), 'max', 0.5, pc, { can: async p => Math.max(p.W, p.H) <= 1920 });
  assert.deepEqual([S.plan.W, S.plan.H], [1080, 1920]);
  assert.equal(S.plan.bitrate, saveBitrate(SAVE_Q.max, 1080, 1920, S.plan.fps), '비트레이트를 낮춘 크기로 다시 계산');
  near(S.plan.mb, S.plan.bitrate*S.plan.seconds/8/1048576, 0.01, '예상 용량');
  assert.equal(S.tooBig, false, '낮춘 뒤 ' + Math.round(S.plan.mb) + 'MB 인데 막음');
  assert.ok(S.fit, '낮췄다는 사실을 알려 준다');
});
test('바로 풀기 확인이 실패해 넘기기로 바뀌면, 바뀐 계획의 fps·비트레이트가 최종값이다(인코더와 기록이 같다)', async () => {
  const pc = { handheld: false, roomy: true, forced: null };
  const info = { w: 1080, h: 1920, fps: 120, times: times(120, 2, 0.005), trust: false, track: {}, canDecode: true, hdr: false };
  const asked = [];
  const S = await SP.settle(info, span(2), 'high', 0.25, pc, { can: async p => { asked.push(p.bitrate); return true; }, checkDirect: async () => '장면 시각이 화면과 어긋남' });
  assert.equal(S.direct, false);
  assert.equal(S.plan.bitrate, saveBitrate(SAVE_Q.high, S.plan.W, S.plan.H, S.plan.fps), '최종 fps 로 계산한 비트레이트');
  assert.equal(asked[asked.length - 1], S.plan.bitrate, '인코더에 물어본 마지막 비트레이트 = 기록되는 비트레이트');
  const again = await SP.settle(info, span(2), 'high', 0.25, pc, { can: async () => true });   // 저장 전 안내(확인 없이)도 이제 같은 값
  assert.equal(again.direct, false); assert.equal(again.plan.real, S.plan.real); near(again.plan.fps, S.plan.fps, 0.001);
});
test('화면 시각과 파일 시각의 차이를 재서 알면(offsetSec) 넘기기에서도 시각표를 쓴다', () => {
  const vfr = []; let x = 0.005; for (let i = 0; i < 90; i++){ const d = [1, 1.5, 0.5, 1][i % 4]/30; vfr.push([x, d]); x += d; }
  const base = { w: 1080, h: 1920, fps: 30, times: vfr, trust: false };
  assert.equal(planFor(base, span(3), 'high', 1, false).grid, true, '모르면 고른 간격');
  const p = planFor({ ...base, offsetSec: -0.005 }, span(3), 'high', 1, false);
  assert.equal(p.grid, false); assert.equal(p.seekOff, -0.005); assert.ok(p.real >= 88);
});

// ---- 2026-12-16 3차 교차 검토: 실제 Edge 에서 잰 조건 ----
// 첫 장면이 0.005초에서 시작하는 120fps 2초 영상. Edge 는 파일 시각을 그대로 화면 시각으로 쓴다(잰 차이 0). 영상 길이는 2.000초로 읽힌다.
// 마지막 장면(1.9967~2.005초)의 가운데가 2.0008초라서, '가운데가 구간 안' 규칙만으로는 그 한 장이 빠졌다(239장).
test('3차: 구간이 영상 끝까지면 마지막 장면을 빼지 않는다(시각 차이 0, 첫 장면 0.005초 → 240장)', () => {
  const src = { w: 720, h: 1280, fps: 120, times: times(120, 2, 0.005), off: 0 };
  const cut = planSave(src, { a: 0, b: 2, n: 60, step: 1/30 }, 'high', 0.5);
  assert.equal(cut.real, 239, '끝까지라는 표시가 없으면 가운데 규칙 그대로(구간 중간을 자른 경우)');
  const all = planSave(src, { a: 0, b: 2, n: 60, step: 1/30, fromStart: true, toEnd: true }, 'high', 0.5);
  assert.equal(all.real, 240); near(all.seconds, 4, 0.001); near(all.fps, 60, 0.01);
  assert.equal(all.list[all.list.length - 1].t, src.times[239][0]);
});
test('3차: 구간이 영상 처음부터면 첫 장면을 빼지 않는다(화면 시각이 파일보다 0.005초 빠른 경우)', () => {
  const src = { w: 720, h: 1280, fps: 120, times: times(120, 2, 0), off: -0.005 };     // 첫 장면의 화면 시각 -0.005 ~ 0.0033초, 가운데 -0.0008초
  assert.equal(planSave(src, { a: 0, b: 2, n: 60, step: 1/30 }, 'high', 0.5).real, 239);
  assert.equal(planSave(src, { a: 0, b: 2, n: 60, step: 1/30, fromStart: true, toEnd: true }, 'high', 0.5).real, 240);
});


// 3차 검토: 위의 경로 전환 검사는 전환 전후의 비트레이트가 우연히 같은 조건이라, 값을 안 바꿔도 통과할 수 있었다.
// 전환 전후가 실제로 다른 조건: 시각표는 있는데(60fps) 원본 fps 와 화면 시각 차이를 모르는 영상. 바로 풀기는 시각표로 30fps, 넘기기는 1/30초 간격이라 15fps 가 된다.
test('3차: 경로가 바뀌면 비트레이트도 실제로 달라지고, 인코더와 기록에는 바뀐 값이 들어간다', async () => {
  const pc = { handheld: false, roomy: true, forced: null };
  const info = { w: 1080, h: 1920, fps: 0, times: times(60, 2, 0.005), trust: false, track: {}, canDecode: true, hdr: false };
  const asked = [], before = SP.planFor({ ...info }, span(2), 'high', 0.5, true);      // 전환 전(바로 풀기)의 계획
  const S = await SP.settle(info, span(2), 'high', 0.5, pc, { can: async p => { asked.push(p.bitrate); return true; }, checkDirect: async () => '장면 시각이 화면과 어긋남' });
  assert.equal(S.direct, false);
  assert.ok(Math.abs(before.fps - S.plan.fps) > 1, '전환 전 fps ' + before.fps + ' 와 후 ' + S.plan.fps + ' 가 달라야 이 검사가 뜻이 있다');
  assert.notEqual(before.bitrate, S.plan.bitrate, '전환 전(' + before.bitrate + ')과 후(' + S.plan.bitrate + ')의 비트레이트가 달라야 한다');
  assert.ok(asked.length > 0 && asked.every(b => b === S.plan.bitrate), '인코더에는 바뀐 뒤의 값만 물어본다(전환 전 값으로 인코더를 만들지 않는다): ' + asked.join(','));
  assert.equal(S.plan.bitrate, saveBitrate(SAVE_Q.high, S.plan.W, S.plan.H, S.plan.fps));
});
