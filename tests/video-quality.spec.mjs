// 저장 화질 검사. 장면마다 번호 무늬를 넣은 시험 영상을 만들어 앱으로 저장한 뒤, 저장본의 장면을 하나씩 풀어 확인한다.
//   - 저장 크기와 fps 가 원본을 따르는가
//   - 원본 장면이 빠지거나, 순서가 바뀌거나, 앞뒤가 섞이지 않았는가
//   - 길이(속도)가 맞는가
// 실제 영상이 필요하다(사람이 타는 장면, H.264). 영상은 저장소에 넣지 않는다.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npm run test:video
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, compare, openInApp, saveFromApp, setOverlays } from './video-lab.mjs';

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
  expect(count.size, '저장된 원본 장면 수').toBeGreaterThanOrEqual(srcFrames - 2);   // 구간의 처음·끝 한 장면은 걸칠 수 있다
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
    // 0.5배: 같은 원본 장면을 그만큼 오래 보여 준다(섞지 않는다). 길이는 두 배.
    await page.bringToFront();
    const f2 = path.join(OUT, name + '-x05.mp4'), r2 = await saveFromApp(page, f2, { speed: '0.5', quality: 'high' });
    expect(r2.error, r2.error).toBeUndefined();
    await lab.bringToFront();
    const b = await inspect(lab, f2), s2 = checkFrames(b, { reps: c.vfr ? 0 : (c.fps >= 48 ? 1 : 2), srcFrames: S.frames });
    expect(Math.abs(s2.seconds - S.seconds * 2)).toBeLessThan(0.2);
    expect(s2.avgFps).toBeGreaterThanOrEqual(23.5);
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
  await page.locator('#saveSp').selectOption('1');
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
    await page.locator('#saveSp').selectOption('1'); await page.locator('#saveQ').selectOption('high');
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
      expect(Math.abs(d.n - n), sp + '배: 저장된 장면 수 ' + d.n).toBeLessThanOrEqual(2);
      expect(Math.abs(d.sum.seconds - sec), sp + '배: 길이').toBeLessThan(0.1);
      expect(Math.abs(d.sum.avgFps - fps), sp + '배: fps').toBeLessThan(1);
      // 움직임의 부드러움: 같은 장면 되풀이·거꾸로·건너뜀이 없고(번호 차이가 늘 같다), 장면 사이 시간이 고르다
      expect(Object.keys(d.steps), sp + '배: 원본 번호 차이 ' + JSON.stringify(d.steps)).toEqual([String(step)]);
      expect(d.gapMax - d.gapMin, sp + '배: 장면 사이 시간의 들쭉날쭉').toBeLessThan(0.0015);
      // 기록한 값 = 실제 파일
      expect(r.saved.real).toBe(d.n); expect(r.saved.misses, '원하는 장면인지 확인 못 한 수').toBe(0);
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
test('90fps 원본: 1배는 60fps(세 장면에 둘), 0.5배는 원본 장면을 모두 써서 45fps', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-90');
  await page.bringToFront(); await openInApp(page, src);
  for (const [sp, fps, steps] of [['1', 60, ['1', '2']], ['0.5', 45, ['1']]]){
    await page.bringToFront();
    const f = path.join(OUT, 'p720-90-x' + sp + '.mp4'), r = await saveFromApp(page, f, { speed: sp, quality: 'high' });
    expect(r.error, r.error).toBeUndefined();
    await lab.bringToFront(); const d = decoded(await inspect(lab, f));
    expect(d.bad).toBe(0); expect(Math.abs(d.sum.avgFps - fps), sp + '배 fps ' + d.sum.avgFps).toBeLessThan(1);
    expect(Object.keys(d.steps).sort(), JSON.stringify(d.steps)).toEqual(steps);
  }
});
test('진단 정보: 원본·경로·배속·저장 결과가 글로 나오고, 파일 이름은 들어가지 않는다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab, 'p720-120-off');
  await page.bringToFront(); await openInApp(page, src, '?save=seek');
  const r = await saveFromApp(page, path.join(OUT, 'diag.mp4'), { speed: '0.5', quality: 'high' });
  expect(r.error, r.error).toBeUndefined();
  await page.locator('#saveD').click();
  const t = await page.evaluate(() => window.__diagText);
  for (const w of ['원본: 720×1280', 'fps 120', '첫 장면 시각 0.005', '재서 맞춤', '넘기기', '0.5배', '마지막 저장', '60fps']) expect(t, t).toContain(w);
  expect(t, t).toMatch(/실제 장면 (\d+)\/\1장/);                 // 계획한 장면을 모두 저장했다
  expect(t).not.toContain('spec-p720'); expect(t).not.toContain('.mp4');
});
