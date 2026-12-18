// 테스트용 작은 파일 서버. 저장소 맨 위 폴더를 그대로 보여 준다(깃허브 페이지와 같은 방식). 설치할 것 없음.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8795);
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.onnx':'application/octet-stream', '.part1':'application/octet-stream', '.part2':'application/octet-stream', '.txt':'text/plain; charset=utf-8' };

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
    // (6차) 읽다가 오류가 나도(백신이 파일을 잠깐 잡고 있을 때 등) 서버가 꺼지지 않게 한다. 예전에는 이 오류를 받는 곳이 없어, 한 번 나면 서버가 통째로 꺼지고 남은 검사가 모두 '연결 거부'로 끝날 수 있었다.
    fs.createReadStream(file).on('error', e => { console.error('[serve] 읽기 오류 ' + (e.code || '') + ' ' + p); res.destroy(); }).pipe(res);
  });
}).on('clientError', (e, sock) => { try{ sock.destroy(); }catch(_){} }).listen(port, '127.0.0.1', () => console.log('serving ' + root + ' on http://127.0.0.1:' + port));
process.on('uncaughtException', e => console.error('[serve] 오류(서버는 계속 돕니다) ' + (e && e.code || e)));
