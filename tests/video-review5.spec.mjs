// 5차 교차 검토(2026-12-17)에서 지목된 문제를 실제 브라우저에서 확인한다. 실제 영상이 필요하다.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npx playwright test --project=video-full video-review5
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, openInApp, saveFromApp, BASE, APP } from './video-lab.mjs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;
const GEN = path.resolve('measurements/gen'), OUT = path.resolve('measurements/out-r5');
async function source(page, fps = 30){
  const f = path.join(GEN, 'spec-p720-' + fps + '.mp4');
  if (!fs.existsSync(f)) await makeVideo(page, VIDEO, f, { w: 720, h: 1280, fps, dur: 3 });
  return f;
}
test.skip(!VIDEO || !fs.existsSync(VIDEO || ''), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');

// ── 미리 분석이 멈췄을 때 15분을 기다리지 않게: 시작·첫 결과·앱 오류를 짧은 시간 안에 가른다 ──
test('짧은 확인: 영상을 넣으면 2분 안에 미리 분석이 시작되고(진행 글), 첫 결과가 나오고, 앱 오류가 없다', async ({ page, context }) => {
  test.setTimeout(4 * 60_000);
  const lab = await context.newPage(), src = await source(lab);
  await page.bringToFront(); await page.goto(BASE + APP);
  await page.locator('#file').setInputFiles(src);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 90_000 });
  await page.locator('#go').click();
  const err = () => page.evaluate(() => window.__lerrShort || window.__aerr || '');
  // ① 시작: 진행 글이 뜨거나 이미 끝났다. 앱 오류가 났으면 바로 실패로 끝낸다(기다리지 않는다).
  const started = await page.waitForFunction(() => window.__lerrShort || window.__aerr || /분석하고 있습니다/.test(document.getElementById('msg').textContent) || window.__pre, null, { timeout: 60_000 }).then(() => true, () => false);
  expect(await err(), '앱 오류').toBe(''); expect(started, '60초 안에 미리 분석이 시작되지 않았다').toBe(true);
  // ② 첫 결과: 미리 분석이 끝나 결과가 생긴다
  const done = await page.waitForFunction(() => window.__lerrShort || window.__aerr || window.__pre, null, { timeout: 120_000 }).then(() => true, () => false);
  expect(await err(), '앱 오류').toBe(''); expect(done, '2분 안에 미리 분석 결과가 나오지 않았다').toBe(true);
  const pre = await page.evaluate(() => window.__pre);
  expect(pre.n).toBe(90); expect(pre.ok, '선이 잡힌 장면 수').toBeGreaterThan(0);
});

// ── 1. 직접 고른 자리에 라이더가 없으면 다른 사람에게 선을 넘기지 않는다 ──
test('라이더 고르기: 빈 자리를 누르면 선을 그리지 않고 다시 고르라고 알린다. 라이더가 있는 자리를 누르면 그 라이더를 따라간다', async ({ page, context }) => {
  const lab = await context.newPage(), src = await source(lab);
  await page.bringToFront(); await openInApp(page, src);
  // 자동으로 찾은 라이더의 첫 장면 자리(분석용 화면 좌표 → 화면 비율)
  const auto = await page.evaluate(() => {
    const P = window.__preObj, i = P.T.findIndex(Boolean), c = P.T[i], ks = [11, 12, 23, 24];
    return { ok: window.__pre.ok, lost: window.__pre.lost, i, x: ks.reduce((s, k) => s + c.lm[k].x, 0)/4/window.__acv.width, y: ks.reduce((s, k) => s + c.lm[k].y, 0)/4/window.__acv.height, a: P.a };
  });
  expect(auto.lost).toBe(false); expect(auto.ok).toBeGreaterThan(30);
  const pickAt = async (fx, fy) => {
    await page.locator('#retrim').click(); await page.locator('#trim').waitFor({ state: 'visible' });
    expect(await page.evaluate(() => [window.__preObj, window.__raw]), '다시 정하기를 누르면 앞 분석의 관절 배열을 붙들고 있지 않는다').toEqual([null, null]);
    await page.evaluate(t => new Promise(r => { const v = document.getElementById('vid'); v.addEventListener('seeked', () => r(), { once: true }); v.currentTime = t; }), auto.a + (auto.i + 0.5)/30);
    const box = await page.locator('#wrap').boundingBox();
    await page.locator('#wrap').click({ position: { x: box.width*fx, y: box.height*fy } });
    await expect(page.locator('#selT')).toContainText('골랐습니다');
    await page.locator('#go').click();
    await page.waitForFunction(() => window.__lerrShort || window.__aerr || window.__pre && window.__preObj, null, { timeout: 10 * 60_000 });
    return page.evaluate(() => ({ err: window.__lerrShort || window.__aerr || '', pre: window.__pre, msg: document.getElementById('msg').textContent }));
  };
  // ① 라이더에서 먼 구석(라이더 자리의 반대쪽 구석)을 누른다
  const far = await pickAt(auto.x < 0.5 ? 0.97 : 0.03, auto.y < 0.5 ? 0.97 : 0.03);
  expect(far.err).toBe(''); expect([far.pre.lost, far.pre.ok], '찾지 못함 · 선이 그려진 장면 0').toEqual([true, 0]);
  expect(far.msg).toContain('고른 자리에서 라이더를 찾지 못해 선을 그리지 않았습니다');
  // ② 라이더가 있는 자리를 누른다
  const hit = await pickAt(auto.x, auto.y);
  expect(hit.err).toBe(''); expect(hit.pre.lost).toBe(false); expect(hit.pre.ok, '고른 라이더의 선').toBeGreaterThan(30);
  expect(hit.msg).not.toContain('찾지 못해');
});

// ── 2. 원본 fps·시각표를 모를 때(파일 정보를 읽지 못함) 시작 부분의 멈춤 ──
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
// 파일 정보 읽기만 실패하게 만든다(앱은 fps·시각표 없이 고른 간격으로 넘긴다). 앱 코드는 건드리지 않는다.
const noTable = page => page.route(u => u.href === MB_URL, r => r.fulfill({ contentType: 'text/javascript; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: `
import * as R from '${MB_URL}?real=1';
export * from '${MB_URL}?real=1';
export class Input extends R.Input { async getPrimaryVideoTrack(){ throw new Error('시험: 파일 정보를 읽지 못함'); } }
` }));
const countDownloads = page => page.evaluate(() => { window.__dl = 0; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); }; });
for (const [name, hold, fps] of [['멈춤 없음(정상 30fps)', 0, 30], ['멈춤 없음(정상 15fps)', 0, 15], ['첫 0.2초 동안 장면 시각이 0 으로 멈춤', 0.2, 30]]){
  test('fps·시각표 모름 + ' + name + (hold ? ' → 내려 주지 않고 오류 코드와 안내를 보인다' : ' → 저장되고 장면이 빠지거나 섞이지 않는다'), async ({ page, context }) => {
    const lab = await context.newPage(), src = await source(lab, fps), S = await inspect(lab, src);
    await noTable(page);
    await page.bringToFront(); await openInApp(page, src);
    await expect.poll(() => page.evaluate(() => window.__savePlan ? [window.__savePlan.direct, window.__savePlan.fpsKnown] : null), { message: '파일 정보를 못 읽어 넘기기 · fps 모름' }).toEqual([false, false]);
    await countDownloads(page);
    if (hold) await page.evaluate(h => { const o = HTMLVideoElement.prototype.requestVideoFrameCallback; HTMLVideoElement.prototype.requestVideoFrameCallback = function(cb){ return o.call(this, (n, m) => cb(n, m.mediaTime < h ? Object.assign({}, m, { mediaTime: 0 }) : m)); }; }, hold);
    const f = path.join(OUT, 'notable-' + (hold ? 'stall' : 'ok' + fps) + '.mp4'); fs.mkdirSync(OUT, { recursive: true });
    const r = await saveFromApp(page, f, { speed: '0.5', quality: 'high' });
    const after = await page.evaluate(() => ({ dl: window.__dl, saved: !!window.__saved, fail: window.__saveFail, tries: window.__job.tries.map(t => [t.path, t.added, t.reason]), more: window.__job.tries.map(t => ({ planned: t.planned, dups: t.dups, verified: t.verified, verify: t.verify })), log: (window.__seekLog || []).slice(0, 24).map(x => x.slice(1, 3)) }));
    console.log('  계획·겹침·확인 ' + JSON.stringify(after.more) + ' · 넘긴 시각→올라온 시각(앞 24개) ' + JSON.stringify(after.log));
    console.log('  [' + name + '] 내려받기 ' + after.dl + '번 · 시도(방식, 인코더에 넣은 수, 버린 이유) ' + JSON.stringify(after.tries));
    if (hold){
      expect(r.error, '저장이 실패로 끝나야 한다').toBeTruthy();
      expect([after.dl, after.saved, after.fail], '내려받기 0번 · 성공 기록 없음 · 오류 코드').toEqual([0, false, 'verify']);
      expect(r.text).toContain('저장하지 않았습니다');
      expect(after.tries.at(-1)[2]).toBe('v_stall');
    } else {
      expect(r.error, r.error).toBeUndefined(); expect(after.dl).toBe(1);
      await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
      expect(R.frames.length, '장면 수 = 원본 장면 수').toBe(S.frames.length); expect(s.skipped, '빠진 장면').toBe(0);
      expect(s.blended + s.unreadable + s.backwards + s.repeated, '섞임·못 읽음·거꾸로·겹침').toBe(0);
      expect(Math.abs(R.info.duration - 6), '길이 6초(3초 × 0.5배)').toBeLessThan(0.15);
    }
  });
}
