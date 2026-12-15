// 단계별로 "브라우저가 어디와 무엇을 주고받는지" 적는다. 영상·좌표·기기 정보가 밖으로 나가는지 확인하는 용도.
//   node tests/tools/netlog.mjs          환경변수 RUPPELL_TEST_VIDEO = 시험 영상(저장소에 넣지 않는다)
// 결과: measurements/netlog.json  (주소의 ? 뒤는 적지 않는다)
// 새 브라우저 프로필로 돈다(보관해 둔 모델이 없는 "처음 방문" 상태).
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VIDEO = process.env.RUPPELL_TEST_VIDEO, VIDEO2 = process.env.RUPPELL_TEST_VIDEO2 || VIDEO;
if (!VIDEO || !fs.existsSync(VIDEO)) { console.error('RUPPELL_TEST_VIDEO 에 영상 경로를 넣어 주세요'); process.exit(1); }
const BASE = 'http://127.0.0.1:8795/';
const server = spawn(process.execPath, [path.join(root, 'tests', 'serve.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: '8795' } });
await new Promise(r => setTimeout(r, 800));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-net-'));
const ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: false, viewport: { width: 1366, height: 768 }, acceptDownloads: true, args: ['--enable-unsafe-webgpu'] });
const page = ctx.pages()[0] || await ctx.newPage();
let stage = '', log = [];
// 탭 안에서 나가는 모든 요청(웹소켓·비콘 포함)을 잡는다
ctx.on('request', r => {
  const u = new URL(r.url()); if (u.protocol === 'blob:' || u.protocol === 'data:') return;
  const body = r.postDataBuffer();
  log.push({ stage, method: r.method(), host: u.host, path: u.pathname.slice(0, 90), type: r.resourceType(), sent: body ? body.length : 0, query: u.search ? u.search.length : 0 });
});
ctx.on('websocket', () => log.push({ stage, method: 'WEBSOCKET', host: '?', path: '', type: 'websocket', sent: 0, query: 0 }));
const at = async (name, fn) => { stage = name; await fn(); await page.waitForTimeout(2500); console.log('끝:', name); };
try{
  await at('1 홈페이지 방문', async () => { await page.goto(BASE); await page.waitForLoadState('networkidle'); });
  await at('2 영상 분석 화면 방문', async () => { await page.goto(BASE + 'video/'); await page.waitForLoadState('networkidle'); });
  await at('3 영상 선택(분석 도구 받기)', async () => { await page.locator('#file').setInputFiles(VIDEO); await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 }); });
  await at('4 분석', async () => { await page.locator('#go').click(); await page.locator('#saveC').waitFor({ state: 'visible', timeout: 30 * 60_000 }); });
  await at('5 재생', async () => { await page.locator('#play').click(); await page.waitForTimeout(2500); await page.locator('#play').click(); });
  await at('6 관절 고치기', async () => {
    const box = await page.locator('#cv').boundingBox(); let done = false;
    for (let gy = 0.2; gy < 0.9 && !done; gy += 0.05) for (let gx = 0.2; gx < 0.85 && !done; gx += 0.05){
      const x = box.x + box.width * gx, y = box.y + box.height * gy;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 14, y + 10, { steps: 3 }); await page.mouse.up();
      done = await page.evaluate(() => window.__fix().ranges.length > 0);
    }
    console.log('  관절을 실제로 움직였나:', done);
    if (done && await page.locator('#fixEnd').isVisible()) { await page.locator('#next').click(); await page.locator('#next').click(); await page.locator('#fixEnd').click(); }
    log.push({ stage, note: '관절을 실제로 움직였나: ' + done });
  });
  await at('7 고스트 재생', async () => { await page.locator('#tGhost').evaluate(el => { if (!el.checked) el.click(); }); await page.locator('#play').click(); await page.waitForTimeout(2500); await page.locator('#play').click(); });
  await at('8 영상 저장', async () => {
    await page.locator('#saveSp').selectOption('1');
    const dl = page.waitForEvent('download', { timeout: 10 * 60_000 }); await page.locator('#saveGo').click(); await (await dl).path();
  });
  await at('9 다른 영상으로 바꾸기', async () => {
    await page.locator('#other').click(); await page.locator('#file').setInputFiles(VIDEO2);
    await page.locator('#trim').waitFor({ state: 'visible', timeout: 5 * 60_000 }); await page.locator('#go').click();
    await page.locator('#saveC').waitFor({ state: 'visible', timeout: 30 * 60_000 });
  });
} finally {
  // 단계별·서버별로 묶는다
  const sum = {};
  for (const r of log){
    if (r.note) { (sum[r.stage] ||= {}).__note = r.note; continue; }
    const s = sum[r.stage] ||= {}, k = r.host; const o = s[k] ||= { 요청: 0, GET: 0, 그밖: 0, 보낸바이트: 0, 예: [] };
    o.요청++; if (r.method === 'GET') o.GET++; else o.그밖++; o.보낸바이트 += r.sent; if (o.예.length < 6 && !o.예.includes(r.path)) o.예.push(r.path);
  }
  const notGet = log.filter(r => r.method && r.method !== 'GET').map(r => r.stage + ' · ' + r.method + ' ' + r.host + r.path + ' (' + r.sent + '바이트)');
  fs.mkdirSync(path.join(root, 'measurements'), { recursive: true });
  fs.writeFileSync(path.join(root, 'measurements', 'netlog.json'), JSON.stringify({ at: new Date().toISOString(), 단계별: sum, 'GET 이 아닌 요청': notGet, 전체요청수: log.length }, null, 1));
  console.log(JSON.stringify({ 단계별: sum, 'GET 이 아닌 요청': notGet }, null, 1));
  await ctx.close(); server.kill();
  try{ fs.rmSync(profile, { recursive: true, force: true }); }catch(e){}
}
