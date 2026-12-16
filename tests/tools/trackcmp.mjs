// 실제 영상으로 '고치기 전 추적 다듬기'와 '지금 계산'을 견준다. 같은 분석 결과(window.__raw)에 두 계산을 돌려, 선이 그려지는 장면이 얼마나 달라지는지 센다.
//   node tests/tools/trackcmp.mjs <영상.mp4> [영상2.mp4 ...]      결과는 화면에 찍는다(영상은 어디에도 보내지 않는다)
//   영상마다 두 번 계산한다: [자동](라이더를 고르지 않음), [라이더 고름](처음 잡힌 구간을 고른 것으로 침)
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openInApp } from '../video-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = spawn(process.execPath, [path.join(root, 'tests', 'serve.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: '8795' } });
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] });
try{
  for (const file of process.argv.slice(2)){
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    try{
      await page.goto('http://127.0.0.1:8795/video/'); await page.locator('#file').setInputFiles(file);
      await page.waitForFunction(() => window.__nopic === true || !document.getElementById('trim').hidden, null, { timeout: 180000 });
      if (await page.evaluate(() => window.__nopic)){ console.log('###', path.basename(file).replace(/[^\x20-\x7e]/g, '?'), '이 브라우저가 화면을 풀 수 없는 영상(건너뜀)'); await page.close(); continue; }
      const t = await openInApp(page, file);
      for (const pickIt of [false, true]){
      const r = await page.evaluate(async pick => {
        const NEW = await import('/video/track-math.js'), OLD = await import('/tests/tools/track-old.js'), raw = window.__raw;
        const run = (m, iS) => {
          const T = raw.map(c => c ? { ...c } : null), segs = m.buildSegs(T), rootSeg = m.chooseSegs(segs, iS, T);
          for (const g of segs) if (!g.keep) for (let i = g.a; i <= g.b; i++) T[i] = null;
          window.__dropStill(T, { keep: rootSeg ? [rootSeg.a, rootSeg.b] : null });
          for (let i = 0; i < T.length; i++) if (T[i] && !T[i-1] && !T[i+1]) T[i] = null;
          m.fillGaps(T);
          const tid = m.trackIds(T);
          return { line: T.map(c => !c ? '.' : c.fill ? 'f' : '#').join(''), tracks: new Set(tid.filter(x => x >= 0)).size, segs: segs.length, kept: segs.filter(g => g.keep).length };
        };
        const iS = pick ? raw.findIndex(Boolean) : -1, a = run(OLD, iS), b = run(NEW, iS);
        let lost = 0, gained = 0, unfill = 0; for (let i = 0; i < a.line.length; i++){ if (a.line[i] !== '.' && b.line[i] === '.'){ lost++; if (a.line[i] === 'f') unfill++; } if (a.line[i] === '.' && b.line[i] !== '.') gained++; }
        const cnt = s => s.replace(/\./g, '').length;
        return { n: raw.length, found: raw.filter(Boolean).length, riders2: window.__riders2, det1: raw.filter(c => c && c.riders === 1).length, det0: raw.filter(c => c && !c.riders).length, iS, old: { drawn: cnt(a.line), fill: (a.line.match(/f/g) || []).length, segs: a.segs, kept: a.kept }, now: { drawn: cnt(b.line), fill: (b.line.match(/f/g) || []).length, segs: b.segs, kept: b.kept, tracks: b.tracks }, lost, lostWasFill: unfill, gained, app: { ok: window.__pre.ok, fill: window.__pre.fill }, oldLine: a.line, newLine: b.line };
      }, pickIt);
      const { oldLine, newLine, ...head } = r;
      console.log('###', path.basename(file).replace(/[^\x20-\x7e]/g, '?'), pickIt ? '[라이더 고름]' : '[자동]', '분석', t.analyzeSec + 's', JSON.stringify(head));
      if (r.lost || r.gained){ console.log('  전:', oldLine); console.log('  후:', newLine); }
      }
    }catch(e){ console.log('###', path.basename(file).replace(/[^\x20-\x7e]/g, '?'), '실패', String(e).slice(0, 200)); }
    await page.close();
  }
} finally { await browser.close(); server.kill(); console.log('### trackcmp done'); }
