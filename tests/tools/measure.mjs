// 저장 화질 재기(수정 전후 비교용). 실제 영상이 필요하고 오래 걸려서 손으로 돌린다.
//   node tests/tools/measure.mjs <이름표> [경우 이름들...]      예) node tests/tools/measure.mjs before p1080-30 p1080-60
//   환경변수 RUPPELL_TEST_VIDEO = 바탕으로 쓸 영상(사람이 타는 장면, 세로 1080x1920 권장). 영상은 저장소에 넣지 않는다.
// 결과: measurements/quality-<이름표>.json (git 에 올리지 않는 폴더. test-results 는 Playwright 가 돌 때마다 비우므로 쓰지 않는다)
import { chromium } from '@playwright/test';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeVideo, inspect, compare, summarize, openInApp, setOverlays, saveFromApp } from '../video-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [label = 'run', ...only] = process.argv.slice(2);
const baseVideo = process.env.RUPPELL_TEST_VIDEO;
if (!baseVideo || !fs.existsSync(baseVideo)) { console.error('RUPPELL_TEST_VIDEO 에 영상 경로를 넣어 주세요'); process.exit(1); }
const GEN = path.join(root, 'measurements', 'gen'), OUT = path.join(root, 'measurements', 'out-' + label);
const CASES = {
  'p720-30':   { w: 720,  h: 1280, fps: 30, dur: 4 },
  'p1080-24':  { w: 1080, h: 1920, fps: 24, dur: 4 },
  'p1080-30':  { w: 1080, h: 1920, fps: 30, dur: 4 },
  'p1080-60':  { w: 1080, h: 1920, fps: 60, dur: 4 },
  'p1080-rot': { w: 1080, h: 1920, fps: 30, dur: 4, rot: 90 },
  'p1080-vfr': { w: 1080, h: 1920, fps: 30, dur: 4, vfr: true },
  'l1080-30':  { w: 1920, h: 1080, fps: 30, dur: 4 },
  'p4k-30':    { w: 2160, h: 3840, fps: 30, dur: 4 },
  'p4k-60':    { w: 2160, h: 3840, fps: 60, dur: 4 },
  'p1080-30-30s': { w: 1080, h: 1920, fps: 30, dur: 30, long: true },
  'p1080-30-60s': { w: 1080, h: 1920, fps: 30, dur: 60, long: true },
  'p1080-30-180s': { w: 1080, h: 1920, fps: 30, dur: 180, long: true },
};
const names = only.length ? only : Object.keys(CASES).filter(n => !CASES[n].long);
const profile = path.join(process.env.TEMP || root, 'ruppell-lab-profile');
const server = spawn(process.execPath, [path.join(root, 'tests', 'serve.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: '8795' } });
await new Promise(r => setTimeout(r, 800));
// 브라우저가 쓰는 메모리(작업 집합 합계)를 1초쯤마다 적어 둔다
const memLog = path.join(root, 'measurements', 'mem-' + label + '.log'); fs.mkdirSync(path.dirname(memLog), { recursive: true }); fs.writeFileSync(memLog, '');
const ps = spawn('powershell', ['-NoProfile', '-Command', `while($true){ $s=(Get-CimInstance Win32_Process -Filter "name='msedge.exe'" | Where-Object { $_.CommandLine -like '*ruppell-lab-profile*' } | Measure-Object WorkingSetSize -Sum).Sum; Add-Content -Path '${memLog}' -Value ("{0} {1}" -f [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(), $s); Start-Sleep -Milliseconds 600 }`], { stdio: 'ignore' });
const peak = (a, b) => { let m = 0; for (const line of fs.readFileSync(memLog, 'utf8').split(/\r?\n/)){ const [t, v] = line.split(' ').map(Number); if (t >= a && t <= b && v > m) m = v; } return m ? Math.round(m / 1048576) : null; };

const ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: false, viewport: { width: 1366, height: 768 }, acceptDownloads: true,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] });
const page = ctx.pages()[0] || await ctx.newPage();   // 앱 화면
const labPage = await ctx.newPage();                     // 시험 도구 화면(만들기·검사). 쓰는 쪽을 앞으로 가져온다
const report = { label, at: new Date().toISOString(), base: path.basename(baseVideo), cases: {} };
const file = path.join(root, 'measurements', 'quality-' + label + '.json');
try{
  for (const name of names){
    const c = CASES[name]; if (!c) { console.log('모르는 경우: ' + name); continue; }
    const src = path.join(GEN, name + '.mp4');
    if (!fs.existsSync(src)) { console.log('만드는 중: ' + name); await labPage.bringToFront(); await makeVideo(labPage, baseVideo, src, c); }
    await labPage.bringToFront();
    const R = report.cases[name] = { source: summarize(await inspect(labPage, src)), saves: {} };
    console.log(name, '원본', JSON.stringify(R.source));
    const m0 = Date.now(); await page.bringToFront();
    Object.assign(R, await openInApp(page, src, process.env.RUPPELL_TEST_QUERY || ''));
    R.appInfo = await page.evaluate(() => ({ model: window.__model, ep: window.__ep, frameW: window.__dbgFrame && window.__dbgFrame.w, srcInfo: window.__srcInfo || null }));
    R.analyzePeakMB = peak(m0, Date.now());
    const runs = [['0.5', true], ['1', true], ['1', false]].concat(c.long ? [] : [['0.25', true]]);
    const quals = process.env.RUPPELL_TEST_QUALS ? process.env.RUPPELL_TEST_QUALS.split(',') : [null];
    for (const q of quals) for (const [speed, ov] of runs){
      const key = (q ? q + '-' : '') + 'x' + speed + (ov ? '' : '-plain'), outFile = path.join(OUT, name + '-' + key + '.mp4');
      await page.bringToFront(); await setOverlays(page, ov);
      const t0 = Date.now(), s = await saveFromApp(page, outFile, { speed, quality: q }), t1 = Date.now();
      if (s.error){ R.saves[key] = s; console.log(name, key, '실패', s.error); continue; }
      await labPage.bringToFront();
      const sum = summarize(await inspect(labPage, outFile));
      R.saves[key] = { ...sum, saveSec: s.saveSec, peakMB: peak(t0, t1), text: s.text, saved: s.saved };
      if (!ov){ const pick = [10, 40, 70, 100].filter(x => x <= R.source.lastCode); R.saves[key].psnr = await compare(labPage, outFile, src, pick); }
      console.log(name, key, JSON.stringify(R.saves[key]));
      fs.writeFileSync(file, JSON.stringify(report, null, 1));
    }
  }
} finally {
  fs.writeFileSync(file, JSON.stringify(report, null, 1));
  await ctx.close(); ps.kill(); server.kill();
  console.log('결과: ' + file);
}
