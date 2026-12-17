// 저장 화질 검사. 장면마다 번호 무늬를 넣은 시험 영상을 만들어 앱으로 저장한 뒤, 저장본의 장면을 하나씩 풀어 확인한다.
//   - 저장 크기와 fps 가 원본을 따르는가
//   - 원본 장면이 빠지거나, 순서가 바뀌거나, 앞뒤가 섞이지 않았는가
//   - 길이(속도)가 맞는가
// 실제 영상이 필요하다(사람이 타는 장면, H.264). 영상은 저장소에 넣지 않는다.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npm run test:video
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, compare, openInApp, saveFromApp, setOverlays, pickSpeed } from './video-lab.mjs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;
const GEN = path.resolve('measurements/gen'), OUT = path.resolve('measurements/out-spec');
const CASES = {
  'p720-30':   { w: 720,  h: 1280, fps: 30, dur: 3 },
  'p1080-24':  { w: 1080, h: 1920, fps: 24, dur: 3 },
  'p1080-30':  { w: 1080, h: 1920, fps: 30, dur: 3 },
  'p1080-60':  { w: 1080, h: 1920, fps: 60, dur: 3 },
  'p1080-rot': { w: 1080, h: 1920, fps: 30, dur: 3, rot: 90 },     // 폰이 눕혀 저장하고 '세워서 보여 주라'고 적어 둔 영상
  'p1080-vfr': { w: 1080, h: 1920, fps: 30, dur: 3, vfr: true },   // 장면 간격이 들쭉날쭉한 영상
  'l1080-30':  { w: 1920, h: 1080, fps: 30, dur: 3 },              // 가로 영상
  'p4k-30':    { w: 2160, h: 3840, fps: 30, dur: 3 },
};
// 2차 교차 검토: 120fps 원본, 첫 장면 시각이 0 이 아님(+0.005초). CASES 에 넣지 않고 아래에서 따로 검사한다.
const SLOW = { 'p720-120-off': { w: 720, h: 1280, fps: 120, dur: 2, t0: 0.005 }, 'p720-90': { w: 720, h: 1280, fps: 90, dur: 2 } };
async function source(page, name){
  const f = path.join(GEN, 'spec-' + name + '.mp4');
  if (!fs.existsSync(f)) await makeVideo(page, VIDEO, f, CASES[name] || SLOW[name]);
  return f;
}
// 저장본의 장면이 '원본 장면을 차례대로, 정해진 횟수만큼'인지 확인한다
function checkFrames(r, { reps, srcFrames }){
  const s = summarize(r), codes = r.frames.map(f => f.code);
  expect(s.blended, '앞뒤 장면이 섞인 장면').toBe(0);
  expect(s.unreadable, '번호를 읽을 수 없는 장면').toBe(0);
  expect(s.backwards, '순서가 거꾸로 간 장면').toBe(0);
  expect(s.skipped, '빠진 원본 장면').toBe(0);
  const count = new Map(); for (const c of codes) count.set(c, (count.get(c) || 0) + 1);
  // 3차 검토(2026-12-16): 예전에는 '원본 장면 수 − 2 이상'이면 통과시켰다(처음·끝 한 장면은 빠져도 된다고 봤다).
  // 구간 전체를 저장하는 시험이므로 원본 장면이 하나도 빠지면 안 된다 → 정확히 같은 수여야 한다.
  expect(count.size, '저장된 원본 장면 수').toBe(srcFrames);
  expect([s.firstCode, s.lastCode], '첫·마지막 원본 장면 번호').toEqual([0, srcFrames - 1]);
  if (reps) for (const [c, n] of count) expect(n, '장면 ' + c + ' 의 반복 횟수').toBe(reps);
  return s;
}
test.describe.configure({ mode: 'serial' });
test.skip(!VIDEO || !fs.existsSync(VIDEO || ''), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');

for (const [name, c] of Object.entries(CASES)){
  test('저장 화질: ' + name + ' → 원본 크기·fps 를 지키고 장면이 빠지거나 섞이지 않는다', async ({ page, context }) => {
    const lab = await context.newPage();
    const src = await source(lab, name), S = summarize(await inspect(lab, src));
    await page.bringToFront();
    await openInApp(page, src);
    const long = Math.max(c.w, c.h), k = Math.min(1, 1920 / long);          // 고화질(기본): 긴 변 1920 까지
    const W = Math.round(c.w * k) & ~1, H = Math.round(c.h * k) & ~1;
    // 저장 전 안내에 원본과 저장 크기가 나온다
    await expect(page.locator('#saveI')).toContainText('원본 ' + c.w + '×' + c.h);
    await expect(page.locator('#saveI')).toContainText('저장 ' + W + '×' + H);
    // 원래 속도
    const f1 = path.join(OUT, name + '-x1.mp4'), r1 = await saveFromApp(page, f1, { speed: '1', quality: 'high' });
    expect(r1.error, r1.error).toBeUndefined();
    await lab.bringToFront();
    const a = await inspect(lab, f1), s1 = checkFrames(a, { reps: c.vfr ? 0 : 1, srcFrames: S.frames });
    expect([s1.width, s1.height]).toEqual([W, H]);
    expect(Math.abs(s1.seconds - S.seconds)).toBeLessThan(0.12);
    if (!c.vfr) expect(Math.abs(s1.avgFps - c.fps)).toBeLessThan(0.6);       // 30fps 는 30fps 로, 60fps 는 60fps 로, 24fps 는 24fps 로
    expect(s1.audioTracks).toBe(0);
    // 0.5배: 같은 원본 장면을 그만큼 오래 보여 준다(섞지도, 같은 장면을 두 번 넣지도 않는다). 길이는 두 배, fps 는 절반.
    // 3차 검토(2026-12-16) 기대값 변경: 예전에는 30fps 이하 원본의 0.5배를 '장면마다 2번씩 넣어 24fps 이상'으로 기대했다(reps 2, avgFps ≥ 23.5).
    //   같은 장면을 복제해 fps 를 올리는 것을 금지했으므로, 이제 모든 원본에서 '장면마다 1번, fps = 원본의 절반'이 맞는 값이다.
    await page.bringToFront();
    const f2 = path.join(OUT, name + '-x05.mp4'), r2 = await saveFromApp(page, f2, { speed: '0.5', quality: 'high' });
    expect(r2.error, r2.error).toBeUndefined();
    await lab.bringToFront();
    const b = await inspect(lab, f2), s2 = checkFrames(b, { reps: 1, srcFrames: S.frames });
    expect(s2.repeated, '같은 장면을 되풀이해 넣은 수').toBe(0);
    expect(Math.abs(s2.seconds - S.seconds * 2)).toBeLessThan(0.1);
    if (!c.vfr) expect(Math.abs(s2.avgFps - c.fps / 2), '0.5배 fps = 원본의 절반').toBeLessThan(0.3);
    expect(r2.saved.real, '기록한 장면 수 = 원본 장면 수').toBe(S.frames);
    expect([s2.width, s2.height]).toEqual([W, H]);
    expect(await page.evaluate(() => window.__serr || null)).toBeNull();
  });
}

test('화질 선택: 일반은 작고 가볍게, 최고는 원본 크기 그대로(4K)', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p4k-30');
  await page.bringToFront(); await openInApp(page, src);
  const out = {};
  for (const q of ['normal', 'high', 'max']){
    await page.bringToFront();
    const f = path.join(OUT, 'p4k-30-' + q + '.mp4'), r = await saveFromApp(page, f, { speed: '1', quality: q });
    expect(r.error, r.error).toBeUndefined();
    await lab.bringToFront(); out[q] = summarize(await inspect(lab, f)); out[q].text = r.text;
  }
  expect([out.normal.width, out.normal.height]).toEqual([720, 1280]);
  expect([out.high.width, out.high.height]).toEqual([1080, 1920]);
  // 이 컴퓨터의 인코더가 4K 를 못 만들면 낮춰 저장하고 그 사실을 알려야 한다
  if (out.max.width === 2160) expect(out.max.height).toBe(3840); else expect(out.max.text).toContain('지원하지 않아');
  expect(out.normal.sizeMB).toBeLessThan(out.high.sizeMB);
  expect(out.high.sizeMB).toBeLessThan(out.max.sizeMB);
  for (const q of ['normal', 'high', 'max']) expect(out[q].blended + out[q].skipped + out[q].backwards).toBe(0);
});

test('60fps 원본을 일반 화질로 저장하면 30fps 로 걸러 내고, 고화질은 60fps 를 지킨다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-60');
  await page.bringToFront(); await openInApp(page, src);
  const f = path.join(OUT, 'p1080-60-normal.mp4'), r = await saveFromApp(page, f, { speed: '1', quality: 'normal' });
  expect(r.error, r.error).toBeUndefined();
  await lab.bringToFront(); const s = summarize(await inspect(lab, f));
  expect(Math.abs(s.avgFps - 30)).toBeLessThan(0.6);
  expect([s.width, s.height]).toEqual([720, 1280]);
  expect(s.blended + s.backwards + s.repeated).toBe(0);
});

test('예전 방식(영상 요소로 한 장면씩 넘기기)으로 저장해도 장면이 빠지거나 섞이지 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-24'), S = summarize(await inspect(lab, src));
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  const f = path.join(OUT, 'p1080-24-seek.mp4'), r = await saveFromApp(page, f, { speed: '1', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  expect(r.saved.direct).toBe(false);
  await lab.bringToFront();
  const s = checkFrames(await inspect(lab, f), { reps: 1, srcFrames: S.frames });
  expect(Math.abs(s.avgFps - 24)).toBeLessThan(0.6);
});

test('저장을 취소할 수 있고, 취소한 뒤 다시 저장된다. 표시를 끄면 선 없이 저장된다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-30');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');     // 느린 방식이라 취소할 틈이 있다
  await page.locator('#saveSp').selectOption('0.25');
  await page.locator('#saveGo').click();
  await expect(page.locator('#saveGo')).toHaveText('저장 취소');
  await expect(page.locator('#saveT')).toContainText('만드는 중');
  await page.locator('#saveGo').click();
  await expect(page.locator('#saveT')).toContainText('취소했습니다', { timeout: 30_000 });
  await expect(page.locator('#saveGo')).toHaveText('영상 저장');
  expect(await page.evaluate(() => window.__serr || null)).toBeNull();
  await setOverlays(page, false);
  const f = path.join(OUT, 'p1080-30-after-cancel.mp4'), r = await saveFromApp(page, f, { speed: '1', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  await lab.bringToFront(); const s = summarize(await inspect(lab, f));
  expect(s.blended + s.skipped + s.backwards).toBe(0);
});

// ---- 2026-12-15 교차 검토 ----
test('파일로 묶는 중에 [저장 취소]를 누르면 파일을 내려받지 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-30');
  await page.bringToFront(); await openInApp(page, src, '');
  await page.evaluate(() => {
    window.__dl = 0; const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); };
    const el = document.getElementById('saveT');   // "파일로 묶는 중" 글이 뜨는 바로 그때 취소를 누른다
    new MutationObserver(() => { if (/파일로 묶는 중/.test(el.textContent) && !window.__lateCancel){ window.__lateCancel = true; document.getElementById('saveGo').click(); } }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await pickSpeed(page, '1');
  await page.locator('#saveGo').click();
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 120_000 });
  expect(await page.evaluate(() => window.__lateCancel), '묶는 단계에서 취소를 눌렀는가').toBe(true);
  expect(await page.evaluate(() => window.__dl), '취소했는데 내려받은 횟수').toBe(0);
  await expect(page.locator('#saveT')).toContainText('취소했습니다');
  expect(await page.evaluate(() => window.__serr || null)).toBeNull();
});
test('저장 전 안내(크기·fps)와 실제 저장 결과가 같다: 바로 풀기와 넘기기 둘 다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-60');
  for (const q of ['', '?save=seek']){
    await page.bringToFront(); await openInApp(page, src, q);
    await pickSpeed(page, '1'); await page.locator('#saveQ').selectOption('high');
    await expect.poll(() => page.evaluate(() => window.__savePlan && window.__savePlan.fps)).toBeGreaterThan(0);
    const shown = await page.evaluate(() => window.__savePlan), text = await page.locator('#saveI').innerText();
    const r = await saveFromApp(page, path.join(OUT, 'p1080-60-shown' + (q ? '-seek' : '') + '.mp4'), { speed: '1', quality: 'high' });
    expect(r.error, r.error).toBeUndefined();
    expect([r.saved.w, r.saved.h, Math.round(r.saved.fps)], text).toEqual([shown.W, shown.H, Math.round(shown.fps)]);
    expect(r.saved.real, '안내한 장면 수와 실제 저장한 장면 수').toBe(shown.real);
  }
});

// ---- 2026-12-15 2차 교차 검토: 슬로모션 저장을 실제 MP4 로 만들어 다시 풀어서 검사한다 ----
// 완성된 파일의 장면을 하나씩 풀어 번호 무늬를 읽는다(앱 안의 숫자끼리 견주지 않는다).
//   step: 이웃한 저장 장면의 원본 번호 차이(1 = 원본 장면을 모두 씀, 2 = 두 장면에 하나)
function decoded(r){
  const f = r.frames, steps = [], gaps = [];
  for (let i = 1; i < f.length; i++){ steps.push(f[i].code - f[i-1].code); gaps.push(f[i].t - f[i-1].t); }
  const cnt = a => { const m = {}; for (const x of a) m[x] = (m[x] || 0) + 1; return m; };
  return { n: f.length, steps: cnt(steps), gapMin: Math.min(...gaps), gapMax: Math.max(...gaps), bad: f.filter(x => x.code < 0 || x.blend).length, sum: summarize(r) };
}
for (const [mode, query] of [['바로 풀기', ''], ['넘기기(시각표를 재서 맞춤)', '?save=seek'], ['넘기기(고른 간격)', '?save=grid']]){
  test('120fps 원본(첫 장면 +0.005초) ' + mode + ': 1배 120장·60fps, 0.5배 240장·60fps, 0.25배 240장·30fps (저장한 MP4 를 다시 풀어 확인)', async ({ page, context }) => {
    const lab = await context.newPage(), src = await source(lab, 'p720-120-off'), S = await inspect(lab, src);
    expect(S.info.first, '시험 영상의 첫 장면 시각').toBeGreaterThan(0.004);
    expect(S.frames.length).toBe(240);
    await page.bringToFront(); await openInApp(page, src, query);
    const log = {};
    // 3차 검토(2026-12-16): 예전에는 장면 수가 ±2장 틀려도 통과시켰다. 이제 '분석한 구간 안에 가운데가 들어 있는 원본 장면'을 직접 세어 그 수와 정확히 견준다.
    //   원본 장면은 완성 파일을 푸는 도구(lab)로 따로 읽은 것이고, 구간과 시각 차이만 앱에서 가져온다.
    await pickSpeed(page, '0.5');
    await expect.poll(() => page.evaluate(() => window.__savePlan && window.__savePlan.real)).toBeGreaterThan(0);
    const P = await page.evaluate(() => ({ a: window.__savePlan.a, b: window.__savePlan.b, off: window.__savePlan.off }));
    // 이 시험은 영상 전체를 구간으로 잡는다 → 원본 장면 240개가 모두 대상이다(구간이 처음~끝이면 양 끝 장면도 넣는 것이 규칙).
    const inSpan = S.frames;
    expect([P.a, Math.abs(P.b - 2) < 0.01], '구간이 영상 전체').toEqual([0, true]);
    log.span = { ...P, expect: inSpan.length, first: inSpan[0] && inSpan[0].code, last: inSpan.length && inSpan[inSpan.length - 1].code };
    expect(inSpan.length, '구간(' + P.a + '~' + P.b + '초, 시각 차이 ' + P.off + ') 안의 원본 장면 수').toBe(240);
    // 시각 차이는 브라우저마다 다르다(이 PC 의 Edge 는 0: 파일 시각을 그대로 쓴다. 첫 장면을 0초로 당기는 브라우저는 -0.005). 값을 정해 두지 않고 기록만 하고, 아래에서 장면·관절 시각이 맞는지를 본다.
    expect(Math.abs(P.off), '잰 시각 차이').toBeLessThan(0.0061);
    for (const [sp, n, fps, sec, step] of [['1', 120, 60, 2, 2], ['0.5', 240, 60, 4, 1], ['0.25', 240, 30, 8, 1]]){
      await page.bringToFront();
      const f = path.join(OUT, 'slow-' + (query.slice(6) || 'direct') + '-x' + sp + '.mp4'), r = await saveFromApp(page, f, { speed: sp, quality: 'max' });
      expect(r.error, r.error).toBeUndefined();
      expect(r.saved.direct, '저장 경로').toBe(query === '');
      if (query === '?save=grid') expect(r.saved.grid).toBe(true); else expect(r.saved.grid).toBe(false);
      await lab.bringToFront();
      const d = decoded(await inspect(lab, f)); log[sp] = { n: d.n, steps: d.steps, fps: d.sum.avgFps, sec: d.sum.seconds, gap: [d.gapMin, d.gapMax], mbps: d.sum.bitrateMbps, saved: r.saved };
      // 장면 수·길이·fps
      expect(d.bad, sp + '배: 섞였거나 읽을 수 없는 장면').toBe(0);
      const F = (await inspect(lab, f)).frames, codes = F.map(x => x.code);
      expect(d.n, sp + '배: 저장된 장면 수').toBe(n);
      if (step === 1){ expect([codes[0], codes[codes.length - 1]], sp + '배: 첫·마지막 원본 장면 번호').toEqual([inSpan[0].code, inSpan[inSpan.length - 1].code]); expect(new Set(codes).size, sp + '배: 겹치지 않는 장면 수').toBe(n); }
      expect(Math.abs(d.sum.seconds - sec), sp + '배: 길이').toBeLessThan(0.02);
      expect(Math.abs(F[F.length - 1].d - 1 / fps), sp + '배: 마지막 장면이 보이는 시간 ' + F[F.length - 1].d).toBeLessThan(0.001);
      // 영상과 관절의 시각: 장면마다 [파일 시각, 저장 시각, 관절을 고른 시각]을 앱이 남긴다. 관절 시각은 그 장면이 화면에 보이는 동안(화면 시각 ~ +1/120초)의 가운데여야 한다.
      //   (완성 파일의 그림에서 관절 시각을 읽어 낼 방법은 없어 앱의 기록을 본다. 한계로 보고서에 적는다.)
      const SL = await page.evaluate(() => window.__saveLog);
      expect(SL.length, sp + '배: 기록된 장면 수').toBe(n);
      // 넷째 값 = 그 장면이 화면에 올라온 시각(넘기기에서는 브라우저가 알려 준 값, 바로 풀기에서는 파일 시각 + 잰 차이)
      const lag = SL.map(([, , te, shown]) => te - shown - 1 / 240);
      if (query === '') for (const [t, , , shown] of SL) expect(Math.abs(shown - (t + P.off)), '바로 풀기: 화면 시각 = 파일 시각 + 잰 차이').toBeLessThan(0.0002);
      log['sync' + sp] = { min: Math.min(...lag), max: Math.max(...lag) };
      expect(Math.max(...lag.map(Math.abs)), sp + '배: 관절 시각이 장면 가운데에서 벗어난 정도(초)').toBeLessThan(0.003);
      for (let i = 1; i < SL.length; i++) expect(SL[i][1] - SL[i - 1][1], sp + '배: 저장 시각 간격').toBeGreaterThan(0.9 / fps);
      expect(Math.abs(d.sum.avgFps - fps), sp + '배: fps').toBeLessThan(1);
      // 움직임의 부드러움: 같은 장면 되풀이·거꾸로·건너뜀이 없고(번호 차이가 늘 같다), 장면 사이 시간이 고르다
      expect(Object.keys(d.steps), sp + '배: 원본 번호 차이 ' + JSON.stringify(d.steps)).toEqual([String(step)]);
      expect(d.gapMax - d.gapMin, sp + '배: 장면 사이 시간의 들쭉날쭉').toBeLessThan(0.0015);
      // 기록한 값 = 실제 파일
      expect(r.saved.real).toBe(d.n); expect(r.saved.misses, '원하는 장면인지 확인 못 한 수').toBe(0);
      log[sp].retries = r.saved.retries; log[sp].maxWait = r.saved.maxWait; log[sp].verify = r.saved.verify; log[sp].tries = r.saved.tries;
      expect(r.saved.verify, sp + '배: 장면 확인 방식').toBe('시각 일치');
      expect(Math.abs(r.saved.fps - d.sum.avgFps)).toBeLessThan(1);
      expect(d.sum.bitrateMbps, '실제 화질(Mbps)이 정한 값의 0.5~1.6배').toBeGreaterThan(r.saved.bitrate / 1e6 * 0.5);
      expect(d.sum.bitrateMbps).toBeLessThan(r.saved.bitrate / 1e6 * 1.6);
    }
    // 선명도: 선·고스트를 끄고 한 번 더 저장해, 저장본과 원본의 같은 번호 장면을 견준다. psnr = 원본과 얼마나 같은가, sharp = 윤곽이 얼마나 살아 있는가(저장÷원본, 흐려지면 1 아래).
    const tag = 'slow-' + (query.slice(6) || 'direct');
    await page.bringToFront(); await setOverlays(page, false);
    const fq = path.join(OUT, tag + '-plain.mp4'), rq = await saveFromApp(page, fq, { speed: '0.5', quality: 'max' });
    expect(rq.error, rq.error).toBeUndefined();
    const q = await compare(lab, fq, src, [20, 120, 200]);
    log.quality = q; fs.writeFileSync(path.join(OUT, tag + '.json'), JSON.stringify(log, null, 1));
    for (const x of q){ expect(x.psnr, '장면 ' + x.code + ' 화질(PSNR)').toBeGreaterThan(36); expect(x.sharp, '장면 ' + x.code + ' 선명도(저장÷원본)').toBeGreaterThan(0.9); }
    expect(await page.evaluate(() => window.__serr || null)).toBeNull();
  });
}
test('90fps 원본: 1배(시험용)는 60fps(세 장면에 둘), 0.5배는 원본 장면을 모두 써서 45fps, 0.25배는 180장 그대로 22.5fps', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-90');
  await page.bringToFront(); await openInApp(page, src);
  for (const [sp, fps, steps, n] of [['1', 60, ['1', '2'], 120], ['0.5', 45, ['1'], 180], ['0.25', 22.5, ['1'], 180]]){
    await page.bringToFront();
    const f = path.join(OUT, 'p720-90-x' + sp + '.mp4'), r = await saveFromApp(page, f, { speed: sp, quality: 'high' });
    expect(r.error, r.error).toBeUndefined();
    await lab.bringToFront(); const d = decoded(await inspect(lab, f));
    expect(d.bad).toBe(0); expect(Math.abs(d.sum.avgFps - fps), sp + '배 fps ' + d.sum.avgFps).toBeLessThan(1);
    expect(Object.keys(d.steps).sort(), JSON.stringify(d.steps)).toEqual(steps);
    expect(d.n, sp + '배: 저장된 장면 수').toBe(n);
  }
});
test('진단 정보: 원본·경로·배속·저장 결과가 글로 나오고, 파일 이름·관절 좌표는 들어가지 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-120-off');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  const r = await saveFromApp(page, path.join(OUT, 'diag.mp4'), { speed: '0.5', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  await page.locator('#saveD').click();
  const t = await page.evaluate(() => window.__diagText);
  for (const w of ['원본 크기: 720×1280', '원본 fps: 120', '실제로 재서 확인', '파일의 첫 장면 0.0050초', '넘기기(시각표)', '0.5배', '[저장 작업 1번] 파일을 만들어 내려받기 요청함', '60fps', '1번째로 넣은 영상']) expect(t, t).toContain(w);
  expect(t, t).toMatch(/계획 (\d+) · 인코더에 넣음 \1 · 확인 성공 \1 · 확인 실패 0 /);      // 계획한 장면을 모두 확인하고 저장했다
  expect(t).not.toContain('spec-p720'); expect(t).not.toContain('.mp4'); expect(t).not.toMatch(/[A-Za-z]:[\\/]/);
  expect(t, '좌표 같은 숫자 묶음이 없어야 한다').not.toMatch(/\[\s*-?\d+(\.\d+)?\s*,/);
});

// ---- 2026-12-16 3차 교차 검토 ----
// 같은 화면에서 다른 영상을 넣는다(주소를 새로 열지 않는다 = 감독님이 [다른 영상 넣기]를 누른 것과 같다)
async function reopen(page, file){
  await page.locator('#file').setInputFiles(file);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 });
  await page.locator('#go').click();
  // 저장 칸은 앞 영상 때문에 이미 보일 수 있다 → 새 영상의 분석이 끝나 저장 전 안내가 다시 계산될 때까지 기다린다
  await page.waitForFunction(() => window.__savePlan && window.__savePlan.real > 0, null, { timeout: 30 * 60_000 });
}
const countDownloads = page => page.evaluate(() => {
  window.__dl = 0; const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); };
});

test('저장 속도는 1배·0.5배·0.25배 셋이다. 30fps 원본: 1배는 30fps, 0.5배는 15fps, 0.25배는 7.5fps, 장면 수는 원본 그대로', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-30'), S = await inspect(lab, src);
  await page.bringToFront(); await openInApp(page, src);
  // 2026-12-17: 1배를 다시 넣었다(대표 결정. 아이폰이 슬로모션을 이미 느린 30fps 파일로 넘겨줘서, 더 느리게 하지 않고 선만 입혀 저장할 길이 필요했다). 기대값을 느슨하게 한 것이 아니라 칸이 하나 늘었고, 1배도 같은 기준(장면 수·겹침·길이)으로 검사한다.
  expect(await page.locator('#saveSp option').evaluateAll(o => o.map(x => x.value).sort())).toEqual(['0.25', '0.5', '1']);
  expect(await page.locator('#saveSp option').evaluateAll(o => o.map(x => x.textContent))).toEqual(['1배(불러온 영상 속도)', '0.5배', '0.25배']);
  for (const [sp, fps] of [['1', 30], ['0.5', 15], ['0.25', 7.5]]){
    await page.bringToFront();
    const f = path.join(OUT, 'p720-30-norepeat-x' + sp + '.mp4'), r = await saveFromApp(page, f, { speed: sp, quality: 'high' });
    expect(r.error, r.error).toBeUndefined();
    await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R), codes = R.frames.map(x => x.code);
    expect(R.frames.length, sp + '배: 장면 수 = 원본 장면 수').toBe(S.frames.length);
    expect(new Set(codes).size, sp + '배: 같은 장면을 두 번 넣지 않는다').toBe(S.frames.length);
    expect(s.blended + s.unreadable + s.backwards + s.skipped + s.repeated).toBe(0);
    expect(Math.abs(s.avgFps - fps), sp + '배 fps ' + s.avgFps).toBeLessThan(0.2);
    expect(Math.abs(s.seconds - S.info.duration / +sp), sp + '배 길이').toBeLessThan(0.05);
    expect(Math.abs(R.frames[R.frames.length - 1].d - 1 / fps), sp + '배: 마지막 장면이 보이는 시간').toBeLessThan(0.002);
    expect(Math.abs(r.saved.fps - fps)).toBeLessThan(0.2);
  }
});

test('장면 확인이 계속 틀리면 저장 파일을 내려 주지 않는다. 앞서 성공한 저장의 결과가 남아 보이지도 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-30');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  const ok = await saveFromApp(page, path.join(OUT, 'vfail-ok.mp4'), { speed: '0.5', quality: 'normal' });
  expect(ok.error, ok.error).toBeUndefined(); expect(ok.saved.job).toBe(1); expect(ok.saved.misses).toBe(0);
  // 브라우저가 "지금 보이는 장면의 시각"을 늘 0초라고 알려 주는 상황을 만든다(장면 알림은 오지만 내용이 틀림)
  await countDownloads(page);
  await page.evaluate(() => {
    const orig = HTMLVideoElement.prototype.requestVideoFrameCallback;
    HTMLVideoElement.prototype.requestVideoFrameCallback = function(cb){ return orig.call(this, (now, md) => cb(now, Object.assign({}, md, { mediaTime: 0 }))); };
  });
  const bad = await saveFromApp(page, path.join(OUT, 'vfail-bad.mp4'), { speed: '0.5', quality: 'normal' });
  // 4차: 오류는 문장이 아니라 코드로 남는다(진단 글에 오류 원문을 싣지 않으려고) → 화면 글과 코드로 확인한다. 예전 기대: bad.error(오류 문장)에 '저장하지 않았습니다'
  expect(bad.error, '저장이 실패로 끝나야 한다').toContain('verify'); expect(bad.text).toContain('저장하지 않았습니다');
  expect(await page.evaluate(() => window.__saveFail)).toBe('verify');
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  expect(await page.evaluate(() => window.__dl), '내려받은 횟수').toBe(0);
  expect(await page.evaluate(() => window.__saved), '성공 기록이 남으면 안 된다').toBeNull();
  await expect(page.locator('#saveT')).toContainText('저장하지 않았습니다');
  await page.locator('#saveD').click();
  const t = await page.evaluate(() => window.__diagText);
  expect(t, t).toContain('[저장 작업 2번] 실패'); expect(t, t).not.toContain('] 파일을 만들어 내려받기 요청함');
  expect(t, t).toMatch(/시도 1: 넘기기\(시각표\)/); expect(t, t).toMatch(/시도 2: 넘기기\(고른 간격\)/);
  expect(t, t).toMatch(/확인 실패 [1-9]/);
  fs.writeFileSync(path.join(OUT, 'vfail-diag.txt'), t);
});

test('다른 영상을 넣으면 앞 영상의 저장 결과·진단이 지워진다. 화질을 빠르게 바꿔도 마지막으로 고른 값의 안내가 남는다', async ({ page, context }) => {
  const lab = await context.newPage(), a = await source(lab, 'p720-30'), b = await source(lab, 'p4k-30');
  await page.bringToFront(); await openInApp(page, a);
  const r = await saveFromApp(page, path.join(OUT, 'swap-a.mp4'), { speed: '0.5', quality: 'normal' });
  expect(r.error, r.error).toBeUndefined();
  expect(await page.evaluate(() => window.__saved && window.__saved.job)).toBe(1);
  await reopen(page, b);
  expect(await page.evaluate(() => [window.__saved, window.__job]), '앞 영상의 저장 기록').toEqual([null, null]);
  await page.locator('#saveD').click();
  const t = await page.evaluate(() => window.__diagText);
  expect(t, t).toContain('2번째로 넣은 영상'); expect(t, t).toContain('아직 저장하지 않음'); expect(t, t).toContain('원본 크기: 2160×3840');
  expect(t, t).not.toContain('성공'); expect(t, t).not.toContain('내려받기 요청함'); expect(t, t).not.toContain('720×1280 · 장면');
  // 화질을 잇달아 바꾼다: 늦게 끝난 앞 계산이 마지막 안내를 덮으면 안 된다
  for (let n = 0; n < 5; n++){
    await page.evaluate(() => { const q = document.getElementById('saveQ'); for (const v of ['max', 'normal', 'max', 'normal', 'high']){ q.value = v; q.dispatchEvent(new Event('change')); } });
    await expect.poll(() => page.evaluate(() => window.__savePlan && window.__savePlan.q)).toBe('high');
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => [window.__savePlan.q, window.__savePlan.W, window.__savePlan.H]), n + '번째').toEqual(['high', 1080, 1920]);
    await expect(page.locator('#saveI')).toContainText('저장 1080×1920');
  }
});

test('저장을 막 시작했을 때 다른 영상을 넣어도 오류 없이 멈추고, 새 영상으로 다시 저장된다', async ({ page, context }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const lab = await context.newPage(), a = await source(lab, 'p1080-30'), b = await source(lab, 'p720-30'), SB = await inspect(lab, b);
  for (const q of ['', '?save=seek']){
    await page.bringToFront(); await openInApp(page, a, q);
    await countDownloads(page);
    await page.locator('#saveGo').click();                  // 인코더를 준비하는 사이에
    await page.locator('#file').setInputFiles(b);           // 영상을 바꾼다
    await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 });
    await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
    await page.locator('#go').click();
    await page.waitForFunction(() => window.__savePlan && window.__savePlan.real > 0, null, { timeout: 30 * 60_000 });
    expect(await page.evaluate(() => window.__dl), q + ' 앞 영상의 저장 파일이 내려오면 안 된다').toBe(0);
    expect(await page.evaluate(() => window.__saved)).toBeNull();
    const f = path.join(OUT, 'swap-during' + (q ? '-seek' : '') + '.mp4'), r = await saveFromApp(page, f, { speed: '0.5', quality: 'normal' });
    expect(r.error, r.error).toBeUndefined();
    await lab.bringToFront(); const R = await inspect(lab, f);
    expect(R.frames.length, q + ' 새 영상의 장면 수').toBe(SB.frames.length);
    expect([R.info.width, R.info.height]).toEqual([720, 1280]);
  }
  expect(errors).toEqual([]);
});

test('저장하는 동안에는 재생·표시 옵션·고치기를 손가락으로도 키보드로도 바꿀 수 없다. 끝나면 풀린다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p1080-30');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  const state = () => page.evaluate(() => ['tBody', 'tGaze', 'tGhost', 'tSmooth'].map(id => document.getElementById(id).checked));
  const before = await state();
  await page.locator('#saveSp').selectOption('0.25');
  // (6차) 예전에는 누른 뒤 5초 안에 '만드는 중' 글이 뜨기를 기다렸다. 저장 도구를 받는 시간(인터넷)에 따라 그 글이 늦게 떠서, 잠금과 상관없이 실패한 적이 있다.
  //   지금은 시험용 문(window.__saveGate)으로 "첫 장면을 넣기 직전"에 저장을 세워 두고 잠금을 본다. 글이 뜨는 시각에 기대지 않는다. 그 전에 저장이 실패하면 바로 실패로 끝낸다.
  await page.evaluate(() => {
    window.__saveGate = new Promise(r => { window.__openGate = r; });
    const t0 = performance.now(), seen = window.__stageLog = [];
    const id = setInterval(() => { const j = window.__job, s = j && (window.__atGate ? 'gate' : j.stage); if (s && (!seen.length || seen.at(-1)[0] !== s)) seen.push([s, Math.round(performance.now() - t0)]); if (window.__atGate || (j && j.state !== 'run')) clearInterval(id); }, 20);
  });
  const locked = () => page.evaluate(() => [...document.querySelectorAll('#wrap,#ctl,.side .card:not(.savec),#retrim,#other')].map(e => e.inert));
  await page.locator('#saveGo').click();
  expect(await locked(), '누르자마자 잠긴다(저장 도구를 불러오는 동안에도)').not.toContain(false);
  await page.waitForFunction(() => window.__atGate || window.__serr || (window.__job && window.__job.state !== 'run'), null, { timeout: 120_000 });
  const gate = await page.evaluate(() => ({ at: !!window.__atGate, serr: window.__serr || null, state: window.__job.state, log: window.__stageLog }));
  console.log('  저장 단계별 도달 시각(ms): ' + JSON.stringify(gate.log));
  expect([gate.at, gate.serr, gate.state], '첫 장면을 넣기 직전에 서 있다 · 오류 없음 · 진행 중').toEqual([true, null, 'run']);
  expect(await locked(), '잠긴 곳').not.toContain(false);
  for (const id of ['tBody', 'tGhost']) await page.locator('#' + id).click({ force: true, timeout: 500 }).catch(() => {});
  // 키보드: 초점을 화면 밖(body)에 두고 누른다. Tab 으로 [저장 취소] 단추에 가서 Enter 를 누르면 취소되는 것은 정상이라, 그 조합은 여기서 누르지 않는다.
  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  for (const k of ['Space', 'ArrowRight', 'ArrowLeft', 'Control+z', 'Delete', 'k']) await page.keyboard.press(k);
  // Tab 을 여러 번 눌러도 잠긴 곳에는 초점이 들어가지 않는다
  for (let n = 0; n < 12; n++){
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body || !a.closest('[inert]'); }), 'Tab ' + (n + 1) + '번째: 잠긴 곳에 초점이 가면 안 된다').toBe(true);
  }
  expect(await state(), '표시 옵션').toEqual(before);
  // 키보드 입력으로 저장이 취소되거나 실패하지 않았다(그 사이 저장이 정상으로 끝났을 수는 있다)
  // 키보드 입력으로 저장이 취소되거나 실패하지 않았다(문 앞에 그대로 서 있다)
  expect(await page.evaluate(() => [window.__job.state, !!window.__atGate]), '저장 작업 상태').toEqual(['run', true]);
  // [저장 취소]만 듣는다
  await expect(page.locator('#saveGo')).toHaveText('저장 취소');
  await page.locator('#saveGo').click();
  await page.evaluate(() => { window.__openGate(); window.__saveGate = null; });
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  expect(await locked(), '취소한 뒤').not.toContain(true);
  expect(await page.evaluate(() => [window.__job.state, window.__serr || null, !!window.__saved]), '취소로 끝남 · 오류 없음 · 저장 기록 없음').toEqual(['stop', null, false]);
  // 끝까지 저장했을 때도 풀린다
  await page.locator('#saveGo').click();
  expect(await locked(), '다시 저장: 누르자마자 잠긴다').not.toContain(false);
  await page.waitForFunction(() => window.__serr || (window.__job && window.__job.state !== 'run'), null, { timeout: 5 * 60_000 });
  expect(await page.evaluate(() => [window.__job.state, window.__serr || null])).toEqual(['ok', null]);
  expect(await locked(), '저장이 끝난 뒤').not.toContain(true);
});

test('화면 꺼짐 방지: 승인이 늦게 왔는데 저장은 이미 끝났으면 바로 풀어 준다(켜진 채로 남지 않는다)', async ({ page, context }) => {
  await page.addInitScript(() => {
    window.__wl = { asked: 0, held: 0, released: 0 };
    const request = () => { window.__wl.asked++; return new Promise(res => setTimeout(() => {
      window.__wl.held++; const l = new EventTarget(); l.released = false;
      l.release = async () => { if (l.released) return; l.released = true; window.__wl.held--; window.__wl.released++; l.dispatchEvent(new Event('release')); };
      res(l); }, 2500)); };
    Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ request }) });
  });
  const lab = await context.newPage(), src = await source(lab, 'p1080-30');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  await expect.poll(() => page.evaluate(() => window.__wl.held), { timeout: 20_000, message: '분석이 끝난 뒤 남은 화면 꺼짐 방지' }).toBe(0);
  const asked = await page.evaluate(() => window.__wl.asked);
  await page.locator('#saveSp').selectOption('0.25');
  await page.locator('#saveGo').click();
  await expect(page.locator('#saveGo')).toHaveText('저장 취소');
  await page.locator('#saveGo').click();                                  // 승인(2.5초 뒤)이 오기 전에 취소한다
  await expect(page.locator('#saveGo')).toHaveText('영상 저장', { timeout: 60_000 });
  expect(await page.evaluate(() => window.__wl.asked), '저장을 시작할 때 화면 꺼짐 방지를 요청했다').toBeGreaterThan(asked);
  await page.waitForTimeout(4000);
  expect(await page.evaluate(() => window.__wl.held), '늦게 승인된 화면 꺼짐 방지가 남아 있으면 안 된다').toBe(0);
});

test('진단 정보 복사: 복사가 되면 "복사했습니다", 복사가 막힌 브라우저에서는 글 상자를 보여 준다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-30');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.bringToFront(); await openInApp(page, src);
  // 5차: 원본 정보(크기·fps)를 다 읽은 뒤에 진단 글을 뜬다. 읽기 전에 누르면 '원본 크기:' 줄이 아직 없어 가끔 실패했다(전체 4회차에서 1번. 앱이 틀린 것이 아니라 검사가 일찍 누른 것)
  await expect.poll(() => page.evaluate(() => window.__savePlan && window.__savePlan.real)).toBeGreaterThan(0);
  await page.locator('#saveD').click();
  await expect(page.locator('#saveD')).toHaveText('복사했습니다');
  const t = await page.evaluate(() => window.__diagText);
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), '클립보드에 들어간 글(윈도우는 줄바꿈을 \r\n 으로 바꿔 돌려준다)').toBe(t);
  await expect(page.locator('#saveDT')).toBeHidden();
  await expect(page.locator('#saveD')).toHaveText('저장 진단 정보 복사', { timeout: 5000 });
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('막힘')); });
  await page.locator('#saveD').click();
  await expect(page.locator('#saveD')).toHaveText('아래 글을 복사해 주세요');
  await expect(page.locator('#saveDT')).toBeVisible();
  expect(await page.locator('#saveDT').inputValue()).toBe(await page.evaluate(() => window.__diagText));
  for (const w of ['브라우저:', '[지금 영상]', '원본 크기:', '원본 fps:', '파일 시각과 화면 시각의 차이', '분석 구간:', '저장 전 안내', '아직 저장하지 않음']) expect(t, t).toContain(w);
  expect(t).not.toContain('spec-p720'); expect(t).not.toContain('.mp4');
});
