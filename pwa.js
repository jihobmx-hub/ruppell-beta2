// 루펠 앱(PWA): 서비스 워커 등록과 "앱으로 설치" 단추 준비. 2026-12-18
(function () {
  var me = document.currentScript;
  window.RUPPELL_PWA = {
    standalone: function () { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; },
    ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    prompt: null
  };
  addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    RUPPELL_PWA.prompt = e;
    dispatchEvent(new Event('ruppell-pwa'));
  });
  addEventListener('appinstalled', function () { RUPPELL_PWA.prompt = null; dispatchEvent(new Event('ruppell-pwa')); });
  if (!('serviceWorker' in navigator)) return;
  // 자동 검사(Playwright)에서는 끈다: 검사가 요청을 가로채는 것과 부딪힌다. ?sw=1 이면 검사에서도 켠다.
  if (navigator.webdriver && !/[?&]sw=1\b/.test(location.search)) return;
  addEventListener('load', function () {
    navigator.serviceWorker.register(new URL('sw.js', me.src)).catch(function () {});
  });
})();
