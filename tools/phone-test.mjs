// 아이폰·안드로이드에서 "올리기 전" 수정본을 확인하는 비공개 서버. 인터넷에 올리지 않는다: 같은 와이파이에 있는 기기만 이 컴퓨터에 접속한다.
//   실행:  node tools/phone-test.mjs      (끄기: Ctrl+C. 2시간 뒤에는 저절로 꺼진다)
// 영상 분석은 폰 브라우저 안에서만 돌아가므로, 폰의 영상이 이 컴퓨터나 밖으로 전송되지 않는다(이 서버는 GET 으로 사이트 파일만 내준다).
// 영상 저장(WebCodecs)은 https 에서만 동작해서, 이 컴퓨터 전용 인증서를 만들어 쓴다 → 폰에서 처음 열 때 "안전하지 않음" 경고가 나온다(직접 만든 인증서라서 나오는 경고).
// 인증서와 열쇠는 measurements/phone-cert/ 에 둔다(깃에 올라가지 않는 폴더).
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8443), dir = path.join(root, 'measurements', 'phone-cert');
const ips = Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
if (!ips.length){ console.log('와이파이(또는 유선 인터넷)에 연결돼 있지 않습니다. 연결한 뒤 다시 실행해 주세요.'); process.exit(1); }
const key = path.join(dir, 'key.pem'), crt = path.join(dir, 'cert.pem'), made = path.join(dir, 'ips.txt');
if (!fs.existsSync(key) || !fs.existsSync(crt) || fs.readFileSync(made, 'utf8') !== ips.join(',')){
  fs.mkdirSync(dir, { recursive: true });
  const bins = ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe', 'C:/Program Files/Git/mingw64/bin/openssl.exe'];
  let ok = false;
  for (const b of bins){
    try{ execFileSync(b, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '30', '-subj', '/CN=ruppell-phone-test', '-addext', 'subjectAltName=' + ips.map(i => 'IP:' + i).join(',')], { stdio: 'pipe' }); ok = true; break; }catch(e){}
  }
  if (!ok){ console.log('인증서를 만들지 못했습니다(openssl 을 찾지 못함). Claude 에게 "폰 테스트 인증서 만들어 줘"라고 해 주세요.'); process.exit(1); }
  fs.writeFileSync(made, ips.join(','));
}
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.json':'application/json', '.wasm':'application/wasm' };
// 사이트에 실제로 올라가는 것만 내준다: 맨 위의 index.html·그림, 그리고 video/ 폴더. 그 밖(.git, tests, measurements, src …)은 내주지 않는다.
const allowed = p => /^\/(index\.html|[A-Za-z0-9_-]+\.(png|jpg|webp))$/.test(p) || (/^\/video\/[A-Za-z0-9._\/-]+$/.test(p) && !p.includes('..'));
const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (req, res) => {
  let p; try{ p = decodeURIComponent(new URL(req.url, 'https://x').pathname); }catch(e){ res.writeHead(400).end(); return; }
  if (p.endsWith('/')) p += 'index.html';
  if (req.method !== 'GET' && req.method !== 'HEAD'){ res.writeHead(405).end(); return; }
  const file = path.join(root, p);
  if (!allowed(p) || !file.startsWith(root + path.sep)){ res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()){ res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  });
});
server.listen(port, '0.0.0.0', () => {
  console.log('폰 확인용 서버를 켰습니다. 폰을 이 컴퓨터와 같은 와이파이에 연결하고, 아래 주소를 폰 브라우저 주소창에 적어 주세요.');
  for (const i of ips) console.log('  홈페이지   https://' + i + ':' + port + '/\n  영상 분석  https://' + i + ':' + port + '/video/');
  console.log('처음 열면 "연결이 비공개가 아닙니다" 경고가 나옵니다 → [세부사항 보기] → [이 웹 사이트 방문].');
  console.log('끄려면 이 창에서 Ctrl+C. 2시간 뒤에는 저절로 꺼집니다.');
});
setTimeout(() => { console.log('2시간이 지나 서버를 껐습니다.'); process.exit(0); }, 2 * 3600_000);
