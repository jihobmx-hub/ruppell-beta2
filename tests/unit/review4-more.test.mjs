// 4차 교차 검토(2026-12-16)에서 더한 단위 검사. ChatGPT 가 보낸 review4.test.mjs(13개)는 그대로 두고, 그 문서(CLAUDE_REVIEW4.md)가 "따로 실패 검사를 먼저 쓰라"고 한 것과 경계 조건을 여기에 둔다.
// 실행: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as SP from '../../video/save-plan.js';
import { SAVE_ERR, WHY, SaveError, errOf, errText, whyText, directCode } from '../../video/save-err.js';
import { VerifyError } from '../../video/save-seek.js';
import { trackIds, buildSegs, keysOnTrack, joined, sameBox, sameRider, fillGaps, chooseSegs, cellAt, cellTime } from '../../video/track-math.js';

// ── 1순위: 오류 원문이 어디에도 실리지 않는다 ──────────────────────────────────────────────
const MSG = ['테스트파일_DUMMY.mov 임시문구', 'C:\\내 폴더\\연습 영상\\테스트파일_DUMMY.mov 을 열 수 없음', '표식 90210777 임시문구 /home/tester/내 영상/테스트파일_DUMMY.mov'];
const MARKS = ['DUMMY', '임시문구', '테스트파일', '내 폴더', '90210777', '.mov', 'tester'];
const clean = t => { for (const m of MARKS) assert.ok(!String(t).includes(m), '"' + m + '" 이 들어 있다: ' + t); };
test('[4차 1순위] 모르는 오류는 "어느 단계였는지"의 코드만 남는다. 원래 문장은 코드·설명 어디에도 없다', () => {
  for (const m of MSG) for (const stage of ['load', 'read', 'plan', 'enc_start', 'frames', 'finalize', 'download', '없는단계']){
    for (const e of [new Error(m), new TypeError(m), m, { message: m, code: m, nums: { k: m } }, Object.assign(new Error(m), { code: 'stop', nums: { mb: m } }), null, undefined]){
      const E = errOf(e, stage), text = errText(E.code, E.nums);
      assert.ok(Object.hasOwn(SAVE_ERR, E.code), '표에 있는 코드여야 한다: ' + E.code);
      assert.equal(E.code, stage === '없는단계' ? 'e_unknown' : 'e_' + stage);
      clean(E.code); clean(text); clean(JSON.stringify(E));
    }
  }
});
test('[4차 1순위] 우리가 던진 오류만 그 코드로 받는다. 숫자가 아닌 값은 설명에 들어가지 않는다', () => {
  assert.deepEqual(errOf(new SaveError('too_big', { mb: 512 }), 'plan'), { code: 'too_big', nums: { mb: 512 } });
  assert.equal(errText('too_big', { mb: 512 }), '파일이 너무 큽니다(약 512MB). 구간을 줄이거나 화질을 낮춰 주세요.');
  assert.equal(errText('count', { k: 58, n: 60 }), '넣은 장면 수가 계획과 다릅니다(58/60).');
  const bad = errOf(new SaveError('direct_short', { k: MSG[0], n: 60 }), 'frames');
  assert.deepEqual(bad, { code: 'direct_short', nums: { n: 60 } }); clean(errText(bad.code, bad.nums));
  assert.equal(new SaveError(MSG[0]).code, 'e_unknown', '표에 없는 코드로는 만들 수 없다'); clean(new SaveError(MSG[0]).message);
  assert.equal(errOf(new VerifyError('원하는 장면이 올라오지 않았습니다(2번째 장면).', {}, 'mismatch'), 'frames').code, 'verify');
  for (const c of ['stop', 'noenc', 'nolib']) assert.equal(errOf(new Error(c), 'frames').code, c);
  assert.equal(errOf({ message: 'stop' }, 'frames').code, 'e_frames', '오류 객체가 아닌 것의 글자는 믿지 않는다');
  assert.equal(whyText('d_offset'), WHY.d_offset); assert.equal(whyText(MSG[0]), '기타'); assert.equal(whyText(''), '');
});
test('[4차 1순위] 바로 풀기 확인이 오류 문장을 돌려줘도(예전 방식) 영상 정보·전환 이유에는 코드 d_error 만 남는다. 어긋남 여부는 낱말이 아니라 코드로 가린다', async () => {
  const mk = () => ({ w: 720, h: 1280, fps: 30, times: Array.from({ length: 62 }, (_, i) => [i/30, 1/30]), trust: true, track: {}, canDecode: true, hdr: false });
  const span = { a: 0, n: 60, step: 1/30, b: 2 }, pc = { handheld: false, roomy: true, forced: null };
  assert.equal(directCode(MSG[0]), 'd_error'); assert.equal(directCode(''), ''); assert.equal(directCode('d_color'), 'd_color');
  let info = mk(), S = await SP.settle(info, span, 'high', 0.5, pc, { checkDirect: async () => MSG[1] });
  assert.equal(info.directBad, 'd_error'); assert.equal(S.why, 'd_error'); assert.equal(S.direct, false); assert.ok(!info.offset); clean(JSON.stringify([info.directBad, S.why]));
  // 문장에 '어긋남'이라는 낱말이 있어도 코드가 아니면 시각 어긋남으로 보지 않는다
  info = mk(); await SP.settle(info, span, 'high', 0.5, pc, { checkDirect: async () => '이름에 어긋남 이 들어간 ' + MSG[0] });
  assert.equal(info.directBad, 'd_error'); assert.ok(!info.offset);
  info = mk(); S = await SP.settle(info, span, 'high', 0.5, pc, { checkDirect: async () => 'd_offset' });
  assert.equal(info.directBad, 'd_offset'); assert.equal(info.offset, true); assert.equal(S.plan.grid, true);
  // 이유 코드는 모두 표에 있다
  for (const [i2, env] of [[mk(), { handheld: true, roomy: true, forced: null }], [{ ...mk(), w: 2160, h: 3840 }, { handheld: false, roomy: false, forced: null }], [{ ...mk(), hdr: true }, pc], [{ ...mk(), canDecode: false }, pc], [{ ...mk(), track: null }, pc], [mk(), { ...pc, forced: 'seek' }]]){
    const s2 = await SP.settle(i2, span, 'high', 0.5, env); assert.equal(s2.direct, false); assert.ok(Object.hasOwn(WHY, s2.why), s2.why);
  }
});

// ── 2순위: 마지막 수단(바로 풀기) ─────────────────────────────────────────────────────────
test('[4차 2순위] 바로 풀기를 마지막 수단으로 쓰는 조건: 넘기기로 확인하지 못한 뒤에만, 원본이 크지 않을 때만. HDR·풀 수 없는 영상·이미 실패한 영상은 안 쓴다', async () => {
  const mk = (w = 1080, h = 1920) => ({ w, h, fps: 30, times: Array.from({ length: 62 }, (_, i) => [i/30, 1/30]), trust: true, track: {}, canDecode: true, hdr: false });
  const phone = { handheld: true, roomy: false, forced: null }, last = { ...phone, lastResort: true };
  assert.equal(SP.canDirect(mk(), phone), false, '평소에는 폰에서 바로 풀기를 쓰지 않는다(기존 동작 유지)');
  assert.equal(SP.canDirect(mk(), last), true);
  assert.equal(SP.canDirect(mk(2160, 3840), last), false, '4K 는 마지막 수단으로도 쓰지 않는다');
  assert.equal(SP.canDirect({ ...mk(), hdr: true }, last), false); assert.equal(SP.canDirect({ ...mk(), canDecode: false }, last), false);
  assert.equal(SP.canDirect({ ...mk(), directBad: 'd_color' }, last), false);
  assert.equal(SP.canDirect(mk(), { ...last, forced: 'seek' }), false);
  const S = await SP.settle(mk(), { a: 0, n: 60, step: 1/30, b: 2 }, 'high', 0.5, last);
  assert.equal(S.direct, true); assert.equal(S.why, 'last'); assert.equal(S.plan.grid, false); assert.equal(S.plan.real, 60);
  const pcS = await SP.settle(mk(), { a: 0, n: 60, step: 1/30, b: 2 }, 'high', 0.5, { handheld: false, roomy: true, forced: null });
  assert.equal(pcS.direct, true); assert.equal(pcS.why, '', 'PC 의 평소 바로 풀기에는 이유가 붙지 않는다');
});

// ── 3순위: 고른 간격의 장면 수(가운데 규칙) ────────────────────────────────────────────────
const grid = (fps, a, b, sp = 0.5, q = 'high') => SP.planFor({ w: 720, h: 1280, fps, times: null }, { a, b, n: Math.ceil(30*(b - a)), step: 1/30 }, q, sp, false);
const table = (fps, a, b, sp = 0.5, q = 'high', extra = {}) => SP.planFor({ w: 720, h: 1280, fps, times: Array.from({ length: Math.ceil(fps*(b + 1)) }, (_, i) => [i/fps, 1/fps]), trust: true }, { a, b, n: Math.ceil(30*(b - a)), step: 1/30, ...extra }, q, sp, false);
test('[4차 3순위] gridCount: 가운데가 구간 안인 칸만 센다(내림도 올림도 아니다)', () => {
  assert.equal(SP.gridCount(2, 1001/30000), 60); assert.equal(SP.gridCount(2, 1001/60000), 120); assert.equal(SP.gridCount(2, 1001/120000), 240);
  assert.equal(SP.gridCount(2, 1/30), 60); assert.equal(SP.gridCount(2 + 0.4/30, 1/30), 60); assert.equal(SP.gridCount(2 + 0.5/30, 1/30), 60, '가운데가 끝과 정확히 같으면 뺀다');
  assert.equal(SP.gridCount(2 + 0.6/30, 1/30), 61); assert.equal(SP.gridCount(0.4/30, 1/30), 0); assert.equal(SP.gridCount(0, 1/30), 0);
});
test('[4차 3순위] 소수점 fps: 시작이 0 이 아닌 구간(0.5~2.5초)에서도 고른 간격과 시각표의 장면 수가 같다', () => {
  for (const [fps, n] of [[30000/1001, 60], [60000/1001, 120], [120000/1001, 240]]){
    const g = grid(fps, 0.5, 2.5); assert.equal(g.list.length, n, fps + 'fps');
    assert.ok(Math.abs(g.list[0].ts - 0.5) < 1e-9); assert.ok(g.list.at(-1).ts + g.list.at(-1).d/2 < 2.5);
    assert.equal(g.srcCount, n, '구간 안 원본 장면 수(어림)도 같은 규칙');
  }
});
test('[4차 3순위] 소수점 fps × 0.25배: 장면 수는 0.5배와 같고(복제 없음) 길이만 4배', () => {
  for (const [fps, n] of [[30000/1001, 60], [60000/1001, 120], [120000/1001, 240]]){
    const g = grid(fps, 0, 2, 0.25), t = table(fps, 0, 2, 0.25);
    assert.equal(g.list.length, n); assert.equal(t.list.length, n);
    assert.ok(Math.abs(g.seconds - n/fps*4) < 1e-6); assert.ok(g.list.every(f => f.rep === 1));
  }
});
test('[4차 3순위] 실제로 잘라 낸 구간과 영상 전체를 가린다: 잘라 낸 끝은 가운데 규칙, 영상 맨 끝까지면(toEnd) 끝 장면을 뺏지 않는다(시각표가 있을 때)', () => {
  // 30fps, 끝 2.004초로 잘라 냄: 60번 장면(2.000~2.033)의 가운데 2.0167 은 구간 밖 → 60장
  assert.equal(table(30, 0, 2.004).list.length, 60); assert.equal(grid(30, 0, 2.004).list.length, 60);
  // 같은 2.004초가 "영상의 맨 끝"이면(영상 길이가 그렇게 읽힘) 시각표의 끝 장면은 넣는다
  const t = SP.planFor({ w: 720, h: 1280, fps: 30, times: Array.from({ length: 61 }, (_, i) => [i/30, 1/30]), trust: true }, { a: 0, b: 2.004, n: 61, step: 1/30, toEnd: true }, 'high', 0.5, false);
  assert.equal(t.list.length, 61);
});

// ── 3순위: 관절 시각 ─────────────────────────────────────────────────────────────────────
test('[4차 3순위] 간격이 들쭉날쭉한 원본(첫 장면 100ms, 추정 30fps): 시각표로 저장할 때 관절 시각은 그 장면이 실제로 보이는 시간의 가운데(50ms)다', () => {
  const times = [[0, 0.100], [0.100, 1/30], [0.100 + 1/30, 1/30], [0.100 + 2/30, 1/30]];
  const p = SP.planFor({ w: 720, h: 1280, fps: 30, times, trust: true }, { a: 0, b: 0.2, n: 6, step: 1/30, fromStart: true, toEnd: true }, 'high', 0.5, true);
  assert.equal(p.grid, false); assert.equal(p.list.length, 4);
  assert.ok(Math.abs(SP.poseTime(p.list[0], undefined, p.grid, 30) - 0.050) < 1e-9, '바로 풀기: 50ms');
  assert.ok(Math.abs(SP.poseTime(p.list[0], 0, p.grid, 30) - 0.050) < 1e-9, '넘기기(시각표): 확인된 시각 0 + 50ms');
  assert.ok(Math.abs(SP.poseTime(p.list[1], undefined, p.grid, 30) - (0.100 + 1/60)) < 1e-9);
  // 고치기 전 계산(장면 길이를 1/fps 로 잘라 씀)은 16.7ms 였다
  const old = (f, fps) => f.ts + Math.min(f.d, 1/fps)/2; assert.ok(Math.abs(old(p.list[0], 30) - 1/60) < 1e-9);
});
test('[4차 3순위] 고른 간격일 때만 원본 장면 길이(1/fps)로 묶는다. 느리게 저장해 늘어난 길이(od)는 쓰지 않는다', () => {
  const g = SP.planFor({ w: 720, h: 1280, fps: 120, times: null }, { a: 0, b: 2, n: 60, step: 1/30 }, 'high', 1, false);   // 1배: 1/60초씩 넘긴다(원본 장면은 1/120초)
  assert.equal(g.grid, true); assert.ok(Math.abs(g.list[0].d - 1/60) < 1e-9);
  assert.ok(Math.abs(SP.poseTime(g.list[0], 0, true, 120) - 1/240) < 1e-9, '확인된 시각 + 원본 장면 길이의 절반');
  const u = SP.planFor({ w: 720, h: 1280, fps: null, times: null }, { a: 0, b: 2, n: 60, step: 1/30 }, 'high', 0.25, false);
  assert.ok(Math.abs(SP.poseTime(u.list[3], undefined, true, 0) - (3/30 + 1/60)) < 1e-9, 'fps 모름: 넘기는 칸의 가운데');
  assert.ok(u.list[3].od > u.list[3].d*3.9, 'od 는 4배로 늘어나 있지만'); assert.ok(SP.poseTime(u.list[3], undefined, true, 0) < u.list[3].ts + u.list[3].d);
});

// ── 3순위: 분석 칸의 시각 ────────────────────────────────────────────────────────────────
test('[4차 3순위] 3초 영상에서 0~2.004초를 고르면 분석 칸은 61개이고, 어느 칸도 2.004초 뒤를 보지 않는다(고치기 전: 마지막 칸이 2.0167초)', () => {
  const A = 0, B = 2.004, step = 1/30, n = Math.max(1, Math.ceil((B - A)/step - 1e-6));
  assert.equal(n, 61);
  const req = Array.from({ length: n }, (_, i) => cellTime(i, A, step, B, 3));
  assert.ok(Math.max(...req) <= B, '가장 늦은 요청 ' + Math.max(...req)); assert.ok(Math.abs(req[60] - 2.0035) < 1e-9);
  for (let i = 0; i < 60; i++) assert.ok(Math.abs(req[i] - (i + 0.5)*step) < 1e-12, '다른 칸은 그대로 칸의 가운데');
  assert.ok(Math.abs(Math.min(A + 60.5*step, 3 - 0.001) - 2.016667) < 1e-5, '고치기 전 계산');
  // 영상 끝까지 고른 경우(3초): 영상 끝도 넘지 않는다
  assert.ok(cellTime(89, 0, step, 3, 3) <= 3 - 0.0005);
});
test('[4차 3순위] preAt·ghostAt 이 쓰는 칸 계산: 마지막 칸은 실제로 본 시각(lastT)에 있는 것으로 잇는다', () => {
  const a = 0, n = 61, step = 1/30, lastT = 2.0035;
  assert.deepEqual(cellAt(0.5*step, a, n, step, lastT), { i: 0, k: 0 });
  let c = cellAt(59.5*step, a, n, step, lastT); assert.equal(c.i, 59); assert.ok(c.k < 1e-9);
  c = cellAt(2.0035, a, n, step, lastT); assert.equal(c.i, 59); assert.ok(Math.abs(c.k - 1) < 1e-9, '마지막으로 본 시각에서는 마지막 칸의 자세 그대로');
  c = cellAt((59.5*step + 2.0035)/2, a, n, step, lastT); assert.ok(Math.abs(c.k - 0.5) < 1e-9, '그 사이는 실제 간격으로 나눈다');
  c = cellAt(2.004, a, n, step, lastT); assert.equal(c.k, 1);
  // 마지막 칸이 제 가운데에 있을 때(끝이 칸에 딱 맞는 구간)는 예전과 같다
  c = cellAt(1.99, 0, 60, step, 59.5*step); assert.equal(c.i, 59); assert.ok(Math.abs(c.k - 0.2) < 1e-9, '실제 계수 ' + c.k);   // 5차: 자기 자신과 견주던 것을 독립된 기대값(0.2)으로 바꿈
  c = cellAt(10.25*step, 0, 60, step, 59.5*step); assert.equal(c.i, 9); assert.ok(Math.abs(c.k - 0.75) < 1e-9);
});

// ── 4순위: 추적 경계 ─────────────────────────────────────────────────────────────────────
const pose = (x, R = 100, o = {}) => x === null ? null : ({ lm: Array.from({ length: 33 }, (_, i) => ({ x, y: 400 + (i % 2 ? -.4 : .4)*R, v: 1 })), pair: true, riders: 0, ...o });
test('[4차 4순위] 바로 이웃한 장면은 판정 하나(1.2R·크기 1.6배)로 끝난다: 속도가 일정해도 1.2R 을 넘으면 다시 잇지 않는다(실시간 분석이 쓰는 sameBox 도 같다)', () => {
  const A = { x: 200, y: 400, R: 100 }, B = { x: 330, y: 400, R: 100 }, v = { x: 130, y: 0 };
  assert.equal(sameBox(A, B, 1, v, v), false, '속도대로 왔어도 이웃한 장면에서 1.3R 이동은 같은 대상으로 보지 않는다');
  assert.equal(sameBox(A, { x: 320, y: 400, R: 100 }, 1, v, v), true);
  assert.equal(sameBox(A, { x: 210, y: 400, R: 170 }, 1), false, '크기 1.7배');
  const T = [100, 230, 360, 490].map(x => pose(x));   // 줄곧 1.3R 씩 움직임
  assert.deepEqual(trackIds(T), [0, 1, 2, 3]); assert.equal(buildSegs(T).length, 4);
});
test('[4차 4순위] 구간 나누기와 추적 번호는 어떤 자리 배열에서도 같은 곳에서 끊긴다', () => {
  let seed = 7; const rnd = () => (seed = (seed*1103515245 + 12345) % 2147483648)/2147483648;
  for (let round = 0; round < 200; round++){
    let x = 500; const T = Array.from({ length: 30 }, () => { x += (rnd() - 0.5)*320; return rnd() < 0.1 ? null : pose(x, 80 + rnd()*120); });
    const ids = trackIds(T), segs = buildSegs(T);
    for (let i = 0; i < T.length - 1; i++) if (T[i] && T[i+1]) assert.equal(joined(ids, i), segs.some(g => g.a <= i && i + 1 <= g.b), 'round ' + round + ' i ' + i);
  }
});
test('[4차 4순위] 앞 구간에서 고친 자세는 뒤 구간에 쓰이지 않는다(양쪽 모두)', () => {
  const T = [100, 200, 330, 430].map(x => pose(x)), ids = trackIds(T);
  assert.deepEqual(ids, [0, 0, 1, 1]);
  assert.deepEqual(keysOnTrack([0, 1], ids, 2), []); assert.deepEqual(keysOnTrack([0, 1], ids, 3), []);
  assert.deepEqual(keysOnTrack([2, 3], ids, 1), []); assert.deepEqual(keysOnTrack([0, 1, 3], ids, 1), [0, 1]); assert.deepEqual(keysOnTrack([0, 1, 3], ids, 2), [3]);
});
test('[4차 4순위] 실제로 놓친 칸이 있을 때의 속도 기반 복구는 그대로다: 같은 속도로 다시 나타나면 잇고, 엉뚱한 곳이면 잇지 않는다', () => {
  const T = [100, 160, 220, null, 340, 400].map(x => pose(x));
  assert.equal(sameRider(T, 2, 4), true); fillGaps(T); assert.ok(T[3] && T[3].fill); assert.deepEqual(trackIds(T), [0, 0, 0, 0, 0, 0]);
  const U = [100, 160, 220, null, 700, 760].map(x => pose(x));
  assert.equal(sameRider(U, 2, 4), false); fillGaps(U); assert.equal(U[3], null); assert.deepEqual(trackIds(U), [0, 0, 0, -1, 1, 1]);
});
test('[4차 4순위] 직접 고른 경우 [100,100,없음,800,800]: 앞뒤에 한 명씩만 보였어도 뒤쪽은 숨긴다. 고르지 않았으면(자동) 둘 다 그린다', () => {
  const mk = () => [pose(100, 100, { riders: 1 }), pose(100, 100, { riders: 1 }), null, pose(800, 100, { riders: 1 }), pose(800, 100, { riders: 1 })];
  const keep = (T, iS) => { const s = buildSegs(T); chooseSegs(s, iS, T); return T.map((p, i) => !!p && s.some(g => g.keep && i >= g.a && i <= g.b)); };
  assert.deepEqual(keep(mk(), 0), [true, true, false, false, false]);
  assert.deepEqual(keep(mk(), 4), [false, false, false, true, true], '뒤쪽을 다시 고르면 그쪽만');
  assert.deepEqual(keep(mk(), -1), [true, true, false, true, true]);
});
