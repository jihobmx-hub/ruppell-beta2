// 4차 교차 검토(2026-12-16)에서 지목된 문제를 실제 브라우저에서 재현하고 확인한다. 실제 영상이 필요하다(video-quality.spec.mjs 와 같은 방법).
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npx playwright test --project=video-full video-review4
//   고치기 전 코드로 재현할 때:  RUPPELL_APP_PATH 에 옛 코드의 사본 경로를 준다(TESTING.md 참고).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, openInApp, saveFromApp, setOverlays, overlayX, BASE, APP } from './video-lab.mjs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;
const GEN = path.resolve('measurements/gen'), OUT = path.resolve('measurements/out-r4');
const CASES = { 'p720-30': { w: 720, h: 1280, fps: 30, dur: 3 }, 'p1080-vfr': { w: 1080, h: 1920, fps: 30, dur: 3, vfr: true } };
async function source(page, name){
  const f = path.join(GEN, 'spec-' + name + '.mp4');
  if (!fs.existsSync(f)) await makeVideo(page, VIDEO, f, CASES[name]);
  return f;
}
const countDownloads = page => page.evaluate(() => {
  window.__dl = 0; if (window.__dlOn) return; window.__dlOn = true; const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); };
});
async function reopen(page, file){
  await page.locator('#file').setInputFiles(file);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 });
  await page.locator('#go').click();
  await page.waitForFunction(() => window.__savePlan && window.__savePlan.real > 0, null, { timeout: 30 * 60_000 });
}
const diag = async page => { await page.locator('#saveD').click(); return { t: await page.evaluate(() => window.__diagText), box: await page.locator('#saveDT').inputValue(), screen: await page.locator('#saveT').textContent() }; };
// 검사끼리 서로 기대지 않는다(하나가 실패해도 나머지는 돈다). 한 파일 안에서는 차례대로 하나씩 돈다.
test.skip(!VIDEO || !fs.existsSync(VIDEO || ''), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');

// ── 1순위: 진단 글에 오류 원문이 섞이지 않는다 ─────────────────────────────────────────────
// 저장 도구(mediabunny)를 받아 오는 주소를 가로채 "정한 곳에서 가짜 오류를 내는 껍데기"를 끼운다. 앱 코드는 건드리지 않는다.
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
const faulty = page => page.route(u => u.href === MB_URL, r => r.fulfill({ contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: `
import * as R from '${MB_URL}?real=1';
export * from '${MB_URL}?real=1';
const boom = w => { const b = window.__boom; if(b && b.where === w){ window.__boomHit = (window.__boomHit || 0) + 1; throw new Error(b.msg); } };
export class Output extends R.Output { async start(){ boom('start'); return super.start(); } async finalize(){ boom('finalize'); return super.finalize(); } }
export class VideoSampleSink extends R.VideoSampleSink { samplesAtTimestamps(...a){ boom('direct'); return super.samplesAtTimestamps(...a); } }
` }));
// 가짜 오류 문장 셋(가짜 파일 이름, 빈칸이 있는 경로, 숫자 표식)과, 공유하는 글에 한 번도 나오면 안 되는 낱말
const MSG = ['테스트파일_DUMMY.mov 임시문구', 'C:\\내 폴더\\연습 영상\\테스트파일_DUMMY.mov 을 열 수 없음', '표식 90210777 임시문구 /home/tester/내 영상/테스트파일_DUMMY.mov'];
const MARKS = ['DUMMY', '임시문구', '테스트파일', '내 폴더', '연습 영상', '내 영상', '90210777', '.mov', 'tester'];
const clean = (label, ...texts) => { for (const t of texts) for (const m of MARKS) expect(t, label + ' 에 "' + m + '" 이 들어 있다:\n' + t).not.toContain(m); };

test('1순위: 가짜 오류(파일 이름·빈칸 있는 경로·숫자 표식)를 세 곳에서 내도, 복사하는 진단 글·글 상자·화면 글에 그 문장이 한 번도 실리지 않는다(성공·실패·취소·영상 교체)', async ({ page, context }) => {
  const lab = await context.newPage(), a = await source(lab, 'p720-30'), b = await source(lab, 'p1080-vfr');
  await faulty(page);
  await page.bringToFront(); await openInApp(page, a);
  // ① 바로 풀기 확인(직접 디코드)에서 오류 → 넘기기로 바꿔 성공한다(대체 경로)
  await page.evaluate(m => { window.__boom = { where: 'direct', msg: m }; }, MSG[0]);
  const r1 = await saveFromApp(page, path.join(OUT, 'priv-1.mp4'), { speed: '0.5', quality: 'normal' });
  expect(r1.error, r1.error).toBeUndefined();
  expect(await page.evaluate(() => window.__boomHit), '가짜 오류가 실제로 났다').toBeGreaterThan(0);
  expect(r1.saved.path).toContain('넘기기');
  let d = await diag(page);
  clean('① 성공한 뒤', d.t, d.box, d.screen, await page.locator('#saveI').textContent());
  expect(d.t, d.t).toContain('] 파일을 만들어 내려받기 요청함'); expect(d.t, d.t).toContain('바로 풀기 못 씀(바로 풀기를 확인하는 중에 오류)');
  // ② 인코더를 시작할 때 오류 → 실패
  await countDownloads(page);
  await page.evaluate(m => { window.__boom = { where: 'start', msg: m }; window.__boomHit = 0; }, MSG[1]);
  const r2 = await saveFromApp(page, path.join(OUT, 'priv-2.mp4'), { speed: '0.5', quality: 'normal' });
  expect(r2.error, '저장이 실패해야 한다').toBeDefined(); expect(await page.evaluate(() => window.__boomHit)).toBeGreaterThan(0);
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  d = await diag(page);
  clean('② 인코더 시작 실패', d.t, d.box, d.screen);
  expect(d.t, d.t).toContain('실패'); expect(d.t, d.t).toContain('오류 코드 e_enc_start'); expect(d.screen).toContain('오류 코드 e_enc_start');
  expect(await page.evaluate(() => [window.__dl, window.__saved, window.__saveFail])).toEqual([0, null, 'e_enc_start']);
  // ③ 파일로 묶을 때 오류 → 실패
  await page.evaluate(m => { window.__boom = { where: 'finalize', msg: m }; window.__boomHit = 0; }, MSG[2]);
  const r3 = await saveFromApp(page, path.join(OUT, 'priv-3.mp4'), { speed: '0.5', quality: 'normal' });
  expect(r3.error).toBeDefined(); expect(await page.evaluate(() => window.__boomHit)).toBeGreaterThan(0);
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  d = await diag(page);
  expect(d.t, d.t).toContain('오류 코드 e_finalize');
  expect(await page.evaluate(() => [window.__dl, window.__saved, window.__saveFail])).toEqual([0, null, 'e_finalize']);
  clean('③ 묶기 실패', d.t, d.box, d.screen);
  // 복사가 막힌 브라우저: 직접 골라 복사하는 글 상자
  await page.evaluate(m => { navigator.clipboard.writeText = () => Promise.reject(new Error(m)); }, MSG[0]);
  await page.locator('#saveD').click();
  await expect(page.locator('#saveDT')).toBeVisible();
  clean('글 상자', await page.locator('#saveDT').inputValue(), await page.locator('#saveD').textContent());
  // ④ 취소
  await page.evaluate(() => { window.__boom = null; });
  await page.locator('#saveSp').selectOption('0.25');
  await page.locator('#saveGo').click(); await expect(page.locator('#saveGo')).toHaveText('저장 취소');
  await page.waitForTimeout(600); await page.locator('#saveGo').click();
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  d = await diag(page);
  expect(d.t, d.t).toContain('취소함'); clean('④ 취소', d.t, d.box, d.screen);
  // ⑤ 다른 영상으로 바꾼 뒤
  await reopen(page, b);
  d = await diag(page);
  expect(d.t, d.t).toContain('아직 저장하지 않음'); expect(d.t, d.t).not.toContain('오류 코드');
  clean('⑤ 영상 교체 뒤', d.t, d.box, d.screen);
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'priv-diag-last.txt'), d.t);
});

// ── 2순위: 장면을 확인할 수 없으면 내려 주지 않는다 ───────────────────────────────────────
// 없음: 장면 알림 기능 자체가 없는 브라우저.  무응답: 기능은 있지만 저장용 영상 요소에는 알림이 한 번도 오지 않는 브라우저.
const noFrames = (page, kind) => page.addInitScript(kind => {
  const P = HTMLVideoElement.prototype;
  if (kind === '없음') delete P.requestVideoFrameCallback;
  else { const o = P.requestVideoFrameCallback; P.requestVideoFrameCallback = function(cb){ return this.id ? o.call(this, cb) : 0; }; }   // 화면의 영상(id 있음)은 그대로, 저장용으로 따로 여는 영상만 무응답
}, kind);
for (const [kind, why] of [['없음', '장면 알림 기능 없음'], ['무응답', '장면 알림이 오지 않음']]){
  test('2순위: 장면 알림 ' + kind + ' + 넘기기밖에 못 쓰는 경우(시험용 ?save=seek) → 파일을 내려 주지 않고 이유를 알린다', async ({ page, context }) => {
    const lab = await context.newPage(), src = await source(lab, 'p720-30');
    await noFrames(page, kind);
    await page.bringToFront(); await openInApp(page, src, '?save=seek');
    await countDownloads(page);
    const r = await saveFromApp(page, path.join(OUT, 'nofr-' + kind + '.mp4'), { speed: '0.5', quality: 'normal' });
    expect(r.error, '저장이 실패로 끝나야 한다').toBeDefined();
    await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
    expect(await page.evaluate(() => [window.__dl, window.__saved, window.__saveFail]), '내려받은 횟수·성공 기록·오류 코드').toEqual([0, null, 'verify']);
    await expect(page.locator('#saveT')).toContainText('저장하지 않았습니다'); await expect(page.locator('#saveT')).toContainText(why);
    const d = await diag(page);
    expect(d.t, d.t).toContain('실패'); expect(d.t, d.t).toContain('오류 코드 verify'); expect(d.t, d.t).not.toContain('] 파일을 만들어 내려받기 요청함'); expect(d.t, d.t).toContain('인코더에 넣음 0');
    fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'nofr-' + kind + '-diag.txt'), d.t);
  });
}
// 폰처럼(손가락 화면) 여는 창. 폰에서는 평소 넘기기로 저장한다.
async function phonePage(browser){
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 915 }, locale: 'ko-KR' });
  return { ctx, page: await ctx.newPage(), lab: await ctx.newPage() };
}
test('2순위: 폰처럼 열었을 때(평소) 넘기기로 저장되고 장면이 모두 확인된다(기존 동작 유지)', async ({ browser }) => {
  const { ctx, page, lab } = await phonePage(browser);
  try{
    const src = await source(lab, 'p720-30'), S = await inspect(lab, src);
    await page.bringToFront(); await openInApp(page, src);
    expect(await page.evaluate(() => matchMedia('(pointer:coarse)').matches), '손가락 화면으로 열렸다').toBe(true);
    const f = path.join(OUT, 'phone-seek.mp4'), r = await saveFromApp(page, f, { speed: '0.5', quality: 'normal' });
    expect(r.error, r.error).toBeUndefined();
    expect(r.saved.path).toContain('넘기기'); expect(r.saved.verify).toBe('시각 일치'); expect(r.saved.verified).toBe(S.frames.length);
    await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
    expect(R.frames.length).toBe(S.frames.length); expect([s.firstCode, s.lastCode]).toEqual([0, S.frames.length - 1]);
    expect(s.blended + s.unreadable + s.backwards + s.skipped + s.repeated).toBe(0);
  }finally{ await ctx.close(); }
});
for (const kind of ['없음', '무응답']){
  test('2순위: 폰처럼 열었고 장면 알림 ' + kind + ' → 넘기기는 한 장도 넣지 않고 버리고, 바로 풀기(마지막 수단)로 저장한다. 장면은 원본과 정확히 같다', async ({ browser }) => {
    const { ctx, page, lab } = await phonePage(browser);
    try{
      const src = await source(lab, 'p720-30'), S = await inspect(lab, src);
      await noFrames(page, kind);
      await page.bringToFront(); await openInApp(page, src);
      await expect.poll(() => page.evaluate(() => [matchMedia('(pointer:coarse)').matches, window.__savePlan ? window.__savePlan.direct : null]), { message: '손가락 화면, 처음 안내는 넘기기' }).toEqual([true, false]);   // 안내는 분석 뒤 조금 있다 채워진다 → 기다려서 본다
      await countDownloads(page);
      const f = path.join(OUT, 'phone-last-' + kind + '.mp4'), r = await saveFromApp(page, f, { speed: '0.5', quality: 'normal' });
      expect(r.error, r.error).toBeUndefined();
      expect(await page.evaluate(() => window.__dl)).toBe(1);
      expect([r.saved.path, r.saved.how, r.saved.tries]).toEqual(['바로 풀기', 'last', 2]);
      expect(r.text).toContain('다른 방식(바로 풀기)으로 저장했습니다');
      const d = await diag(page);
      expect(d.t, d.t).toMatch(/시도 1: 넘기기.*인코더에 넣음 0 .*결과 버림/); expect(d.t, d.t).toMatch(/시도 2: 바로 풀기 \(넘기기로는 장면을 확인하지 못해 바로 풀기로 다시 함\).*결과 성공/);
      await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
      expect(R.frames.length, '장면 수 = 원본 장면 수').toBe(S.frames.length); expect([s.firstCode, s.lastCode]).toEqual([0, S.frames.length - 1]);
      expect(s.blended + s.unreadable + s.backwards + s.skipped + s.repeated).toBe(0);
      // 저장 전 안내도 그 뒤로는 바로 풀기 기준이다(안내와 실제가 어긋나지 않게)
      await page.bringToFront();
      await expect.poll(() => page.evaluate(() => window.__savePlan && window.__savePlan.direct)).toBe(true);
    }finally{ await ctx.close(); }
  });
}

// ── 3순위: 분석이 고른 구간 밖의 장면을 보지 않는다 ───────────────────────────────────────
test('3순위: 3초 영상에서 0~2.004초만 고르면(끝 슬라이더 668/1000), 미리 분석이 2.004초 뒤를 보지 않고, 저장은 가운데가 구간 안인 60장이다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-30');
  await page.addInitScript(() => {
    window.__seeks = []; const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get(){ return d.get.call(this); }, set(v){ if (this.id === 'vid' && window.__rec) window.__seeks.push(v); d.set.call(this, v); } });
  });
  await page.bringToFront();
  await page.goto(BASE + APP);
  await page.locator('#file').setInputFiles(src);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 });
  await page.locator('#tb').evaluate(el => { el.value = '668'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => { window.__rec = true; });
  await page.locator('#go').click();
  await page.locator('#saveC').waitFor({ state: 'visible', timeout: 30 * 60_000 });
  await page.waitForFunction(() => window.__savePlan && window.__savePlan.real > 0);
  const seeks = await page.evaluate(() => window.__seeks), max = Math.max(...seeks);
  expect(seeks.length, '분석하며 넘긴 횟수').toBeGreaterThan(60);
  expect(max, '분석 중 가장 늦게 본 시각(고른 끝은 2.004초)').toBeLessThanOrEqual(2.004 + 1e-6);
  expect(await page.evaluate(() => [window.__savePlan.a, +window.__savePlan.b.toFixed(3)])).toEqual([0, 2.004]);
  const f = path.join(OUT, 'cut-2004.mp4'), r = await saveFromApp(page, f, { speed: '0.5', quality: 'normal' });
  expect(r.error, r.error).toBeUndefined();
  await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
  expect(R.frames.length, '가운데가 2.004초 앞인 원본 장면 0~59').toBe(60); expect([s.firstCode, s.lastCode]).toEqual([0, 59]);
});

// ── 3순위: 저장 파일의 "그림"으로 영상과 관절의 시각을 대조한다 ─────────────────────────────
// 방법: 분석 결과 자리에 "시각 t 에서 가로 위치가 X(t) 인 가짜 관절"을 넣는다(X 는 1.5초까지 오른쪽으로, 그 뒤 왼쪽으로 일정한 속도).
//   저장한 MP4 의 장면마다 ① 번호 무늬로 원본 몇 번 장면인지 읽고 ② 원본의 같은 장면과 다른 점(= 그려진 선)의 가로 가운데를 잰다.
//   그 위치가 "그 원본 장면이 화면에 보이는 시간의 가운데"의 X 와 같아야 한다. 앱이 남긴 기록(__saveLog)은 쓰지 않는다.
//   선 뭉치의 가운데와 관절 평균의 차이(상수)는 오른쪽으로 갈 때와 왼쪽으로 갈 때 같은 쪽으로 나타나고, 시각이 밀리면 반대쪽으로 나타나므로 둘을 가를 수 있다.
// 허용 값: 처음에는 장면마다 4ms 로 잡았으나, 이 재는 방법 자체의 흔들림이 그보다 컸다(2026-12-16: 고치기 전후 코드가 같은 계산을 하는 "30fps 고른 간격"에서도 두 코드 모두 가장 큰 차이 7.11ms, 평균 0.97ms.
//   선 뭉치의 가운데를 그림에서 읽는 것이라 압축·배경에 따라 몇 ms 흔들린다). 그래서 장면마다 12ms, 평균 3ms 로 정했다. 이 값으로도 고치기 전 코드는 걸린다(들쭉날쭉한 영상: 가장 큰 차이 19.8ms, 평균 -7.3ms).
//   즉 이 검사가 잡아낼 수 있는 어긋남은 "장면 하나 12ms 이상 또는 전체 평균 3ms 이상"이다. 그보다 작은 어긋남은 이 검사로 알 수 없다.
const V = 0.4, TM = 1.5, TOL = 0.012, TOL_MEAN = 0.003;     // V: 1초에 화면 폭의 0.4배
async function poseSync(page, lab, src, query, out){
  const S = await inspect(lab, src);
  await page.bringToFront(); await openInApp(page, src, query);
  await setOverlays(page, false); await page.locator('#tBody').evaluate(el => { if (!el.checked) el.click(); });
  const inj = await page.evaluate(({ V, TM }) => {
    const P = window.__preObj, aw = window.__acv.width, ah = window.__acv.height, step = 1/30;
    const X = t => aw*(0.2 + V*(t < TM ? t : 2*TM - t));
    const shape = (cx, cy) => Array.from({ length: 33 }, (_, i) => ({ x: cx + ((i*7) % 11 - 5)*aw*0.006, y: cy + ((i*5) % 13 - 6)*ah*0.006, v: 1 }));
    for (let i = 0; i < P.n; i++){ const t = i === P.n - 1 && typeof P.tl === 'number' ? P.tl : P.a + (i + 0.5)*step; P.T[i] = { lm: shape(X(t), ah*0.5), gaze: null }; }
    P.tid.fill(0);
    return { aw, n: P.n };
  }, { V, TM });
  const r = await saveFromApp(page, out, { speed: '0.5', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  await lab.bringToFront();
  const O = await overlayX(lab, out, src), s = O.W / inj.aw, X = t => inj.aw*(0.2 + V*(t < TM ? t : 2*TM - t))*s, dur = S.info.duration;
  // shift: 기대 시각을 일부러 밀어 본다(검사가 어긋남을 잡아내는지 보려고)
  const judge = (shift = 0) => {
    const rows = O.frames.filter(f => f.cx !== null && f.code >= 0).map(f => { const g = S.frames[f.code], t = g.t + g.d/2 + shift; return { code: f.code, t, dx: f.cx - X(t), d: g.d }; })
      .filter(x => (x.t > 0.12 && x.t < TM - 0.12) || (x.t > TM + 0.12 && x.t < dur - 0.12));
    const m = a => a.reduce((p, c) => p + c, 0)/a.length, up = rows.filter(x => x.t < TM), dn = rows.filter(x => x.t > TM);
    const bias = (m(up.map(x => x.dx)) + m(dn.map(x => x.dx)))/2, k = V*inj.aw*s;
    const errs = rows.map(x => ({ code: x.code, d: x.d, e: (x.dx - bias)/k*(x.t < TM ? 1 : -1) }));
    return { n: rows.length, max: Math.max(...errs.map(x => Math.abs(x.e))), mean: m(errs.map(x => x.e)), worst: errs.sort((p, q) => Math.abs(q.e) - Math.abs(p.e)).slice(0, 3).map(x => [x.code, +x.d.toFixed(4), +(x.e*1000).toFixed(1)]) };
  };
  return { judge, path: r.saved.path, direct: r.saved.direct, grid: r.saved.grid, frames: O.frames.length, src: S.frames.length };
}
// 5차: 경로 이름 전체와 최종 저장 방식(direct·grid)을 함께 확인한다(예전에는 '넘기기'까지만 봐서 두 넘기기 방식이 뒤바뀌어도 통과했다)
for (const [name, query, label, direct, grid] of [['p1080-vfr', '', '바로 풀기', true, false], ['p1080-vfr', '?save=seek', '넘기기(시각표)', false, false], ['p720-30', '?save=grid', '넘기기(고른 간격)', false, true]]){
  test('3순위: 저장 파일의 그림에서 읽은 관절 위치가 그 장면이 보이는 시간의 가운데와 맞는다 — ' + label + ' · ' + name, async ({ page, context }) => {
    const lab = await context.newPage(), src = await source(lab, name);
    const R = await poseSync(page, lab, src, query, path.join(OUT, 'pose-' + name + '-' + (query.slice(6) || 'direct') + '.mp4'));
    const j = R.judge(), late = R.judge(1/30), early = R.judge(-1/30);
    console.log('  관절 시각 [' + label + ' · ' + name + '] 경로 ' + R.path + ' · 잰 장면 ' + j.n + '/' + R.frames + ' · 가장 큰 차이 ' + (j.max*1000).toFixed(2) + 'ms · 평균 ' + (j.mean*1000).toFixed(2) + 'ms · 큰 순서 [원본 번호, 장면 길이, 차이ms] ' + JSON.stringify(j.worst) + ' · 한 칸(33ms) 밀어 보면 ' + (late.max*1000).toFixed(1) + 'ms / ' + (early.max*1000).toFixed(1) + 'ms');
    expect([R.path, R.direct, R.grid], '경로 이름 · 바로 풀기인가 · 고른 간격인가').toEqual([label, direct, grid]); expect(R.frames).toBe(R.src);
    expect(j.n, '잰 장면 수').toBeGreaterThan(R.src*0.7);
    expect(j.max, '관절 시각 차이(초). 큰 순서: ' + JSON.stringify(j.worst)).toBeLessThan(TOL); expect(Math.abs(j.mean), '관절 시각 차이의 평균(초)').toBeLessThan(TOL_MEAN);
    // 검사 자체의 확인: 관절 시각이 한 칸(1/30초) 밀린 것으로 보면 반드시 걸려야 한다
    expect(late.max, '한 칸 늦은 것으로 보면 걸려야 한다').toBeGreaterThan(0.025); expect(early.max, '한 칸 이른 것으로 보면 걸려야 한다').toBeGreaterThan(0.025);
  });
}
