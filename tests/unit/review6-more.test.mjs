// 6차(2026-12-17) 보완에서 더한 검사. ChatGPT 가 보낸 review6.test.mjs(15개)는 그대로 두고, 거기에 없는 것만 여기에 둔다.
// 합성 입력만 쓴다(실제 파일·모델·브라우저 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSegs, chooseSegs } from '../../video/track-math.js';
import { planFor } from '../../video/save-plan.js';
import { seekSave, seekShown } from '../../video/save-seek.js';

// ── 1. 원본 fps·시각표를 모를 때의 넘기기 저장 ──
// 가짜 영상 요소. o.deliver(bucket, nth): 이 요청에 알림을 줄 것인가. o.sameSilent: 같은 장면으로 넘기면 알림을 주지 않는 기기.
//   o.late: 다른 장면으로 넘기면 먼저 "지금 화면의 장면"이 한 번 더 알려지고(앞 요청의 늦은 알림), 진짜 장면은 조금 기다려야 온다. 그 사이 다른 곳으로 넘기면 앞의 것은 오지 않는다.
//   o.stopAfter: 넘기기를 이만큼 한 뒤의 첫 취소 확인에서 취소한다.
async function run(fps, o = {}){
  const p = planFor({ w: 720, h: 1280, fps: null, times: null }, { a: 0, b: 3, n: 90, step: 1/30 }, 'high', .5, false);
  const v = { __n: 0, __mt: null }, frames = [], added = [], asks = [];
  let ms = 0, drawing, shown = null, coming = null;
  const arrive = (el, frame) => { shown = frame; el.__n++; el.__mt = frame/fps; if(el.__wake){ const k = el.__wake; el.__wake = null; k(); } };
  const io = { now: () => ms, sleep: async m => { if(coming !== null){ ms += 5; const f = coming; coming = null; arrive(v, f); return; } ms += m; }, waitSeek: async (el, t) => {
    ms += 2; const bucket = Math.floor(t*30 + 1e-8), frame = Math.floor(t*fps + 1e-8); asks.push(bucket);
    const nth = asks.filter(b => b === bucket).length;
    if(o.sameSilent && frame === shown) return;
    if(o.deliver && !o.deliver(bucket, nth)) return;
    if(o.late && shown !== null && frame !== shown){ el.__n++; el.__mt = shown/fps; coming = frame; return; }
    arrive(el, frame);
  } };
  const result = await seekSave(p.list, p, { v, sd: 0, check(){ if(o.stopAfter && asks.length >= o.stopAfter) throw Object.assign(new Error('stop'), { code: 'stop' }); },
    seek: (t, ok, wait) => seekShown(v, t, ok, wait, io),
    draw: (f, mt) => { drawing = Math.round(mt*fps); },
    add: async (t, d) => { frames.push(drawing); added.push([t, d]); } }).catch(e => { e.asks = asks; throw e; });
  return { frames, added, result, asks, ms };
}
const whole = (x, fps) => { assert.deepEqual(x.frames, Array.from({ length: 3*fps }, (_, i) => i)); const [t, d] = x.added.at(-1); assert.ok(Math.abs(t + d - 6) < 1e-6, '길이 6초'); };
const perBucket = asks => { const m = new Map(); for(const b of asks) m.set(b, (m.get(b) || 0) + 1); return m; };

test('[6차 1] 45번 장면의 알림이 끝까지 안 오면: verify 로 그만두고, 보조 이동은 한 번, 그 장면 요청은 3번을 넘지 않는다', async () => {
  let e = null, asks = null;
  try{ await run(30, { deliver: b => b !== 45 }); }catch(x){ e = x; }
  assert.ok(e, '성공으로 끝나면 안 된다'); assert.equal(e.code, 'verify');
  assert.equal(e.detail.detours, 1, '보조 이동 횟수'); assert.equal(e.detail.verified, 45, '앞의 45장까지만 확인');
  assert.equal(e.detail.fails[0].i, 45); assert.equal(e.detail.fails[0].tries, 3); assert.equal(e.detail.fails[0].cb, false);
});
test('[6차 1] 정상 30fps: 보조 이동 0번, 다시 넘김 0번(비용이 늘지 않는다)', async () => {
  const x = await run(30); whole(x, 30);
  assert.equal(x.result.detours, 0); assert.equal(x.result.retries, 0);
});
for(const fps of [10, 15]){
  test('[6차 1] 정상 ' + fps + 'fps(같은 장면에도 새 알림이 오는 기기): 겹친 장면마다 한 번 다른 장면에 다녀와 확인한다. 장면마다 요청 3번 이내', async () => {
    const x = await run(fps); whole(x, fps);
    assert.equal(x.result.dups, 90 - 3*fps); assert.equal(x.result.detours, 90 - 3*fps, '보조 이동 = 겹친 장면 수');
    assert.ok(x.result.detourWait < 50*(90 - 3*fps), '보조 이동에 쓴 시간이 장면마다 50ms 를 넘지 않는다(가짜 시계)');
  });
  test('[6차 1] ' + fps + 'fps, 같은 장면으로 넘기면 알림을 주지 않는 기기: 다른 장면에 다녀오면 새 알림이 와서 겹친 장면으로 확인된다(빠지거나 복제되지 않는다)', async () => {
    const x = await run(fps, { sameSilent: true }); whole(x, fps);
    assert.equal(x.result.dups, 90 - 3*fps);
  });
}
test('[6차 1] 앞 요청의 알림이 늦게 와서 새 알림처럼 보여도(시각은 앞 장면), 그것을 겹친 장면으로 받아 한 장을 잃지 않는다', async () => {
  const x = await run(30, { late: true }); whole(x, 30);
});
test('[6차 1] 마지막 장면(89번)의 알림이 한 번 늦게 오면 살린다. 첫 장면(0번)도 같다', async () => {
  whole(await run(30, { deliver: (b, nth) => b !== 89 || nth > 1 }), 30);
  whole(await run(30, { deliver: (b, nth) => b !== 0 || nth > 2 }), 30);   // 0번은 사전 확인에서 한 번 더 넘긴다
});
test('[6차 1] 보조 이동 앞뒤에서 취소하면 바로 그만둔다(취소가 verify 오류로 바뀌지 않는다. 더 넘기지 않는다)', async () => {
  let base = null; try{ await run(30, { deliver: b => b !== 45 }); }catch(x){ base = x; }
  const first = base.asks.indexOf(45) + 1;                 // 45번 장면을 처음 넘긴 직후까지의 넘기기 횟수
  assert.equal(base.asks.length, first + 3, '45번 장면: 요청 3번 + 보조 이동 1번');
  for(const n of [first, first + 1]){                       // 보조 이동 직전 / 보조 이동 직후
    let e = null; try{ await run(30, { deliver: b => b !== 45, stopAfter: n }); }catch(x){ e = x; }
    assert.ok(e); assert.equal(e.code, 'stop'); assert.equal(e.asks.length, n, '취소한 뒤에는 더 넘기지 않는다');
  }
});
test('[6차 1] 고른 간격이 아닌 길(시각표 있음, verify on)은 그대로다: 보조 이동을 하지 않는다', async () => {
  const times = Array.from({ length: 90 }, (_, i) => [i/30, 1/30]);
  const p = planFor({ w: 720, h: 1280, fps: 30, times, trust: true }, { a: 0, b: 3, step: 1/30 }, 'high', .5, false);
  const v = { __n: 0, __mt: null }; let ms = 0, n = 0;
  const io = { now: () => ms, sleep: async m => { ms += m; }, waitSeek: async (el, t) => { ms += 2; el.__n++; el.__mt = Math.floor(t*30 + 1e-8)/30; } };
  const r = await seekSave(p.list, p, { v, sd: 1/30, check(){}, seek: (t, ok, w) => seekShown(v, t, ok, w, io), draw(){}, add: async () => { n++; } });
  assert.equal(r.verify, 'on'); assert.equal(r.detours, 0); assert.equal(n, 90);
});

// ── 2. 고른 장면에 자세가 없을 때, 누른 자리의 후보가 두 구간인 경우 ──
const pose = (x, y = 400, h = 40) => x === null ? null : ({ lm: Array.from({ length: 33 }, (_, i) => ({ x, y: y + (i % 2 ? h : -h), v: 1 })), pair: true, riders: 1 });
const kept = (xs, iS, pick) => { const T = xs.map(c => Array.isArray(c) ? pose(...c) : pose(c)), g = buildSegs(T); const root = chooseSegs(g, iS, T, pick); return { segs: g.map(s => [s.a, s.b]), keep: g.filter(s => s.keep).map(s => [s.a, s.b]), root: root ? [root.a, root.b] : null }; };
test('[6차 2] 앞뒤에 한 구간씩 있고 같은 사람으로 이어지면(잠깐 끊김) 두 구간 다 남긴다', () => {
  const r = kept([100, 100, null, 140, 140], 2, { x: 120, y: 400 });
  assert.deepEqual(r.segs, [[0, 1], [3, 4]]); assert.deepEqual(r.keep, [[0, 1], [3, 4]]);
});
test('[6차 2] 후보 둘이 서로 이어지지 않으면(누른 자리를 다른 두 사람이 지나감) 어느 쪽도 남기지 않는다', () => {
  // 뒤 구간은 몸 크기가 3배인 다른 사람: 누른 자리에는 들지만 앞 구간과 이어지지 않는다(크기가 1.6배 넘게 다르다)
  const xs = [100, 100, null, null, [100, 400, 120], [100, 400, 120]];
  const r = kept(xs, 2, { x: 100, y: 400 });
  assert.equal(r.segs.length, 2); assert.equal(r.root, null); assert.deepEqual(r.keep, []);
});
test('[6차 2] 후보 둘이 모두 고른 장면 앞에 있고 서로 이어지면: 고른 장면에 가까운 쪽을 기준으로 삼고 둘 다 남긴다', () => {
  const r = kept([100, 100, null, 110, 110, null, null], 6, { x: 110, y: 400 });
  assert.deepEqual(r.segs, [[0, 1], [3, 4]]); assert.deepEqual(r.root, [3, 4]); assert.deepEqual(r.keep, [[0, 1], [3, 4]]);
});
test('[6차 2] 후보가 셋이면 고르지 않는다', () => {
  const r = kept([100, null, 100, null, null, 100, null, 100], 4, { x: 100, y: 400 });
  if(r.segs.length >= 3){ assert.equal(r.root, null); assert.deepEqual(r.keep, []); }
  else assert.fail('구간이 셋으로 나뉘지 않았다: ' + JSON.stringify(r.segs));
});

// ── 3. 코드에 남아 있으면 안 되는 것(글로 확인) ──
const app = fs.readFileSync(new URL('../../video/app.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../../video/index.html', import.meta.url), 'utf8');
test('[6차 2] 관절 좌표가 든 검사용 값(__raw, __preObj, __dbg, __acv)은 시험 주소에서만 window 에 올린다', () => {
  for(const name of ['__raw', '__preObj', '__dbg', '__acv']){
    const lines = app.split('\n').filter(l => new RegExp('window\\.' + name + ' = (?!null)').test(l));
    assert.ok(lines.length > 0, name + ' 을 올리는 줄이 있어야 검사가 된다');
    for(const l of lines) assert.ok(new RegExp('if\\(TEST_HOST\\) window\\.' + name + ' = ').test(l), name + ': ' + l.trim().slice(0, 90));
  }
});
test('[6차 2] ?pre=0 은 시험 주소에서만 듣는다. 직접 고른 뒤 미리 분석이 없으면 자동으로 찾지 않는다는 분기가 재생·매끄러운 재생·분석에 모두 있다', () => {
  assert.match(app, /if\(TEST_HOST && new URLSearchParams\(location\.search\)\.get\('pre'\) === '0'\)/);
  assert.equal((app.match(/get\('pre'\)/g) || []).length, 1, "'pre' 를 읽는 곳은 한 곳");
  assert.ok((app.match(/pickBlocked\(\)/g) || []).length >= 3);
  assert.doesNotMatch(app, /라이더 고르기는 풀렸습니다/); assert.doesNotMatch(app, /sel = null; selShow\(\); \}\n  preNote/);
});
test('[6차 3] 저장 속도: 1배(불러온 영상 속도)·0.5배·0.25배, 처음 값 0.5배. 저장 전 안내에 "소리 없이 저장됩니다"', () => {
  const m = html.match(/<select id="saveSp">(.*?)<\/select>/s)[1];
  assert.deepEqual([...m.matchAll(/<option value="([^"]+)"( selected)?>([^<]+)</g)].map(x => [x[1], !!x[2], x[3]]), [['1', false, '1배(불러온 영상 속도)'], ['0.5', true, '0.5배'], ['0.25', false, '0.25배']]);
  assert.match(app, /소리 없이 저장됩니다/);
  assert.doesNotMatch(app, /AudioEncoder|addAudioTrack|AudioSampleSource/, '소리 기능은 넣지 않았다');
});
test('[6차 4] 화면에 보이는 오류 안내에 오류 원문을 싣지 않는다(단계·위치·종류만)', () => {
  const body = app.slice(app.indexOf('function oops('), app.indexOf('function loop('));
  assert.doesNotMatch(body.split('\n').filter(l => l.includes('__lerrShort')).join('\n'), /e\.message|e\.stack/);
  assert.match(body, /단계: /);
});
