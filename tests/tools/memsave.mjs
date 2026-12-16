// 저장할 때 브라우저 메모리가 얼마나 오르는지 본다(앱 화면 하나만 띄우고, 같은 영상을 여러 번 저장).
// 4차: RUPPELL_MEM_MODE=cancel 이면 저장을 시작하고 1.5초 뒤 취소하기를 되풀이, =fail 이면 장면 확인이 늘 틀리게 만들어(주소 뒤에 ?save=seek 를 붙일 것) 실패하기를 되풀이한다. 기본은 저장 성공을 되풀이.
//   node tests/tools/memsave.mjs <영상.mp4> [주소 뒤에 붙일 것, 예: ?save=seek] [화질] [속도]
// 환경변수 RUPPELL_APP_PATH(기본 video/), RUPPELL_GC=1 이면 저장 뒤에 브라우저의 메모리 청소를 바로 시킨다(새는 것인지 청소가 늦는 것인지 가릴 때). 결과는 화면에 찍는다: 저장 전 / 저장 중 최고 / 저장 5초 뒤, 그리고 마지막 저장 30·60·130·150초 뒤(파일 주소가 놓이는 120초 이후까지).
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openInApp, saveFromApp, pickSpeed } from '../video-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [file, query = '', quality = 'high', speed = '1'] = process.argv.slice(2), mode = process.env.RUPPELL_MEM_MODE || 'save';
const server = spawn(process.execPath, [path.join(root, 'tests', 'serve.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: '8795' } });
await new Promise(r => setTimeout(r, 800));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-mem-')), tag = path.basename(profile);
const memLog = path.join(os.tmpdir(), tag + '.log'); fs.writeFileSync(memLog, '');
const ps = spawn('powershell', ['-NoProfile', '-Command', `while($true){ $s=(Get-CimInstance Win32_Process -Filter "name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | Measure-Object WorkingSetSize -Sum).Sum; Add-Content -Path '${memLog}' -Value ("{0} {1}" -f [DateTimeOffset]::Now.ToUnixTimeMilliseconds(), $s); Start-Sleep -Milliseconds 300 }`], { stdio: 'ignore' });
const rows = () => fs.readFileSync(memLog, 'utf8').split(/\r?\n/).map(l => l.split(' ').map(Number)).filter(x => x[1]);
const peak = (a, b) => Math.round(Math.max(0, ...rows().filter(x => x[0] >= a && x[0] <= b).map(x => x[1])) / 1048576);
const now = () => { const r = rows(); return r.length ? Math.round(r[r.length - 1][1] / 1048576) : 0; };
const ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: false, viewport: { width: 1366, height: 768 }, acceptDownloads: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'].concat(process.env.RUPPELL_GC ? ['--js-flags=--expose-gc'] : []) });
const page = ctx.pages()[0] || await ctx.newPage();
try{
  await openInApp(page, file, query);
  if (mode === 'fail') await page.evaluate(() => { const o = HTMLVideoElement.prototype.requestVideoFrameCallback; HTMLVideoElement.prototype.requestVideoFrameCallback = function(cb){ return o.call(this, (n, m) => cb(n, Object.assign({}, m, { mediaTime: 0 }))); }; });
  console.log('방식:', mode, '· 속도', speed, '· 화질', quality, '· 주소 뒤', query || '(없음)');
  await page.waitForTimeout(4000);
  console.log('분석 뒤 쉬는 상태:', now(), 'MB');
  for (let i = 1; i <= 4; i++){
    const before = now(), t0 = Date.now();
    let r;
    if (mode === 'cancel'){
      await pickSpeed(page, speed); await page.locator('#saveQ').selectOption(quality);
      await page.locator('#saveGo').click(); await page.waitForTimeout(1500); await page.locator('#saveGo').click();
      await page.waitForFunction(() => document.getElementById('saveGo').textContent === '영상 저장', null, { timeout: 120000 });
      r = { error: '(취소함) ' + await page.evaluate(() => window.__job && window.__job.state) };
    } else r = await saveFromApp(page, path.join(os.tmpdir(), tag + '-' + i + '.mp4'), { speed, quality });
    if (r.error) r.error = String(r.error).split('\n')[0].slice(0, 40);
    const t1 = Date.now(); if (process.env.RUPPELL_GC) await page.evaluate(() => { if (window.gc){ gc(); gc(); } }); await page.waitForTimeout(5000);
    console.log(i + '번째 저장:', r.error ? '실패 ' + r.error : (r.saved.w + 'x' + r.saved.h + ' ' + (r.saved.direct === undefined ? '' : r.saved.direct ? '바로풀기' : '넘기기') + ' ' + r.saveSec + 's'), '| 저장 전', before, '· 저장 중 최고', peak(t0, t1), '· 5초 뒤', now(), 'MB');
  }
  // 마지막 저장 파일의 주소(Blob URL)는 120초 뒤에 놓인다. 그 뒤까지 기다려서 잰다.
  for (const sec of [30, 60, 130, 150]){ await page.waitForTimeout((sec - (sec === 30 ? 5 : sec === 60 ? 30 : sec === 130 ? 60 : 130)) * 1000); if (sec >= 130 && process.env.RUPPELL_GC) await page.evaluate(() => { if (window.gc){ gc(); gc(); } }); console.log('마지막 저장 ' + sec + '초 뒤:', now(), 'MB'); }
} finally { await ctx.close(); ps.kill(); server.kill(); try{ fs.rmSync(profile, { recursive: true, force: true }); fs.rmSync(memLog); }catch(e){} }
