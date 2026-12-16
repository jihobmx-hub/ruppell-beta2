// 선수 추적 다듬기 검사(2차 교차 검토 3순위).  실행: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as TM from '../../video/track-math.js';
const { coreBox, buildSegs, chooseSegs, fillGaps, trackIds, smoothOut } = TM;

// 가운데 (cx, cy), 몸 크기 R 인 사람 하나(관절 33개). lean 으로 자세를 조금 바꾼다.
function body(cx, cy = 500, R = 100, lean = 0){
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: cy, v: 1 })), h = R*0.4, w = R*0.12;
  const set = (i, dx, dy) => { lm[i] = { x: cx + dx + lean*dy*0.2, y: cy + dy, v: 1 }; };
  set(0, 0, -h*1.2); set(11, -w, -h); set(12, w, -h); set(13, -w*1.5, -h*0.5); set(14, w*1.5, -h*0.5); set(15, -w*1.5, 0); set(16, w*1.5, 0);
  set(23, -w, 0); set(24, w, 0); set(25, -w, h*0.5); set(26, w, h*0.5); set(27, -w, h); set(28, w, h);
  return lm;
}
const fr = (cx, o = {}) => cx === null ? null : { lm: body(cx, o.y, o.R, o.lean), gv: { x: 1, y: 0 }, pair: o.pair !== false, riders: o.riders || 1 };
const xs = T => T.map(c => c ? Math.round(coreBox(c.lm).x) : null);
// app.js 의 prepass 와 같은 순서로 돌린다
function run(T, iS = -1){
  const segs = buildSegs(T), root = chooseSegs(segs, iS, T);
  for (const g of segs) if (!g.keep) for (let i = g.a; i <= g.b; i++) T[i] = null;
  for (let i = 0; i < T.length; i++) if (T[i] && !T[i-1] && !T[i+1]) T[i] = null;
  fillGaps(T);
  const tid = trackIds(T), out = smoothOut(T, tid);
  return { T, tid, out, segs, root };
}

test('GPT 재현: 선수 A(100)와 선수 B(800) 사이의 빈 장면에 가짜 자세를 만들지 않는다', () => {
  const r = run([100, 100, null, 800, 800].map(x => fr(x)));
  assert.deepEqual(xs(r.out), [100, 100, null, 800, 800], '결과 ' + JSON.stringify(xs(r.out)));
  assert.notEqual(r.tid[1], r.tid[3], 'A 와 B 는 다른 추적 대상이어야 한다');
});
test('바로 이어진 두 장면이라도 자리가 확 바뀌면(다른 사람) 섞지 않는다', () => {
  const r = run([100, 100, 100, 800, 800, 800].map(x => fr(x)));
  assert.deepEqual(xs(r.out), [100, 100, 100, 800, 800, 800], '결과 ' + JSON.stringify(xs(r.out)));
  assert.notEqual(r.tid[2], r.tid[3]);
});
test('같은 선수가 잠깐(2장면) 가려졌다 나오면 예전처럼 사이를 잇는다', () => {
  const r = run([100, 130, 160, null, null, 250, 280, 310].map(x => fr(x)));
  assert.deepEqual(xs(r.T).slice(3, 5), [190, 220]);
  assert.ok(r.T[3].fill && r.T[4].fill);
  assert.equal(new Set(r.tid).size, 1, '한 사람');
});
test('빠르게 움직이는 같은 선수: 속도를 보면 이어지는 자리라서 잇는다(1장면 놓침, 한 장면에 몸 크기의 0.9배씩 이동)', () => {
  const r = run([100, 190, 280, null, 460, 550, 640].map(x => fr(x)));
  assert.equal(xs(r.T)[3], 370); assert.equal(new Set(r.tid).size, 1);
});
test('자리는 가깝지만 크기가 두 배로 달라진 사람은 잇지 않는다(멀리 있는 다른 사람)', () => {
  const T = [fr(300), fr(300), null, fr(330, { R: 230 }), fr(330, { R: 230 })];
  const r = run(T);
  assert.equal(r.out[2], null, '사이를 이으면 안 된다');
  assert.notEqual(r.tid[1], r.tid[3]);
});
test('3장면 이하로 놓쳤어도 떨어진 거리가 속도·시간으로 설명되지 않으면 잇지 않는다', () => {
  const r = run([100, 100, 100, null, null, null, 520, 520, 520].map(x => fr(x)));   // 멈춰 있던 사람이 3장면 만에 몸 크기의 4배를 옮겨 갈 수 없다
  assert.deepEqual(xs(r.out).slice(3, 6), [null, null, null]);
});
test('4~8장면 놓침: 모양이 비슷해도 자리가 이어지지 않으면 잇지 않는다', () => {
  const r = run([100, 100, 100, null, null, null, null, null, 900, 900, 900].map(x => fr(x)));
  assert.deepEqual(xs(r.out).slice(3, 8), [null, null, null, null, null]);
});
test('라이더를 골랐고 영상에 자전거 탄 사람이 둘 이상 보였으면, 이어지지 않는 다른 구간은 자전거가 있어도 그리지 않는다', () => {
  const A = Array.from({ length: 12 }, (_, i) => fr(100 + i*5, { riders: 2 })), gap = Array(30).fill(null), B = Array.from({ length: 12 }, () => fr(1500, { riders: 2 }));
  const r = run([...A, ...gap, ...B], 3);
  assert.equal(r.out.slice(0, 12).filter(Boolean).length, 12, '고른 선수는 그대로');
  assert.equal(r.out.slice(42).filter(Boolean).length, 0, '다른 선수 구간에 선을 그림');
});
// 4차(2026-12-16) 기대값 변경. 바꾸기 전: "라이더를 골랐고 자전거 탄 사람이 한 명뿐인 영상이면, 오래 놓쳤다 다시 잡힌 구간도 예전처럼 그린다" → 뒤 구간 12장 그림.
// 바꾼 뒤: 뒤 구간 0장. 이유: 직접 고른 경우 "앞뒤에 한 명씩만 보였다"는 같은 선수라는 근거가 아니다(앞 선수가 나가고 다른 선수가 들어와도 같다) → 이어지지 않으면 그리지 않는다.
//   혼자 찍힌 영상은 고르지 않으면(자동) 예전처럼 모두 그린다(아래 검사).
test('[4차 정책] 라이더를 직접 골랐으면, 오래 놓쳤다 다시 잡힌(이어지지 않는) 구간은 한 명뿐인 영상처럼 보여도 그리지 않는다', () => {
  const A = Array.from({ length: 12 }, (_, i) => fr(100 + i*5)), gap = Array(30).fill(null), B = Array.from({ length: 12 }, () => fr(1500));
  const r = run([...A, ...gap, ...B], 3);
  assert.equal(r.out.slice(0, 12).filter(Boolean).length, 12, '고른 선수는 그대로');
  assert.equal(r.out.slice(42).filter(Boolean).length, 0, '이어지지 않는 구간은 숨긴다');
});
test('[4차] 고르지 않았으면(자동) 같은 영상의 두 구간을 모두 그리되, 둘 사이를 섞거나 잇지 않는다', () => {
  const A = Array.from({ length: 12 }, (_, i) => fr(100 + i*5)), gap = Array(30).fill(null), B = Array.from({ length: 12 }, () => fr(1500));
  const r = run([...A, ...gap, ...B], -1);
  assert.equal(r.out.slice(0, 12).filter(Boolean).length, 12); assert.equal(r.out.slice(42).filter(Boolean).length, 12);
  assert.notEqual(r.tid[11], r.tid[42]);
});
test('고른 선수와 이어지는 구간(짧게 놓친 뒤 속도대로 나타남)은 둘 이상 보이는 영상에서도 남긴다', () => {
  const A = Array.from({ length: 12 }, (_, i) => fr(100 + i*20, { riders: 2 })), gap = Array(12).fill(null), B = Array.from({ length: 12 }, (_, i) => fr(100 + (24 + i)*20, { riders: 2, pair: false }));
  const r = run([...A, ...gap, ...B], 3);
  assert.equal(r.out.slice(24).filter(Boolean).length, 12);
});
test('자전거 탄 사람 수 세기: 같은 사람이 여러 조각에서 겹쳐 잡혀도 한 명으로 센다', () => {
  assert.equal(typeof TM.countRiders, 'function');
  const P = (x, y) => ({ name: 'person', score: 0.8, x, y, w: 80, h: 160 }), Bk = (x, y) => ({ name: 'bicycle', score: 0.8, x, y, w: 140, h: 90 });
  assert.equal(TM.countRiders([P(100, 100), P(104, 102), Bk(80, 190), Bk(82, 192)]), 1);
  assert.equal(TM.countRiders([P(100, 100), Bk(80, 190), P(700, 100), Bk(690, 190)]), 2);
  assert.equal(TM.countRiders([P(100, 100), Bk(80, 190), P(700, 100)]), 1, '자전거 없는 사람(구경꾼)은 세지 않는다');
});
test('장면 사이를 이어 그릴 때(preAt·ghostAt): 추적 대상이 다르면 잇지 않는다', () => {
  assert.equal(typeof TM.joined, 'function');
  assert.equal(TM.joined([0, 0, 1, 1, -1], 0), true); assert.equal(TM.joined([0, 0, 1, 1, -1], 1), false); assert.equal(TM.joined([0, 0, 1, 1, -1], 3), false);
});

// ---- 3차 검토(2026-12-16) ----
import { sameBox, keysOnTrack, adj } from '../../video/track-math.js';
const P3 = (x, R = 100, riders = 0) => ({ lm: Array.from({ length: 33 }, (_, i) => ({ x, y: 400 + (i % 2 ? -0.4 : 0.4)*R, v: 1 })), pair: true, riders });
test('3차: 재생 중 분석 — 0초 100, 0.1초 미검출, 0.2초 800(몸 크기 100)은 같은 사람이 아니다(예전: 0.3초 안이라 이어서 450 을 만들었다)', () => {
  assert.equal(sameBox({ x: 100, y: 400, R: 100 }, { x: 800, y: 400, R: 100 }, 6), false);
  assert.equal(sameBox({ x: 100, y: 400, R: 100 }, { x: 160, y: 400, R: 100 }, 6), true, '조금 움직인 같은 사람은 잇는다');
  assert.equal(sameBox({ x: 100, y: 400, R: 100 }, { x: 400, y: 400, R: 100 }, 6, { x: 50, y: 0 }), true, '오던 속도로 설명되면 잇는다');
});
test('3차: 이웃한 장면이라도 크기가 1.6배 넘게 달라지면 이어진 것으로 보지 않는다(구간 나누기와 추적 번호가 같은 기준)', () => {
  assert.equal(adj({ x: 100, y: 0, R: 100 }, { x: 130, y: 0, R: 230 }), false);
  assert.equal(adj({ x: 100, y: 0, R: 100 }, { x: 130, y: 0, R: 150 }), true);
  const t = [P3(100), P3(100), P3(130, 230), P3(130, 230)];
  assert.equal(buildSegs(t).length, 2); assert.deepEqual(trackIds(t), [0, 0, 1, 1]);
});
// 4차(2026-12-16) 기대값 변경. 바꾸기 전 첫 줄: '둘 다 한 명만 확인' → [true, true, false, true, true] (뒤 구간을 남김). 바꾼 뒤: [true, true, false, false, false].
//   이유는 위 [4차 정책] 검사와 같다. 나머지 세 줄(숨김)은 그대로다.
test('3차→4차: 라이더를 골랐을 때 — 떨어진 구간은 한 명만 확인됐어도(riders=1) 숨긴다. 확인 안 됐을 때·둘 이상 보였을 때도 숨긴다', () => {
  const keep = (t) => { const s = buildSegs(t); chooseSegs(s, 0, t); return t.map((p, i) => !!p && s.some(g => g.keep && i >= g.a && i <= g.b)); };
  assert.deepEqual(keep([P3(100, 100, 1), P3(100, 100, 0), null, P3(800, 100, 1), P3(800, 100, 0)]), [true, true, false, false, false], '둘 다 한 명만 확인(그래도 같은 선수라는 근거는 아니다)');
  assert.deepEqual(keep([P3(100, 100, 1), P3(100), null, P3(800), P3(800)]), [true, true, false, false, false], '뒤 구간은 확인 안 됨');
  assert.deepEqual(keep([P3(100), P3(100), null, P3(800, 100, 1), P3(800)]), [true, true, false, false, false], '고른 구간이 확인 안 됨');
  assert.deepEqual(keep([P3(100, 100, 1), P3(100), null, P3(800, 100, 2), P3(800, 100, 1)]), [true, true, false, false, false], '둘 이상 보인 영상');
  const t = [P3(100, 100, 1), P3(100, 100, 1), null, P3(800, 100, 1), P3(800, 100, 1)]; fillGaps(t);
  assert.equal(t[2], null, '떨어진 구간 사이는 메우지 않는다');
});
test('3차: 고친 자세(고스트 교정)는 같은 추적 대상의 장면에만 쓴다', () => {
  const tid = [0, 0, 0, -1, 1, 1, 1];
  assert.deepEqual(keysOnTrack([1, 2], tid, 0), [1, 2]);
  assert.deepEqual(keysOnTrack([1, 2], tid, 5), [], 'A 선수에서 고친 것을 B 선수 장면에 쓰지 않는다');
  assert.deepEqual(keysOnTrack([1, 5], tid, 6), [5]);
  assert.deepEqual(keysOnTrack([1, 5], tid, 3), [], '선이 없는 장면');
  assert.deepEqual(keysOnTrack([1, 5], null, 3), [1, 5], '추적 번호가 없으면(재생 중 분석) 가리지 않는다');
});
