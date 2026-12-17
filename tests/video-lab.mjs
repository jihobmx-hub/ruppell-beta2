// 영상 시험 도우미: 시험 영상 만들기 · 앱으로 저장하기 · 저장 결과 검사하기. (tests/tools/lab.html 과 짝)
import fs from 'node:fs';
import path from 'node:path';

export const BASE = process.env.RUPPELL_BASE_URL || 'http://127.0.0.1:8795/';
export const APP = process.env.RUPPELL_APP_PATH || 'video/';   // 수정 전 코드를 따로 떠 놓고 잴 때 바꾼다

// 페이지 열기. 시험 서버에 연결이 거부되면(이 노트북의 백신이 localhost 첫 전송을 끊는 일이 있다) 1초 뒤 두 번까지 다시 열어 본다. 다시 연 것은 기록에 남긴다.
//   서버가 정말 꺼졌으면 세 번 다 실패하고 "서버가 꺼졌다"는 것이 오류에 드러난다(6차: 앱의 문제와 시험 서버의 문제를 가르기 위해).
export async function open(page, url){
  for (let n = 1; ; n++){
    try{ return await page.goto(url); }
    catch(e){
      if (n >= 3 || !/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_EMPTY_RESPONSE/.test(String(e))) throw new Error((n >= 3 ? '시험 서버에 세 번 연결하지 못했습니다(서버가 꺼졌을 수 있음): ' : '') + String(e && e.message || e));
      console.log('  [시험 서버 연결 ' + n + '번째 실패 → 다시 엽니다] ' + String(e && e.message || e).split('\n')[0]);
      await new Promise(r => setTimeout(r, 1000));
    }
  }
}
async function lab(page){
  if (!page.url().includes('/tests/tools/lab.html')) await open(page, BASE + 'tests/tools/lab.html');
  await page.waitForFunction(() => window.__labReady === true);
}
// 넣은 영상(base)으로 시험 영상을 만든다. o: { w, h, fps, dur, rot, vfr }
export async function makeVideo(page, base, outPath, o){
  await lab(page);
  await page.locator('#a').setInputFiles(base);
  const [dl, res] = await Promise.all([
    page.waitForEvent('download', { timeout: 10 * 60_000 }),
    page.evaluate(opts => window.makeVideo(opts), { ...o, name: path.basename(outPath) }),
  ]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await dl.saveAs(outPath);
  return res;
}
export async function inspect(page, file, o = {}){
  await lab(page);
  await page.locator('#a').setInputFiles(file);
  return page.evaluate(opts => window.inspect(opts), o);
}
export async function compare(page, saved, source, codes){
  await lab(page);
  await page.locator('#a').setInputFiles(saved);
  await page.locator('#b').setInputFiles(source);
  return page.evaluate(c => window.compare(c), codes);
}
// 장면 목록을 요약한다: 빠진 번호, 겹친 번호, 섞인 장면, 시간 간격
export function summarize(r){
  const f = r.frames, codes = f.map(x => x.blend ? -1 : x.code), gaps = [];   // 섞인 장면은 번호를 믿을 수 없어 뺀다
  for (let i = 1; i < f.length; i++) gaps.push(+(f[i].t - f[i - 1].t).toFixed(5));
  let repeats = 0, skips = 0, back = 0;
  for (let i = 1; i < codes.length; i++){
    if (codes[i] < 0 || codes[i - 1] < 0) continue;
    const d = codes[i] - codes[i - 1];
    if (d === 0) repeats++; else if (d > 1) skips += d - 1; else if (d < 0) back++;
  }
  const uniq = new Set(codes.filter(c => c >= 0)).size, sorted = [...gaps].sort((a, b) => a - b);
  return {
    width: r.info.width, height: r.info.height, codec: r.info.codecString, fps: r.info.fps, avgFps: r.info.avgFps,
    seconds: +r.info.duration.toFixed(3), frames: f.length, uniqueFrames: uniq, bitrateMbps: +(r.info.bitrate / 1e6).toFixed(2), sizeMB: +(r.info.bytes / 1048576).toFixed(2),
    blended: f.filter(x => x.blend).length, unreadable: f.filter(x => x.code < 0 && !x.blend).length, repeated: repeats, skipped: skips, backwards: back,
    nearDuplicates: f.filter(x => x.diff !== null && x.diff < 0.15).length,
    gapMin: sorted[0] ?? null, gapMedian: sorted[Math.floor(sorted.length / 2)] ?? null, gapMax: sorted[sorted.length - 1] ?? null,
    firstCode: codes.find(c => c >= 0) ?? null, lastCode: [...codes].reverse().find(c => c >= 0) ?? null, audioTracks: r.info.audioTracks,
  };
}
// 앱(video/)에 영상을 넣고 분석이 끝날 때까지 기다린다
export async function openInApp(page, file, query = ''){
  await open(page, BASE + APP + query);
  await page.locator('#file').setInputFiles(file);
  await page.locator('#trim').waitFor({ state: 'visible', timeout: 10 * 60_000 });
  const t0 = Date.now();
  await page.locator('#go').click();
  // 분석이 끝나기를 기다린다. 앱 오류가 나면 제한 시간까지 기다리지 않고 바로 알린다(5차: 4차 때 15분씩 기다리다 실패했다).
  await page.waitForFunction(() => window.__lerrShort || window.__aerr || !document.getElementById('saveC').hidden, null, { timeout: 30 * 60_000 });
  const bad = await page.evaluate(() => window.__lerrShort || window.__aerr || '');
  if (bad) throw new Error('앱 오류로 분석이 끝나지 않았습니다: ' + bad);
  await page.locator('#saveC').waitFor({ state: 'visible', timeout: 60_000 });
  return { analyzeSec: +((Date.now() - t0) / 1000).toFixed(1) };
}
export async function setOverlays(page, on){
  for (const id of ['tBody', 'tGaze', 'tGhost']) await page.locator('#' + id).evaluate((el, want) => { if (el.checked !== want) el.click(); }, on);
}
// 저장 단추를 눌러 mp4 를 받는다. o: { speed: '0.5'|'0.25'|'1', quality: 'normal'|'high'|'max' }
// 저장 속도를 고른다. 화면에는 1배·0.5배·0.25배가 있다(1배는 2026-12-17 에 다시 넣음). 화면에 없는 값을 주면 시험용 칸을 잠깐 만들어 넣는다.
export async function pickSpeed(page, v){
  await page.locator('#saveSp').evaluate((el, v) => { if(![...el.options].some(o => o.value === v)){ const o = document.createElement('option'); o.value = v; o.textContent = v + '배(시험)'; el.appendChild(o); } }, String(v));
  await page.locator('#saveSp').selectOption(String(v));
}
export async function saveFromApp(page, outPath, o = {}){
  await pickSpeed(page, o.speed || '0.5');
  if (o.quality && await page.locator('#saveQ').count()) await page.locator('#saveQ').selectOption(o.quality);
  await page.evaluate(() => { window.__saved = null; window.__serr = null; });
  const t0 = Date.now();
  const dlp = page.waitForEvent('download', { timeout: 30 * 60_000 });
  await page.locator('#saveGo').click();
  const fail = page.waitForFunction(() => window.__serr, null, { timeout: 30 * 60_000 }).then(() => 'fail').catch(() => 'none');
  const who = await Promise.race([dlp.then(() => 'ok'), fail]);
  if (who !== 'ok'){ dlp.catch(() => {}); return { error: await page.evaluate(() => String(window.__serr).slice(0, 300)), text: await page.locator('#saveT').textContent() }; }
  const dl = await dlp;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await dl.saveAs(outPath);
  return { saveSec: +((Date.now() - t0) / 1000).toFixed(1), name: dl.suggestedFilename(), saved: await page.evaluate(() => window.__saved), text: await page.locator('#saveT').textContent() };
}
// 저장본의 그림에서 앱이 그려 넣은 선의 가로 위치를 장면마다 잰다(원본의 같은 번호 장면과 견준다)
export async function overlayX(page, saved, source, o = {}){
  await lab(page);
  await page.locator('#a').setInputFiles(saved);
  await page.locator('#b').setInputFiles(source);
  return page.evaluate(opts => window.overlayX(opts), o);
}
