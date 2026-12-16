// 아이폰·안드로이드에서 "올리기 전" 수정본을 확인하는 비공개 서버. 사이트를 인터넷에 올리지 않는다: 같은 집 와이파이의 기기만 이 컴퓨터에 접속한다.
//   실행:  node tools/phone-test.mjs            (끄기: Ctrl+C. 2시간 뒤에는 저절로 꺼진다)
//          node tools/phone-test.mjs 192.168.0.5   ← 이 컴퓨터에 집 네트워크 주소가 여럿일 때 하나를 골라 준다
// 이 서버가 하는 일 / 하지 않는 일
//   - 고른 집 네트워크 주소 하나에서만 듣는다(다른 네트워크 쪽으로는 열지 않는다). 집 네트워크 주소(10.x, 172.16~31.x, 192.168.x)에서 온 요청만 받는다.
//   - 아래 목록에 있는 사이트 파일만, GET 으로만 내준다. 폴더 전체를 열지 않는다(.git, src, tests, measurements, 인증서 열쇠 등은 내주지 않는다).
//   - 방화벽·폰 설정·인증서 신뢰 설정을 바꾸지 않는다. 밖에서 들어오는 통로(공개 터널)를 만들지 않는다.
//   - 폰의 영상은 폰 브라우저 안에서만 분석·저장된다. 이 컴퓨터로 보내지 않는다(받는 기능 자체가 없다).
//   - 다만 폰 브라우저는 평소 사이트와 똑같이 글꼴(fonts.googleapis.com), 분석·저장 도구(cdn.jsdelivr.net), 사람 찾기 모델(storage.googleapis.com)을 인터넷에서 받는다.
// 주소가 둘이다
//   ① http://주소:8080/   연결 확인용. 인증서가 필요 없어 경고가 뜨지 않는다. 확인 화면 하나만 내준다(사이트 파일은 내주지 않는다). 보안 연결이 아니라서 여기서는 영상 저장이 안 된다.
//   ② https://주소:8443/  실제 확인용. 영상 저장(WebCodecs)은 보안 연결에서만 동작한다. 이 컴퓨터가 직접 만든 인증서라서 폰이 경고를 띄운다.
//        → 경고를 그냥 넘기지 않는다. 폰이 보여 주는 인증서의 "지문"이 이 창에 찍힌 지문과 같은지 확인한 뒤에만 연다.
// 인증서와 열쇠는 measurements/phone-cert/ 에 둔다(깃에 올라가지 않는 폴더. 7일짜리).
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8443), port2 = Number(process.env.PORT_HTTP || 8080), dir = path.join(root, 'measurements', 'phone-cert');
export const isHome = a => { a = String(a || '').replace(/^::ffff:/, ''); const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(a); if (!m) return false; const x = +m[1], y = +m[2]; return x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168); };
// 내줄 파일 목록(정확히 이 파일들만). 맨 위 화면은 index.html 이 실제로 쓰는 그림만, 영상 분석은 아래에 적은 파일과 모델만.
export function fileList(){
  const set = new Set(['/index.html']);
  const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const m of home.matchAll(/(?:src|href)=["']([A-Za-z0-9_-]+\.(?:png|jpg|webp))["']|url\(["']?([A-Za-z0-9_-]+\.(?:png|jpg|webp))["']?\)/g)){ const f = m[1] || m[2]; if (fs.existsSync(path.join(root, f))) set.add('/' + f); }
  for (const f of ['index.html', 'style.css', 'logo.png', 'app.js', 'save-plan.js', 'save-seek.js', 'save-err.js', 'track-math.js', 'fix-math.js']) set.add('/video/' + f);
  const md = path.join(root, 'video', 'models');
  if (fs.existsSync(md)) for (const f of fs.readdirSync(md)) if (/^[A-Za-z0-9._-]+$/.test(f) && fs.statSync(path.join(md, f)).isFile()) set.add('/video/models/' + f);
  return set;
}
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp' };
// 확인 화면: 이 폰 브라우저가 보안 연결로 인식하는지, 영상 인코더·장면 알림·클립보드를 쓸 수 있는지를 따로따로 보여 준다. 사이트의 일부가 아니다(이 도구에만 있다).
export const checkPage = (secure, httpsUrl, finger) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RUPPELL 폰 확인</title>
<style>body{font-family:system-ui,sans-serif;background:#0b1220;color:#eaf2ff;margin:0;padding:20px;line-height:1.55}h1{font-size:20px}li{margin:6px 0}b.ok{color:#7ee0a3}b.no{color:#ff9b9b}a.go,button{display:block;width:100%;box-sizing:border-box;margin:14px 0;padding:14px;border-radius:10px;border:0;background:#2f6bff;color:#fff;font-size:17px;text-align:center;text-decoration:none}textarea{width:100%;box-sizing:border-box;height:150px;background:#111a2c;color:#eaf2ff;border:1px solid #33415c;border-radius:8px;padding:8px;font-size:13px}p.n{color:#a9b8d4;font-size:14px}code{background:#111a2c;padding:2px 5px;border-radius:4px;word-break:break-all}</style>
<h1>RUPPELL 폰 확인 화면</h1>
<p class="n">${secure ? '보안 연결(https)로 열렸습니다. 아래 네 가지가 모두 "됨"이어야 영상 저장을 시험할 수 있습니다.' : '여기는 <b>연결만 확인하는 주소</b>입니다(경고가 뜨지 않는 일반 연결). 이 화면이 보이면 폰이 컴퓨터에 닿은 것입니다. 일반 연결에서는 영상 인코더·클립보드가 "안 됨"으로 나오는 것이 정상입니다.'}</p>
<ul id="l"></ul>
<textarea id="t" readonly></textarea>
<button id="c">위 결과 복사해 보기(클립보드 시험)</button><p class="n" id="cr"></p>
${secure ? '<a class="go" href="/video/">영상 분석 열기</a><a class="go" href="/">홈페이지 열기</a>' : `<p class="n">다음 순서: 폰 주소창에 <code>${httpsUrl}check</code> 를 적습니다. 경고 화면이 나오면 <b>그냥 넘기지 말고</b>, 인증서 보기에서 "SHA-256 지문"이 컴퓨터 창에 찍힌 지문과 같은지 먼저 확인하세요.<br>컴퓨터 창의 지문 앞 8자리·뒤 8자리: <code>${finger.slice(0, 11)} … ${finger.slice(-11)}</code><br>(이 화면에 적힌 지문보다 컴퓨터 창에 찍힌 지문이 기준입니다.)</p>`}
<script>
(async () => {
  const R = [];
  const add = (name, ok, note) => { R.push(name + ': ' + (ok ? '됨' : '안 됨') + (note ? ' (' + note + ')' : '')); const li = document.createElement('li'); li.innerHTML = name + ': <b class="' + (ok ? 'ok' : 'no') + '">' + (ok ? '됨' : '안 됨') + '</b>' + (note ? ' <span class="n">(' + note + ')</span>' : ''); document.getElementById('l').appendChild(li); };
  add('보안 연결로 인식', window.isSecureContext === true, location.protocol.replace(':', ''));
  let enc = 'VideoEncoder' in window, note = enc ? '' : '기능 없음';
  if (enc){ try{ const s = await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 720, height: 1280, bitrate: 4e6, framerate: 30 }); enc = !!(s && s.supported); note = enc ? 'H.264 720×1280' : 'H.264 720×1280 을 지원하지 않음'; }catch(e){ enc = false; note = '확인 중 오류'; } }
  add('영상 인코더(저장)', enc, note);
  add('영상 디코더(바로 풀기)', 'VideoDecoder' in window, '');
  add('장면 알림', 'requestVideoFrameCallback' in HTMLVideoElement.prototype, '');
  add('클립보드(복사 단추)', !!(navigator.clipboard && navigator.clipboard.writeText), '실제로 되는지는 아래 단추로');
  R.push('손가락 화면: ' + (matchMedia('(pointer:coarse)').matches ? '예' : '아니오') + ' · 메모리 ' + (navigator.deviceMemory || '모름') + 'GB');
  R.push('브라우저: ' + navigator.userAgent);
  document.getElementById('t').value = 'RUPPELL 폰 확인 ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + '\\n' + R.join('\\n');
  document.getElementById('c').onclick = async () => { const o = document.getElementById('cr'); try{ await navigator.clipboard.writeText(document.getElementById('t').value); o.textContent = '복사됐습니다. 메모장이나 카카오톡에 붙여 넣어 보세요.'; }catch(e){ o.textContent = '복사가 막혀 있습니다. 위 글 상자를 길게 눌러 직접 복사해 주세요.'; } };
})();
</script></html>`;

function main(){
  const want = process.argv[2] || process.env.PHONE_TEST_HOST || '';
  const all = Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address), homes = all.filter(isHome);
  let ip = '';
  if (want){ if (want !== '127.0.0.1' && !(homes.includes(want))){ console.log('"' + want + '" 는 이 컴퓨터의 집 네트워크 주소가 아닙니다. 쓸 수 있는 주소: ' + (homes.join(', ') || '없음')); process.exit(1); } ip = want; }
  else if (homes.length === 1) ip = homes[0];
  else if (!homes.length){ console.log('집 와이파이(또는 공유기 유선)에 연결돼 있지 않습니다. 연결한 뒤 다시 실행해 주세요.' + (all.length ? ' (지금 주소 ' + all.join(', ') + ' 는 집 네트워크 주소가 아니라서 열지 않습니다)' : '')); process.exit(1); }
  else { console.log('이 컴퓨터에 집 네트워크 주소가 여럿입니다. 폰과 같은 와이파이의 주소 하나를 골라 다시 실행해 주세요.'); for (const h of homes) console.log('  node tools/phone-test.mjs ' + h); process.exit(1); }
  const key = path.join(dir, 'key.pem'), crt = path.join(dir, 'cert.pem'), made = path.join(dir, 'ips.txt');
  const fresh = () => { try{ return fs.readFileSync(made, 'utf8') === ip && new crypto.X509Certificate(fs.readFileSync(crt)).validTo && new Date(new crypto.X509Certificate(fs.readFileSync(crt)).validTo) > new Date(Date.now() + 3600_000); }catch(e){ return false; } };
  if (!fs.existsSync(key) || !fresh()){
    fs.mkdirSync(dir, { recursive: true });
    let ok = false;
    for (const b of ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe', 'C:/Program Files/Git/mingw64/bin/openssl.exe']){
      try{ execFileSync(b, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '7', '-subj', '/CN=ruppell-phone-test', '-addext', 'subjectAltName=IP:' + ip], { stdio: 'pipe' }); ok = true; break; }catch(e){}
    }
    if (!ok){ console.log('인증서를 만들지 못했습니다(openssl 을 찾지 못함). Claude 에게 "폰 테스트 인증서 만들어 줘"라고 해 주세요.'); process.exit(1); }
    fs.writeFileSync(made, ip);
  }
  const finger = new crypto.X509Certificate(fs.readFileSync(crt)).fingerprint256, files = fileList(), base = 'https://' + ip + ':' + port + '/';
  const models = [...files].filter(f => f.startsWith('/video/models/')).length;
  const guard = (req, res) => {
    if (!(isHome(req.socket.remoteAddress) || (ip === '127.0.0.1' && /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '')))){ res.writeHead(403).end(); return false; }
    if (req.method !== 'GET' && req.method !== 'HEAD'){ res.writeHead(405).end(); return false; }
    return true;
  };
  const send = (req, res, type, body) => { res.writeHead(200, { 'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : body); };
  const pathOf = req => { try{ return decodeURIComponent(new URL(req.url, 'https://x').pathname); }catch(e){ return null; } };
  const s1 = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (req, res) => {
    if (!guard(req, res)) return;
    let p = pathOf(req); if (p === null){ res.writeHead(400).end(); return; }
    if (p === '/check'){ send(req, res, types['.html'], checkPage(true, base, finger)); return; }
    if (p.endsWith('/')) p += 'index.html';
    if (!files.has(p)){ res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
    const file = path.join(root, p);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()){ res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    });
  });
  // 연결 확인용(일반 연결): 확인 화면 하나만 내준다
  const s2 = http.createServer((req, res) => {
    if (!guard(req, res)) return;
    const p = pathOf(req);
    if (p === '/' || p === '/check') send(req, res, types['.html'], checkPage(false, base, finger)); else res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  });
  const fail = e => { console.log(e && e.code === 'EADDRINUSE' ? '이미 켜져 있습니다(같은 번호를 쓰는 창이 있음). 그 창을 닫고 다시 실행해 주세요.' : '서버를 켜지 못했습니다: ' + (e && e.code)); process.exit(1); };
  s1.on('error', fail); s2.on('error', fail);
  s1.listen(port, ip, () => s2.listen(port2, ip, () => {
    console.log('폰 확인용 서버를 켰습니다. 이 컴퓨터의 집 네트워크 주소 ' + ip + ' 에서만, 사이트 파일 ' + files.size + '개(분석 모델 ' + models + '개 포함)만 내줍니다.');
    if (!models) console.log('※ video/models 폴더에 분석 모델이 없습니다. 이대로는 폰에서 분석이 되지 않습니다.');
    console.log('');
    console.log('1) 연결 확인(경고 없음)  http://' + ip + ':' + port2 + '/');
    console.log('2) 보안 연결 확인        ' + base + 'check');
    console.log('3) 영상 분석             ' + base + 'video/');
    console.log('');
    console.log('2)를 열 때 폰이 "이 연결은 비공개 연결이 아닙니다" 경고를 띄웁니다(이 컴퓨터가 직접 만든 인증서라서).');
    console.log('그냥 넘기지 말고, 경고 화면의 인증서 보기에서 "SHA-256 지문"이 아래와 같은지 확인한 뒤에만 여세요. 다르거나 볼 수 없으면 열지 마세요.');
    console.log('  이 컴퓨터 인증서의 SHA-256 지문: ' + finger);
    console.log('');
    console.log('끄려면 이 창에서 Ctrl+C. 2시간 뒤에는 저절로 꺼집니다. 이 서버는 사이트를 인터넷에 올리지 않습니다.');
  }));
  setTimeout(() => { console.log('2시간이 지나 서버를 껐습니다.'); process.exit(0); }, 2 * 3600_000);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
