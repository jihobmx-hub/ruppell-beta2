// 5차(2026-12-17) 보완에서 더한 검사. ChatGPT 가 보낸 review5.test.mjs(11개)는 그대로 두고, 거기에 없는 것만 여기에 둔다.
// 합성 입력만 쓴다(실제 파일·모델·브라우저 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSegs, chooseSegs, pickFrom } from '../../video/track-math.js';
import * as SP from '../../video/save-plan.js';
import { seekSave, seekShown } from '../../video/save-seek.js';

// ── 1. 직접 고른 자리에서 라이더 고르기(pickFrom = app.js 의 pickRider 가 쓰는 계산) ──
const person = { name: 'person', score: 0.9, x: 775, y: 350, w: 50, h: 100 }, bike = { name: 'bicycle', score: 0.9, x: 740, y: 409, w: 120, h: 76 };
test('[5차 1] 누른 자리(100,400)에 아무도 없으면, 멀리(x=800) 있는 라이더를 고르지 않는다', () => {
  const r = pickFrom([person, bike], { x: 100, y: 400 });
  assert.equal(r.person, null); assert.equal(r.bike, null); assert.equal(r.lost, true);
});
test('[5차 1] 같은 상자에서 (800,400)을 누르면 그 사람과 그 자전거를 고른다(정상 사례)', () => {
  const r = pickFrom([person, bike], { x: 800, y: 400 });
  assert.equal(r.person, person); assert.equal(r.bike, bike); assert.equal(r.lost, undefined);
});
test('[5차 1] 사람 대신 자전거를 눌러도(800,450) 그 자전거와 탄 사람을 고른다. 자전거만 있으면 자전거만', () => {
  const low = { ...person, y: 280, h: 100 };                          // 사람 상자의 가운데(800,330)는 누른 자리에서 멀다(거리 120/100 = 1.2 > 0.8). 자전거(가운데 800,447)는 누른 자리에 있다
  const r = pickFrom([low, bike], { x: 800, y: 450 });
  assert.equal(r.bike, bike); assert.equal(r.person, low);
  const r2 = pickFrom([bike], { x: 800, y: 450 }); assert.equal(r2.bike, bike); assert.equal(r2.person, null);
});
test('[5차 1] 두 사람이 있을 때 누른 쪽 사람을 고른다. 점수가 더 높은 다른 쌍이 있어도 바꾸지 않는다', () => {
  const pA = { name: 'person', score: 0.5, x: 75, y: 350, w: 50, h: 100 }, bA = { name: 'bicycle', score: 0.5, x: 40, y: 409, w: 120, h: 76 };
  assert.equal(pickFrom([person, bike, pA, bA], { x: 100, y: 400 }).person, pA);
  assert.equal(pickFrom([person, bike, pA, bA], null).person, person, '고르지 않았으면(자동) 점수가 높은 쌍');
});
test('[5차 1] 고르지 않았으면(자동) 예전 순서 그대로: 쌍 → 자전거만 → 사람만(점수 0.4 초과)', () => {
  assert.deepEqual(pickFrom([person, bike], null).person, person);
  assert.deepEqual(pickFrom([bike], null), { person: null, bike });
  assert.deepEqual(pickFrom([{ ...person, score: 0.3 }], null), { person: null, bike: null });
  assert.equal(pickFrom([person], null).person, person);
});

// ── 1. 고른 장면에서 자세를 못 잡았을 때의 구간 고르기 ──
const pose = x => x === null ? null : ({ lm: Array.from({ length: 33 }, (_, i) => ({ x, y: 400 + (i % 2 ? 40 : -40), v: 1 })), pair: true, riders: 1 });
const kept = (xs, iS, pick) => { const T = xs.map(pose), g = buildSegs(T); const root = chooseSegs(g, iS, T, pick); return { keep: g.filter(s => s.keep).map(s => [s.a, s.b]), root: root ? [root.a, root.b] : null }; };
const two = [100, 100, 100, null, 800, 800, 800];
test('[5차 1] 고른 장면이 비었어도 "누른 자리"에 있던 구간이 하나뿐이면 그 구간만 남긴다(독립 근거: 누른 자리)', () => {
  assert.deepEqual(kept(two, 3, { x: 100, y: 400 }), { keep: [[0, 2]], root: [0, 2] });
  assert.deepEqual(kept(two, 3, { x: 800, y: 400 }), { keep: [[4, 6]], root: [4, 6] });
});
test('[5차 1] 고른 장면에 자세가 잡혀 있어도 그것이 누른 자리의 사람이 아니면(누른 곳 100, 잡힌 사람 800) 남기지 않는다. 누른 자리의 사람이면 남긴다', () => {
  const one = [800, 800, 800, 800, 800];
  assert.deepEqual(kept(one, 2, { x: 100, y: 400 }), { keep: [], root: null });
  assert.deepEqual(kept(one, 2, { x: 800, y: 400 }), { keep: [[0, 4]], root: [0, 4] });
  assert.deepEqual(kept(one, 2, { x: 800, y: 540 }).keep, [[0, 4]], '몸통 가운데에서 1.4R 아래(자전거 쪽)를 눌러도 같은 사람');
  assert.deepEqual(kept(one, 2, { x: 960, y: 400 }).keep, [], '1.6R 옆은 다른 자리');
});
test('[5차 1] 누른 자리에 아무 구간도 없으면(450) 남기지 않는다. 누른 자리를 모르면(근거 없음) 남기지 않는다', () => {
  assert.deepEqual(kept(two, 3, { x: 450, y: 400 }), { keep: [], root: null });
  assert.deepEqual(kept(two, 3, null), { keep: [], root: null });
});
test('[5차 1] 누른 자리에 있던 구간이라도 10칸 넘게 떨어져 있으면 쓰지 않는다', () => {
  const far = [...Array(15).fill(null), 800, 800, 800];
  assert.deepEqual(kept(far, 0, { x: 800, y: 400 }).keep, []);
  assert.deepEqual(kept([...Array(8).fill(null), 800, 800, 800], 0, { x: 800, y: 400 }).keep, [[8, 10]]);
});
test('[5차 1] 이미 고른 사람을 따라가다 잠깐 놓친 경우(고른 장면은 잡힘)는 예전처럼 잇는다. 처음부터 못 찾은 경우와 다르다', () => {
  // 0~4 는 고른 사람, 5~6 은 놓침, 7~10 은 같은 자리 근처로 돌아옴 → 같은 사람으로 이어진다
  assert.deepEqual(kept([100, 110, 120, 130, 140, null, null, 170, 180, 190, 200], 1, { x: 110, y: 400 }).keep, [[0, 4], [7, 10]]);
  // 같은 모양이지만 돌아온 자리가 멀다(800) → 잇지 않는다
  assert.deepEqual(kept([100, 110, 120, 130, 140, null, null, 800, 800, 800, 800], 1, { x: 110, y: 400 }).keep, [[0, 4]]);
});
test('[5차 1] 고르지 않았으면(자동) 한 명 영상의 떨어진 구간을 모두 남긴다(예전 그대로)', () => {
  assert.deepEqual(kept(two, -1).keep, [[0, 2], [4, 6]]);
});

// ── 2. 원본 fps·시각표를 모를 때 시작 부분의 멈춤 ──
function simulate(read){
  const p = SP.planFor({ w: 720, h: 1280, fps: null, times: null }, { a: 0, b: 2, n: 60, step: 1/30 }, 'high', 0.5, false);
  let ms = 0; const v = { __n: 0, __mt: null };
  const io = { now: () => ms, sleep: async dt => { ms += dt; }, waitSeek: async (el, t) => { ms += 2; el.__mt = read(t); el.__n++; } };
  const stamps = [], written = [];
  return seekSave(p.list, p, { v, sd: 0, check(){}, seek: (t, ok, wait) => seekShown(v, t, ok, wait, io), draw: (f, mt) => stamps.push(mt), add: async (t, d) => written.push([t, d]) })
    .then(st => ({ stamps, written, st }), e => ({ stamps, written, err: e }));
}
const clock = fps => t => Math.floor(t*fps + 1e-8)/fps;
test('[5차 2] 첫 0.2초가 0초로 멈춘 경우: verify(stall)로 그만둔다. 그때까지 인코더에 들어간 수와 "성공"은 다른 것이다', async () => {
  const r = await simulate(t => t < 0.2 ? 0 : clock(30)(t));
  assert.equal(r.err && r.err.code, 'verify'); assert.equal(r.err.reason, 'stall');
  assert.ok(r.written.length <= 2, '멈춤을 알아챈 때까지 넣은 장면은 많아야 두 장(실제 ' + r.written.length + '). 이 시도는 app.js 가 버리므로 파일은 내려가지 않는다');
  assert.equal(r.err.detail.fails[0].held > 0.15, true);
});
test('[5차 2] 첫 장면만 긴 정상 영상(첫 장면 0.1초, 그 뒤 30fps)은 멈춤으로 보지 않는다', async () => {
  const r = await simulate(t => t < 0.1 ? 0 : clock(30)(t));
  assert.equal(r.err, undefined); assert.equal(r.stamps.length, 58);
  assert.ok(Math.abs(r.written.at(-1).reduce((a, b) => a + b) - 4) < 1e-7, '길이 4초를 지킨다');
});
test('[5차 2] 처음에는 10fps 이다가 30fps 로 바뀌는 영상: 처음 구간을 뒤늦게 멈춤으로 몰지 않는다', async () => {
  const r = await simulate(t => t < 1 ? clock(10)(t) : clock(30)(t));
  assert.equal(r.err, undefined); assert.equal(r.stamps.length, 10 + 30);
});
test('[5차 2] 영상 전체가 한 장면뿐인 것처럼 보이면(시각이 끝까지 0): 0.25초 넘게 벗어난 시점에 그만둔다(예전부터 있던 규칙이 잡는다)', async () => {
  const r = await simulate(() => 0);
  assert.equal(r.err && r.err.code, 'verify'); assert.equal(r.written.length, 0, '한 장도 넣지 않았다');
});

// ── 3. 시험용 강제 설정과 재시도 ──
const mk = (w, h) => ({ w, h, fps: 30, track: {}, canDecode: true, hdr: false, times: Array.from({ length: 60 }, (_, i) => ({ t: i/30, d: 1/30 })), off: 0, trust: true, offsetSec: 0 });
test('[5차 3] ?save=direct: 일반 접속에서는 폰의 큰 원본 제한을 건너뛰지 못한다. 시험 환경에서만 강제된다(1080p·4K 따로)', () => {
  const phone = { handheld: true, roomy: false, forced: 'direct' };
  assert.equal(SP.canDirect(mk(1080, 1920), phone), false, '일반 접속 · 폰 · 1080p: 평소 규칙(넘기기)');
  assert.equal(SP.canDirect(mk(2160, 3840), phone), false, '일반 접속 · 폰 · 4K');
  assert.equal(SP.canDirect(mk(2160, 3840), { handheld: false, roomy: false, forced: 'direct' }), false, '일반 접속 · 메모리 작은 PC · 4K');
  assert.equal(SP.canDirect(mk(1080, 1920), { handheld: false, roomy: true, forced: 'direct' }), true, '일반 접속 · PC · 1080p: 평소에도 바로 풀기');
  assert.equal(SP.canDirect(mk(1080, 1920), { ...phone, test: true }), true, '시험 환경 · 폰 · 1080p');
  assert.equal(SP.canDirect(mk(2160, 3840), { ...phone, test: true }), true, '시험 환경 · 폰 · 4K');
});
test('[5차 3] ?save=direct: 일반 접속에서는 사전 확인(checkDirect)을 건너뛰지 않는다. 시험 환경에서만 건너뛴다', async () => {
  const span = { a: 0, n: 60, step: 1/30, b: 2 }; let calls = 0; const io = { checkDirect: async () => { calls++; return 'd_offset'; } };
  const a = await SP.settle(mk(1080, 1920), span, 'high', 0.5, { handheld: false, roomy: true, forced: 'direct' }, io);
  assert.equal(calls, 1); assert.equal(a.direct, false, '확인이 틀렸다고 하면 일반 접속에서는 넘기기로 바뀐다');
  const b = await SP.settle(mk(1080, 1920), span, 'high', 0.5, { handheld: false, roomy: true, forced: 'direct', test: true }, io);
  assert.equal(calls, 1, '시험 환경에서는 확인을 부르지 않는다'); assert.equal(b.direct, true);
});
test('[5차 3] 저장 재시도: 이미 버린 방식은 다시 쓰지 않고, 모두 3번까지만 해 본다', () => {
  const g = SP.routeGuard(3);
  // ChatGPT 가 재현한 순서: 시각표 실패 → 고른 간격 실패 → 바로 풀기 1장 부족 → (예전에는) 고른 간격을 다시 함
  assert.deepEqual(['table', 'grid', 'direct', 'grid'].map(r => g.enter(r)), [true, true, true, false]);
  assert.deepEqual(g.seen, ['table', 'grid', 'direct']);
  const h = SP.routeGuard(3); assert.deepEqual(['direct', 'table', 'table'].map(r => h.enter(r)), [true, true, false], '같은 방식은 3번이 안 됐어도 되풀이하지 않는다');
  assert.equal(SP.routeOf(true, { grid: false }), 'direct'); assert.equal(SP.routeOf(false, { grid: true }), 'grid'); assert.equal(SP.routeOf(false, { grid: false }), 'table');
});
