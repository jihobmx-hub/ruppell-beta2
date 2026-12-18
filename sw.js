// 루펠 앱(PWA) 서비스 워커. 2026-12-18
// 하는 일은 하나: 페이지를 열 때 인터넷이 끊겨 있으면 "연결을 확인해 주십시오" 화면을 보여 준다.
// 아무것도 저장(캐시)하지 않는다 → 사이트를 고치면 앱에도 바로 반영된다.
// 영상 분석(/video/), 로그인·영상·사진 같은 다른 요청은 건드리지 않는다.
const OFFLINE = '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>RUPPELL</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#000;color:#fff;font-family:sans-serif;text-align:center;padding:24px">' +
  '<div><p style="font-size:20px;font-weight:700;margin:0 0 8px">인터넷 연결을 확인해 주십시오</p>' +
  '<p style="color:#A2CAFC;margin:0 0 20px">연결되면 다시 열립니다.</p>' +
  '<button onclick="location.reload()" style="font:inherit;font-weight:700;background:#1f4fff;color:#fff;border:0;padding:14px 24px">다시 열기</button></div></body></html>';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.mode !== 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname.startsWith('/video/')) return;
  e.respondWith(fetch(r).catch(() => new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
