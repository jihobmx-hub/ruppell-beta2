// 6차 교차 검토(2026-12-17)에서 지목된 문제를 실제 브라우저에서 확인한다. 실제 영상이 필요하다.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npx playwright test --project=video-full video-review6
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, openInApp, saveFromApp, BASE, APP } from './video-lab.mjs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;
const GEN = path.resolve('measurements/gen'), OUT = path.resolve('measurements/out-r6');
async function source(page, fps = 30){
  const f = path.join(GEN, 'spec-p720-' + fps + '.mp4');
  if (!fs.existsSync(f)) await makeVideo(page, VIDEO, f, { w: 720, h: 1280, fps, dur: 3 });
  return f;
}
test.skip(!VIDEO || !fs.existsSync(VIDEO || ''), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');

// ── 1. 원본 fps·시각표를 모를 때, 특정 장면의 알림만 오지 않는 경우 ──
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
// 파일 정보 읽기만 실패하게 만든다(앱은 fps·시각표 없이 고른 간격으로 넘긴다). 앱 코드는 건드리지 않는다. (tests/video-review5.spec.mjs 와 같은 방법)
const noTable = page => page.route(u => u.href === MB_URL, r => r.fulfill({ contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: `
import * as R from '${MB_URL}?real=1';
export * from '${MB_URL}?real=1';
export class Input extends R.Input { async getPrimaryVideoTrack(){ throw new Error('시험: 파일 정보를 읽지 못함'); } }
` }));
const countDownloads = page => page.evaluate(() => { window.__dl = 0; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); }; });
// 저장용 보조 영상(화면의 #vid 가 아닌 영상 요소)에서만, 1/30초 칸 at 번을 넘기는 동안 오는 장면 알림을 max 번까지 버린다. 앞 장면의 시각과 알림 번호는 그대로 남는다.
const dropAt = (page, at, max) => page.evaluate(([at, max]) => {
  window.__dropped = 0;
  const o = HTMLVideoElement.prototype.requestVideoFrameCallback;
  HTMLVideoElement.prototype.requestVideoFrameCallback = function(cb){
    const el = this, w = (n, m) => {
      if (el.id !== 'vid' && Math.floor(el.currentTime*30 + 1e-6) === at && window.__dropped < max){ window.__dropped++; o.call(el, w); return; }
      cb(n, m);
    };
    return o.call(el, w);
  };
}, [at, max === Infinity ? 1e9 : max]);
for (const [name, fps, at, max, good] of [
  ['45번 장면의 알림이 끝까지 오지 않음', 30, 45, Infinity, false],
  ['마지막(89번) 장면의 알림이 끝까지 오지 않음', 30, 89, Infinity, false],
  ['45번 장면의 알림이 한 번만 빠짐', 30, 45, 1, true],
  ['알림은 정상인데 같은 시각이 되풀이됨(실제 15fps)', 15, -1, 0, true],
]){
  test('fps·시각표 모름 + ' + name + (good ? ' → 저장되고 장면이 빠지거나 섞이지 않는다' : ' → 89장으로 저장하지 않는다(내려받기 0번, 성공 표시 없음, 짧은 오류 안내)'), async ({ page, context }) => {
    const lab = await context.newPage(), src = await source(lab, fps), S = await inspect(lab, src);
    await noTable(page);
    await page.bringToFront(); await openInApp(page, src);
    await expect.poll(() => page.evaluate(() => window.__savePlan ? [window.__savePlan.direct, window.__savePlan.fpsKnown, window.__savePlan.shots] : null), { message: '파일 정보를 못 읽어 넘기기 · fps 모름 · 90장 계획' }).toEqual([false, false, 90]);
    await countDownloads(page);
    if (at >= 0) await dropAt(page, at, max);
    const f = path.join(OUT, 'drop-' + fps + '-' + at + '-' + (max === Infinity ? 'all' : max) + '.mp4'); fs.mkdirSync(OUT, { recursive: true });
    const r = await saveFromApp(page, f, { speed: '0.5', quality: 'high' });
    const after = await page.evaluate(() => ({ dl: window.__dl, dropped: window.__dropped || 0, saved: !!window.__saved, fail: window.__saveFail, state: window.__job.state, sec: window.__job.sec,
      tries: window.__job.tries.map(t => ({ path: t.path, planned: t.planned, added: t.added, verified: t.verified, dups: t.dups, retries: t.retries, detours: t.detours, verify: t.verify, reason: t.reason })) }));
    console.log('  [' + name + '] 버린 알림 ' + after.dropped + '개 · 내려받기 ' + after.dl + '번 · ' + (r.saveSec || after.sec) + '초 · 시도 ' + JSON.stringify(after.tries));
    if (at >= 0) expect(after.dropped, '시험 장애가 실제로 걸렸다(알림을 버렸다)').toBeGreaterThan(0);
    if (!good){
      expect(r.error, '저장이 실패로 끝나야 한다').toBeTruthy();
      expect([after.dl, after.saved, after.fail, after.state], '내려받기 0번 · 성공 기록 없음 · 오류 코드 · 작업 상태').toEqual([0, false, 'verify', 'fail']);
      expect(r.text).toContain('저장하지 않았습니다'); expect(r.text).not.toContain('요청했습니다');
      expect(r.text.length, '짧은 안내').toBeLessThan(260);
      expect(after.tries.some(t => t.detours >= 1), '보조 이동을 해 봤다').toBe(true);
      expect(after.tries.every(t => !t.added || t.added < 90), '90장을 다 넣은 시도는 없다').toBe(true);
    } else {
      expect(r.error, r.error).toBeUndefined(); expect(after.dl).toBe(1); expect(after.state).toBe('ok');
      await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
      expect(R.frames.length, '장면 수 = 원본 장면 수').toBe(S.frames.length); expect(s.skipped, '빠진 장면').toBe(0);
      expect(s.blended + s.unreadable + s.backwards + s.repeated, '섞임·못 읽음·거꾸로·겹침').toBe(0);
      expect([s.firstCode, s.lastCode], '첫 장면·끝 장면 번호').toEqual([summarize(S).firstCode, summarize(S).lastCode]);
      expect(Math.abs(R.info.duration - 6), '길이 6초(3초 × 0.5배)').toBeLessThan(0.15);
    }
  });
}

// ── 2. 라이더를 직접 고른 뒤 미리 분석이 없을 때(분석 실패·건너뛰기·?pre=0): 다른 사람을 자동으로 찾지 않는다 ──
// 자동으로 찾은 라이더의 첫 장면 자리(화면 비율)와 그 시각
async function riderSpot(page, src){
  await openInApp(page, src);
  return page.evaluate(() => {
    const P = window.__preObj, i = P.T.findIndex(Boolean), c = P.T[i], ks = [11, 12, 23, 24];
    return { ok: window.__pre.ok, t: P.a + (i + 0.5)/30, x: ks.reduce((s, k) => s + c.lm[k].x, 0)/4/window.__acv.width, y: ks.reduce((s, k) => s + c.lm[k].y, 0)/4/window.__acv.height };
  });
}
async function pick(page, spot){
  await page.locator('#trim').waitFor({ state: 'visible' });
  await page.evaluate(t => new Promise(r => { const v = document.getElementById('vid'); v.addEventListener('seeked', () => r(), { once: true }); v.currentTime = t; }), spot.t);
  const box = await page.locator('#wrap').boundingBox();
  await page.locator('#wrap').click({ position: { x: box.width*spot.x, y: box.height*spot.y } });
  await expect(page.locator('#selT')).toContainText('골랐습니다');
}
// 멈춘 화면 · 재생 · 매끄러운 재생에서 자동 찾기가 돌지 않는다(선이 없다). 저장 칸도 없다.
async function expectBlocked(page, label){
  const look = () => page.evaluate(() => ({ dbg: window.__dbg ? { blocked: !!window.__dbg.blocked, ok: !!window.__dbg.ok, lm: !!window.__dbg.lm, det: !!window.__dbg.det } : null, pre: !!window.__preObj, save: !document.getElementById('saveC').hidden, err: window.__lerrShort || '' }));
  const none = { dbg: { blocked: true, ok: false, lm: false, det: false }, pre: false, save: false, err: '' };
  await page.evaluate(() => new Promise(r => { const v = document.getElementById('vid'); v.addEventListener('seeked', () => setTimeout(r, 300), { once: true }); v.currentTime = v.currentTime + 0.2; }));
  expect(await look(), label + ' · 멈춘 화면').toEqual(none);
  for (const smooth of [false, true]){
    await page.locator('#tSmooth').evaluate((el, want) => { if (el.checked !== want) el.click(); }, smooth);
    await page.evaluate(() => { window.__dbg = null; });
    await page.locator('#play').click(); await page.waitForTimeout(1200);
    const s = await look();
    expect(s.dbg === null || (s.dbg.blocked && !s.dbg.lm && !s.dbg.det), label + ' · ' + (smooth ? '매끄러운 재생' : '재생') + ': ' + JSON.stringify(s)).toBe(true);
    expect([s.pre, s.save, s.err]).toEqual([false, false, '']);
    await page.evaluate(() => document.getElementById('vid').pause());
  }
  await page.locator('#tSmooth').evaluate(el => { if (el.checked) el.click(); });
}
test('라이더를 고른 뒤 분석을 건너뛰거나 분석이 실패하면: 자동으로 다른 사람을 찾지 않고 선을 그리지 않는다. 다시 고르면 고른 라이더를 따라간다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab);
  await page.bringToFront();
  const spot = await riderSpot(page, src); expect(spot.ok).toBeGreaterThan(30);
  // ① 고른 직후 [분석 건너뛰기]
  await page.locator('#retrim').click(); await pick(page, spot);
  await page.locator('#go').click();
  await expect(page.locator('#play')).toHaveText('분석 건너뛰기', { timeout: 30_000 });
  await page.locator('#play').click();
  await expect(page.locator('#msg')).toContainText('자동으로 찾지 않습니다');
  expect(await page.evaluate(() => window.__stage)).toBe('pre_skip');
  await expect(page.locator('#selT'), '고르기는 그대로 남아 있다').toContainText('골랐습니다');
  await expectBlocked(page, '건너뛰기');
  // ② 고른 직후 장면 넘기기 실패(미리 분석이 시작된 뒤 첫 넘기기에서 오류)
  await page.locator('#retrim').click(); await pick(page, spot);
  await page.evaluate(() => { window.__aerr = ''; });
  await page.locator('#go').click();
  await page.waitForFunction(() => window.__stage === 'pre_start', null, { timeout: 30_000 });
  await page.evaluate(() => { const v = document.getElementById('vid'), d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); let n = 1;
    Object.defineProperty(v, 'currentTime', { configurable: true, get(){ return d.get.call(v); }, set(x){ if (n-- > 0) throw new Error('시험: 장면 넘기기 실패'); d.set.call(v, x); } }); });
  await page.waitForFunction(() => window.__stage === 'pre_fail' || window.__stage === 'pre_ok' || window.__stage === 'error', null, { timeout: 5 * 60_000 });
  await page.evaluate(() => { delete document.getElementById('vid').currentTime; });
  expect(await page.evaluate(() => [window.__stage, /시험: 장면 넘기기 실패/.test(window.__aerr || '')]), '미리 분석이 시험 오류로 실패했다').toEqual(['pre_fail', true]);
  await page.evaluate(() => { window.__aerr = ''; });
  const m = await page.locator('#msg').textContent();
  expect(m).toContain('미리 분석하지 못해 선을 그리지 않습니다'); expect(m).toContain('pre_fail'); expect(m).toContain('자동으로 찾지 않습니다'); expect(m, '오류 원문을 화면에 싣지 않는다').not.toContain('시험:');
  await expect(page.locator('#selT')).toContainText('골랐습니다');
  await expectBlocked(page, '분석 실패');
  // ③ 바로 다시 고르면: 앞의 실패가 새 고르기를 바꾸지 않고, 고른 라이더를 따라간다
  await page.locator('#retrim').click(); await pick(page, spot);
  await page.locator('#go').click();
  await page.waitForFunction(() => window.__lerrShort || window.__aerr || (window.__stage === 'pre_ok' && window.__preObj), null, { timeout: 10 * 60_000 });
  const again = await page.evaluate(() => ({ err: window.__lerrShort || window.__aerr || '', pre: window.__pre, msg: document.getElementById('msg').textContent }));
  expect(again.err).toBe(''); expect(again.pre.lost).toBe(false); expect(again.pre.ok, '고른 라이더의 선').toBeGreaterThan(30);
  expect(again.msg).not.toContain('자동으로 찾지 않습니다');
  await expect(page.locator('#saveC')).toBeVisible();
});
test('?pre=0(시험 주소): 라이더를 골랐으면 자동으로 찾지 않는다. 고르지 않았으면 예전처럼 재생하면서 분석한다. 영상을 바꾸면 앞의 고르기가 남지 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab), src15 = await source(lab, 15);
  await page.bringToFront();
  const spot = await riderSpot(page, src);
  // ① 고르고 시작
  await page.goto(BASE + APP + '?pre=0'); await page.locator('#file').setInputFiles(src);
  await pick(page, spot); await page.locator('#go').click();
  await expect(page.locator('#msg')).toContainText('미리 분석을 하지 않아 선을 그리지 않습니다', { timeout: 60_000 });
  expect(await page.evaluate(() => window.__stage)).toBe('pre_off');
  await expectBlocked(page, '?pre=0 + 고름');
  // ② 그 상태에서 다른 영상을 넣는다: 고르기가 풀려 있고, 고르지 않았으므로 예전처럼 재생하면서 분석한다
  await page.locator('#file').setInputFiles(src15);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 90_000 });
  await expect(page.locator('#selT')).toContainText('고르지 않으면 자동으로 찾습니다');
  await page.locator('#go').click();
  await page.waitForFunction(() => window.__stage === 'pre_off', null, { timeout: 60_000 });
  await page.evaluate(() => { window.__dbg = null; });
  await page.locator('#play').click();
  await page.waitForFunction(() => window.__lerrShort || (window.__dbg && !window.__dbg.blocked), null, { timeout: 60_000 });
  expect(await page.evaluate(() => [window.__lerrShort || '', !!window.__dbg.blocked]), '고르지 않았을 때는 자동 분석이 돈다').toEqual(['', false]);
  expect(await page.locator('#msg').textContent()).not.toContain('자동으로 찾지 않습니다');
});

// ── 3. 저장 도구(인터넷에서 받는 파일)를 한 번 못 받았을 때 ──
test('저장 도구 받기가 한 번 끊기면 한 번 더 받아 저장한다(진단 글에 남는다). 두 번 다 끊기면 내려 주지 않고 안내한다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab);
  let cut = 1, asked = 0;
  await page.route(u => u.href.startsWith(MB_URL), r => { asked++; return cut-- > 0 ? r.abort('connectionreset') : r.continue(); });
  await page.bringToFront(); await openInApp(page, src);
  await countDownloads(page);
  const f = path.join(OUT, 'mb-retry.mp4'); fs.mkdirSync(OUT, { recursive: true });
  const r = await saveFromApp(page, f, { speed: '0.5', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  expect(await page.evaluate(() => [window.__dl, window.__job.state])).toEqual([1, 'ok']);
  await page.locator('#saveD').click();
  expect(await page.evaluate(() => window.__diagText)).toContain('저장 도구 다시 받음: 1번');
  // 두 번 다 끊김: 새로 연 화면에서
  const p2 = await context.newPage(); let asked2 = 0;
  await p2.route(u => u.href.startsWith(MB_URL), r => { asked2++; return r.abort('connectionreset'); });
  await p2.bringToFront(); await openInApp(p2, src);
  await countDownloads(p2);
  // 분석이 끝났을 때 원본 정보를 읽으면서도 받아 본다(1초 뒤 한 번 더). 그 요청이 다 끝난 뒤에 0 으로 맞춘다.
  //   (2026-12-18: 기다리지 않고 0 으로 맞췄더니, 컴퓨터가 느릴 때 앞의 "한 번 더"가 저장을 누른 뒤에 도착해 3번으로 세어졌다. 기준 "저장 한 번에 많아야 두 번"은 그대로다.)
  for(let prev = -1; prev !== asked2;){ prev = asked2; await p2.waitForTimeout(2500); }
  asked2 = 0;   // 저장을 누른 뒤의 요청만 센다
  const r2 = await saveFromApp(p2, path.join(OUT, 'mb-fail.mp4'), { speed: '0.5', quality: 'high' });
  expect(r2.error, '저장이 실패로 끝나야 한다').toBeTruthy();
  expect(await p2.evaluate(() => [window.__dl, window.__job.state, window.__saveFail, !!window.__saved])).toEqual([0, 'fail', 'nolib', false]);
  // 브라우저가 실패한 주소를 기억해 두면 같은 주소는 다시 요청하지 않으므로 실제 요청은 1번일 수 있다(그래서 두 번째는 주소에 표시를 붙인다)
  expect(asked2 >= 1 && asked2 <= 2, '저장 한 번에 많아야 두 번만 받아 본다(끝없이 다시 받지 않는다). 실제 ' + asked2 + '번').toBe(true);
  console.log('  저장 도구 받기: 한 번 끊김 → 요청 ' + asked + '번, 저장됨 · 두 번 끊김 → 요청 ' + asked2 + '번, 안내: ' + r2.text.slice(0, 80));
});
