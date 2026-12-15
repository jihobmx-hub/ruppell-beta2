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

test('느린 저장: 같은 원본 장면을 오래 보여 줄 뿐 새 장면을 만들지 않고, 24fps 아래로 내려가지 않는다', () => {
  const src = { w: 1080, h: 1920, fps: 30, times: times(30, 2) };
  const half = planSave(src, span(2), 'high', 0.5), quarter = planSave(src, span(2), 'high', 0.25);
  assert.equal(half.real, 60); assert.ok(reps(half).every(r => r === 2)); assert.ok(Math.abs(half.seconds - 4) < 0.01); assert.ok(Math.abs(half.fps - 30) < 0.01);
  assert.equal(quarter.real, 60); assert.ok(reps(quarter).every(r => r === 4)); assert.ok(Math.abs(quarter.seconds - 8) < 0.01);
  const s60 = planSave({ w: 1080, h: 1920, fps: 60, times: times(60, 2) }, span(2), 'high', 0.5);
  assert.equal(s60.real, 120); assert.ok(reps(s60).every(r => r === 1)); assert.ok(Math.abs(s60.fps - 30) < 0.01);   // 60fps 원본은 0.5배에서도 장면이 다 살아 있다
  for (const p of [half, quarter, s60]) assert.ok(p.fps >= 23.9);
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
