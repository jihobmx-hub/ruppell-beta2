// 저장 계획 계산 검사(브라우저 없이 1초 안에 끝난다).  실행: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSave, saveBitrate, SAVE_Q, even } from '../../video/save-plan.js';

const times = (fps, sec, start = 0) => Array.from({ length: Math.round(fps*sec) }, (_, i) => [start + i/fps, 1/fps]);
const span = (sec, a = 0) => ({ a, n: Math.round(sec*30), step: 1/30 });
const reps = p => p.list.map(f => f.rep);

test('원본보다 크게 저장하지 않는다(작은 영상을 늘려서 고화질인 척하지 않는다)', () => {
  for (const q of ['normal', 'high', 'max']){
    const p = planSave({ w: 512, h: 910, fps: 30, times: times(30, 3) }, span(3), q, 1);
    assert.deepEqual([p.W, p.H], [512, 910]);
    assert.equal(p.smaller, false);
  }
});

test('화질 단계별 저장 크기: 가로세로 비율을 지키고 짝수로 맞춘다', () => {
  const src = { w: 2160, h: 3840, fps: 30, times: times(30, 2) };
  assert.deepEqual([planSave(src, span(2), 'normal', 1).W, planSave(src, span(2), 'normal', 1).H], [720, 1280]);
  assert.deepEqual([planSave(src, span(2), 'high', 1).W, planSave(src, span(2), 'high', 1).H], [1080, 1920]);
  assert.deepEqual([planSave(src, span(2), 'max', 1).W, planSave(src, span(2), 'max', 1).H], [2160, 3840]);
  const land = planSave({ w: 1920, h: 1080, fps: 30, times: times(30, 2) }, span(2), 'normal', 1);
  assert.deepEqual([land.W, land.H], [1280, 720]);
  const odd = planSave({ w: 1079, h: 1919, fps: 30, times: times(30, 1) }, span(1), 'high', 1);
  assert.equal(odd.W % 2, 0); assert.equal(odd.H % 2, 0);
  assert.equal(even(3), 2); assert.equal(even(0.4), 2);
});

test('30fps 원본은 30fps 로: 모든 장면을 한 번씩, 60fps 로 부풀리지 않는다', () => {
  const p = planSave({ w: 1080, h: 1920, fps: 30, times: times(30, 3) }, span(3), 'high', 1);
  assert.equal(p.real, 90); assert.equal(p.shots, 90);
  assert.ok(Math.abs(p.fps - 30) < 0.01); assert.ok(Math.abs(p.seconds - 3) < 0.01);
});

test('60fps 원본: 고화질은 60fps 를 지키고, 일반 화질은 30fps 로 걸러 낸다', () => {
  const src = { w: 1080, h: 1920, fps: 60, times: times(60, 2) };
  const hi = planSave(src, span(2), 'high', 1), lo = planSave(src, span(2), 'normal', 1);
  assert.equal(hi.real, 120); assert.ok(Math.abs(hi.fps - 60) < 0.01); assert.equal(hi.smaller, false);
  assert.equal(lo.real, 60);  assert.ok(Math.abs(lo.fps - 30) < 0.01); assert.equal(lo.smaller, true);
  assert.ok(Math.abs(lo.seconds - hi.seconds) < 0.001, '걸러 내도 길이는 같다');
});

test('24fps 원본은 24fps 로: 30fps 칸에 맞추느라 장면을 겹치지 않는다', () => {
  const p = planSave({ w: 720, h: 1280, fps: 24, times: times(24, 3) }, span(3), 'high', 1);
  assert.equal(p.real, 72); assert.equal(p.shots, 72); assert.ok(Math.abs(p.fps - 24) < 0.01);
});

// 2026-12-16 기대값 바꿈(3차 검토). 예전에는 "24fps 아래로 내려가지 않게 같은 장면을 2~4번 넣는다"가 정답이었다.
// 최신 제품 규칙은 "같은 장면을 되풀이해 넣어 fps 를 올리지 않는다"이다 → 원본 장면은 한 번씩만 넣고, 보이는 시간만 늘린다(30fps 0.5배 = 15fps, 0.25배 = 7.5fps).
test('느린 저장: 원본 장면을 한 번씩만 넣고 보이는 시간만 늘린다(같은 장면을 되풀이해 넣지 않는다)', () => {
  const src = { w: 1080, h: 1920, fps: 30, times: times(30, 2) };
  const half = planSave(src, span(2), 'high', 0.5), quarter = planSave(src, span(2), 'high', 0.25);
  assert.equal(half.real, 60); assert.equal(half.shots, 60); assert.ok(reps(half).every(r => r === 1)); assert.ok(Math.abs(half.seconds - 4) < 0.01); assert.ok(Math.abs(half.fps - 15) < 0.01);
  assert.equal(quarter.real, 60); assert.equal(quarter.shots, 60); assert.ok(reps(quarter).every(r => r === 1)); assert.ok(Math.abs(quarter.seconds - 8) < 0.01); assert.ok(Math.abs(quarter.fps - 7.5) < 0.01);
  const s60 = planSave({ w: 1080, h: 1920, fps: 60, times: times(60, 2) }, span(2), 'high', 0.5);
  assert.equal(s60.real, 120); assert.equal(s60.shots, 120); assert.ok(Math.abs(s60.fps - 30) < 0.01);
  for (const p of [half, quarter, s60]){   // 한 장면이 보이는 시간 = 원본 길이 ÷ 속도, 장면 시각은 원본 순서 그대로
    assert.ok(p.list.every(f => Math.abs(f.od - f.d/p.sp) < 1e-9));
    assert.ok(p.list.every((f, i) => !i || f.t > p.list[i-1].t));
  }
});

test('장면 간격이 들쭉날쭉한 영상(VFR): 원본 시각을 그대로 따른다', () => {
  const t = []; let at = 0; for (let i = 0; i < 60; i++){ const d = i % 3 === 0 ? 0.05 : 0.025; t.push([at, d]); at += d; }
  const p = planSave({ w: 1080, h: 1920, fps: null, times: t }, { a: 0, n: Math.round(at*30), step: 1/30 }, 'high', 1);
  for (const f of p.list) assert.ok(Math.abs(f.ot - f.t) < 1e-9, '시각이 밀리지 않는다');
  assert.ok(Math.abs(p.seconds - p.list.at(-1).t - p.list.at(-1).d) < 1e-9);
  for (let i = 1; i < p.list.length; i++) assert.ok(p.list[i].ot > p.list[i-1].ot);
});

test('구간을 잘라 분석했으면 그 구간의 장면만 저장한다', () => {
  const p = planSave({ w: 1080, h: 1920, fps: 30, times: times(30, 10) }, span(2, 4), 'high', 1);
  assert.equal(p.real, 60);
  assert.ok(p.list[0].t >= 4 - 1/30 && p.list.at(-1).t < 6);
  assert.equal(p.list[0].ot, 0);
});

test('원본 시각표를 못 읽었으면 분석 칸(1/30초)으로 저장한다', () => {
  const p = planSave({ w: 1080, h: 1920, fps: null, times: null }, span(2), 'high', 1);
  assert.equal(p.real, 60); assert.ok(Math.abs(p.fps - 30) < 0.01);
});

test('화질 숫자(비트레이트): 클수록·빠를수록 늘고, 한도 안에 있다', () => {
  const q = SAVE_Q.high;
  assert.equal(saveBitrate(q, 1080, 1920, 30), 10e6);
  assert.ok(saveBitrate(q, 720, 1280, 30) < saveBitrate(q, 1080, 1920, 30));
  assert.ok(saveBitrate(q, 1080, 1920, 60) > saveBitrate(q, 1080, 1920, 30));
  assert.ok(saveBitrate(SAVE_Q.normal, 1080, 1920, 30) < saveBitrate(SAVE_Q.high, 1080, 1920, 30));
  assert.ok(saveBitrate(SAVE_Q.max, 2160, 3840, 60) <= 60e6);
  assert.ok(saveBitrate(SAVE_Q.normal, 64, 64, 30) >= 1e6);
});

// ---- 2026-12-15 교차 검토에서 나온 문제 ----
test('23.976fps 원본(영화·방송용): 장면을 두 번씩 넣지 않는다', () => {
  const fps = 24000/1001, p = planSave({ w: 1080, h: 1920, fps, times: times(fps, 3) }, span(3), 'high', 1);
  assert.ok(reps(p).every(r => r === 1), '반복 횟수: ' + [...new Set(reps(p))].join(','));
  assert.equal(p.shots, p.real); assert.ok(Math.abs(p.fps - fps) < 0.01, '저장 fps ' + p.fps.toFixed(3));
  const p2997 = planSave({ w: 1080, h: 1920, fps: 30000/1001, times: times(30000/1001, 3) }, span(3), 'high', 1);
  assert.ok(reps(p2997).every(r => r === 1));
  const slow = planSave({ w: 1080, h: 1920, fps, times: times(fps, 3) }, span(3), 'high', 0.5);   // 2026-12-16 기대값 바꿈: 예전에는 '0.5배는 두 번씩'. 지금은 한 번씩만 넣고 fps 가 절반이 된다
  assert.ok(reps(slow).every(r => r === 1), '0.5배도 한 번씩'); assert.equal(slow.shots, slow.real); assert.ok(Math.abs(slow.fps - fps/2) < 0.01);
});
test('120fps 원본인데 시각표를 못 쓰는 경우(폰의 넘기기 저장): 30fps 로 떨어지지 않고 화질 단계의 한도(60fps)로 저장한다', () => {
  const src = { w: 2160, h: 3840, fps: 119.95, times: null };
  for (const q of ['high', 'max']){ const p = planSave(src, span(2), q, 1); assert.ok(Math.abs(p.fps - 60) < 0.5, q + ': 저장 fps ' + p.fps.toFixed(2)); assert.ok(Math.abs(p.seconds - 2) < 0.05); }
  assert.ok(Math.abs(planSave(src, span(2), 'normal', 1).fps - 30) < 0.5, '일반 화질은 30fps');
  const p60 = planSave({ w: 1080, h: 1920, fps: 59.94, times: null }, span(2), 'high', 1);
  assert.ok(Math.abs(p60.fps - 59.94) < 0.5, '60fps 원본: ' + p60.fps.toFixed(2));
  const p24 = planSave({ w: 1080, h: 1920, fps: 23.976, times: null }, span(2), 'high', 1);
  assert.ok(Math.abs(p24.fps - 23.976) < 0.3 && reps(p24).every(r => r === 1), '24fps 원본: ' + p24.fps.toFixed(2));
});
test('저장 전 안내와 실제 저장은 같은 계산을 쓴다: 시각표를 믿을 수 없는 폰 영상도 안내 = 실제', async () => {
  const { planFor, canDirect } = await import('../../video/save-plan.js');
  assert.equal(typeof planFor, 'function', 'planFor 가 있어야 한다'); assert.equal(typeof canDirect, 'function');
  const info = { w: 2160, h: 3840, fps: 119.95, times: times(119.95, 2, 0.033), trust: false, canDecode: true, hdr: false, track: {} };
  const phone = { handheld: true, roomy: false, forced: null }, pc = { handheld: false, roomy: true, forced: null };
  assert.equal(canDirect(info, phone), false); assert.equal(canDirect({ ...info, trust: true }, pc), true);
  const shown = planFor(info, span(2), 'max', 1, canDirect(info, phone));          // 저장 칸에 보여 주는 계획
  const used = planFor(info, span(2), 'max', 1, false);                            // 실제 넘기기 저장이 쓰는 계획
  assert.deepEqual([shown.W, shown.H, shown.fps, shown.real], [used.W, used.H, used.fps, used.real]);
  assert.ok(Math.abs(shown.fps - 60) < 0.5, '안내 fps ' + shown.fps.toFixed(2));
  const pcPlan = planFor({ ...info, trust: true }, span(2), 'max', 1, true);
  assert.ok(Math.abs(pcPlan.fps - 60) < 0.5 && pcPlan.list.every((f, i) => i === 0 || f.t > pcPlan.list[i-1].t));
});
