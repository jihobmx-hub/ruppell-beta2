// 분석 도구(라이브러리·모델)를 받고 여는 데 걸리는 시간·받는 용량·메모리를 잰다(수정 전후 비교용).
//   node tests/tools/loadtime.mjs <이름표>      환경변수 RUPPELL_APP_PATH(기본 video/), RUPPELL_TEST_PHOTO(기본 coach-waist.jpg)
// 이 컴퓨터의 테스트 서버에서 받으므로 "받는 시간"은 실제 인터넷보다 훨씬 짧다. 용량과 메모리, 여는 시간을 보는 용도다.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const label = process.argv[2] || 'run', APP = process.env.RUPPELL_APP_PATH || 'video/', PHOTO = path.join(root, process.env.RUPPELL_TEST_PHOTO || 'coach-waist.jpg');
const BASE = 'http://127.0.0.1:8795/';
const server = spawn(process.execPath, [path.join(root, 'tests', 'serve.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: '8795' } });
await new Promise(r => setTimeout(r, 800));
const out = { label, app: APP, at: new Date().toISOString(), runs: {} };
for (const model of ['m', 'l']){
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-load-'));
  const tag = path.basename(profile);
  const memLog = path.join(root, 'measurements', 'mem-load-' + label + '-' + model + '.log'); fs.mkdirSync(path.dirname(memLog), { recursive: true }); fs.writeFileSync(memLog, '');
  const ps = spawn('powershell', ['-NoProfile', '-Command', `while($true){ $s=(Get-CimInstance Win32_Process -Filter "name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | Measure-Object WorkingSetSize -Sum).Sum; Add-Content -Path '${memLog}' -Value ("{0} {1}" -f [DateTimeOffset]::Now.ToUnixTimeMilliseconds(), $s); Start-Sleep -Milliseconds 400 }`], { stdio: 'ignore' });
  const peak = (a, b) => { let m = 0; for (const line of fs.readFileSync(memLog, 'utf8').split(/\r?\n/)){ const [t, v] = line.split(' ').map(Number); if (t >= a && t <= b && v > m) m = v; } return m ? Math.round(m / 1048576) : null; };
  const ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: false, viewport: { width: 1366, height: 768 }, args: ['--enable-unsafe-webgpu'] });
  const page = ctx.pages()[0] || await ctx.newPage();
  let bytes = {}, phase = '';
  page.on('response', async r => { try{ const u = new URL(r.url()); if (u.protocol.startsWith('http')){ const n = Number(r.headers()['content-length'] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length; (bytes[phase] ||= {})[u.host] = ((bytes[phase] || {})[u.host] || 0) + n; } }catch(e){} });
  const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 10 * 60_000, polling: 100 });
  const R = out.runs[model] = {};
  for (const kind of ['처음(보관함 비어 있음)', '두 번째(보관함에 있음)']){
    phase = model + ' ' + kind + ' · 화면만 열기';
    const t0 = Date.now(); await page.goto(BASE + APP + '?model=' + model); await page.waitForTimeout(4000);
    const readyOnVisit = await page.evaluate(() => window.__ready === true);
    phase = model + ' ' + kind + ' · 사진 고른 뒤';
    const t1 = Date.now(); await page.locator('#file').setInputFiles(PHOTO); await ready(); const t2 = Date.now();
    await page.waitForTimeout(1500);
    R[kind] = { 화면만_열었을_때_준비됨: readyOnVisit, 고른_뒤_준비까지_초: +((t2 - t1) / 1000).toFixed(1), 화면_열고부터_준비까지_초: +((t2 - t0) / 1000).toFixed(1), 메모리_최고_MB: peak(t0, Date.now()), model: await page.evaluate(() => window.__model), ep: await page.evaluate(() => window.__ep) };
    console.log(model, kind, JSON.stringify(R[kind]));
  }
  R.받은_용량_MB = Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([h, n]) => [h, +(n / 1048576).toFixed(1)]))]));
  await ctx.close(); ps.kill();
  try{ fs.rmSync(profile, { recursive: true, force: true }); }catch(e){}
}
fs.writeFileSync(path.join(root, 'measurements', 'loadtime-' + label + '.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
server.kill();
