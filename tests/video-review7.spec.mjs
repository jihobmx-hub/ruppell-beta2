// 7차 후속 확인(2026-12-17): 저장 도구(인터넷에서 받는 파일)를 못 받은 채 저장 전 안내가 만들어진 뒤, 연결이 돌아왔을 때.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npx playwright test --project=video-full video-review7
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { makeVideo, inspect, summarize, openInApp, saveFromApp } from './video-lab.mjs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;
const GEN = path.resolve('measurements/gen'), OUT = path.resolve('measurements/out-r7');
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
test.skip(!VIDEO || !fs.existsSync(VIDEO || ''), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');

for (const fps of [60, 120]){
  test('저장 도구를 못 받은 채 안내가 만들어진 뒤 연결이 돌아오면: 같은 화면에서 바로 저장해도 원본 시각표를 다시 읽는다 — 원본 ' + fps + 'fps 2초 → ' + 2*fps + '장 · ' + fps/2 + 'fps · 4초', async ({ page, context }) => {
    const lab = await context.newPage(), src = path.join(GEN, 'spec-r7-p720-' + fps + '.mp4');
    if (!fs.existsSync(src)) await makeVideo(lab, VIDEO, src, { w: 720, h: 1280, fps, dur: 2 });   // 첫 장면이 0초에서 시작하는 번호 영상
    const S = await inspect(lab, src), ss = summarize(S);
    expect([S.frames.length, ss.firstCode, ss.lastCode], '시험 영상: 장면 수 · 첫 번호 · 끝 번호').toEqual([2*fps, 0, 2*fps - 1]);
    // ① 연결이 끊긴 동안: 저장 도구 요청(처음 것과 1초 뒤 다시 받는 것)을 모두 막는다
    let blocked = true, asked = 0;
    await page.route(u => u.href.startsWith(MB_URL), r => { asked++; return blocked ? r.abort('connectionreset') : r.continue(); });
    await page.bringToFront(); await openInApp(page, src, '?save=seek');
    await expect.poll(() => page.evaluate(() => window.__savePlan ? window.__savePlan.fpsKnown : null), { message: '저장 전 안내가 "원본 정보를 읽지 못함"으로 만들어졌다', timeout: 30_000 }).toBe(false);
    const before = await page.evaluate(() => ({ shots: window.__savePlan.shots, grid: window.__savePlan.grid, frames: window.__srcInfo && window.__srcInfo.frames }));
    expect(asked, '끊긴 동안 요청이 실제로 막혔다').toBeGreaterThan(0);
    expect([before.shots, before.grid, before.frames], '실패 정보: 60장 · 고른 간격 · 시각표 없음').toEqual([60, true, null]);
    // ② 연결이 돌아온다. 영상을 다시 넣지 않고 바로 저장한다
    blocked = false;
    await page.evaluate(() => { window.__dl = 0; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__dl++; return click.call(this); }; });
    const f = path.join(OUT, 'recover-' + fps + '.mp4'); fs.mkdirSync(OUT, { recursive: true });
    const r = await saveFromApp(page, f, { speed: '0.5', quality: 'high' });
    expect(r.error, r.error).toBeUndefined();
    const after = await page.evaluate(() => ({ dl: window.__dl, state: window.__job.state, stage: window.__job.stage, tries: window.__job.tries.map(t => ({ path: t.path, planned: t.planned, added: t.added, verified: t.verified, dups: t.dups, retries: t.retries, detours: t.detours })), frames: window.__srcInfo && window.__srcInfo.frames }));
    console.log('  [연결 복구 · 원본 ' + fps + 'fps] 끊긴 동안 요청 ' + asked + '번 · 안내(끊긴 동안) ' + JSON.stringify(before) + ' · 저장 ' + r.saveSec + '초 · 시도 ' + JSON.stringify(after.tries));
    expect([after.dl, after.state, typeof after.stage], '내려받기 1번 · 끝남 · 단계는 글자').toEqual([1, 'ok', 'string']);
    expect(after.tries.length, '한 번에 됐다').toBe(1);
    expect([after.tries[0].path, after.tries[0].planned, after.tries[0].added, after.tries[0].verified, after.tries[0].dups], '방식 · 계획 · 넣음 · 확인 · 겹침').toEqual(['넘기기(시각표)', 2*fps, 2*fps, 2*fps, 0]);
    expect(after.frames, '원본 시각표를 다시 읽었다').toBe(2*fps);
    // ③ 저장한 MP4 를 다시 읽는다
    await lab.bringToFront(); const R = await inspect(lab, f), s = summarize(R);
    expect(R.frames.length, '장면 수').toBe(2*fps);
    expect([s.firstCode, s.lastCode], '첫·끝 번호').toEqual([0, 2*fps - 1]);
    expect([s.skipped, s.repeated, s.blended, s.unreadable, s.backwards], '빠짐 · 겹침 · 섞임 · 못 읽음 · 거꾸로').toEqual([0, 0, 0, 0, 0]);
    expect(Math.abs(R.info.duration - 4), '길이 4초').toBeLessThan(0.1);
    expect(Math.abs(s.avgFps - fps/2), '저장 fps ' + fps/2 + ' (실제 ' + s.avgFps + ')').toBeLessThan(0.5);
  });
}
