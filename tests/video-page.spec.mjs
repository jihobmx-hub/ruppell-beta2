// 영상 분석 화면이 뜨는지만 보는 빠른 검사(영상 파일 없이). 분석 도구 받기는 video-engine.spec.mjs, 실제 분석·저장은 video-full / video-quality.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { noSideScroll } from './helpers.mjs';

test('영상 분석 화면이 뜨고, 홈으로 가는 길이 있다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('./video/');
  await expect(page.locator('#drop h1')).toBeVisible();
  await expect(page.locator('#drop .priv')).toContainText('이 기기 안에서만');
  await expect(page.locator('header a.hm')).toHaveAttribute('href', '../');
  await expect(page.locator('nav.crumb a')).toHaveAttribute('href', '../');
  await expect(page.locator('#saveC')).toBeHidden();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('화면을 열기만 해서는 분석 도구와 모델을 받지 않고, 얼마나 받는지 먼저 알린다', async ({ page }) => {
  const heavy = [];
  page.on('request', r => { if (/cdn\.jsdelivr\.net|storage\.googleapis\.com|\/models\//.test(r.url())) heavy.push(r.url()); });
  await page.goto('./video/');
  await page.waitForTimeout(3000);
  expect(heavy, '영상을 고르기 전에 받으면 안 됨').toEqual([]);
  await expect(page.locator('#msg')).toContainText(/약 \d+MB/);
  await expect(page.locator('#mact')).toBeHidden();
  expect(await page.evaluate(() => window.__engine)).toBe('idle');
});

test('영상 분석 화면은 영상이나 분석 결과를 밖으로 보내지 않는다(받기만 한다)', async ({ page }) => {
  const notGet = [];
  page.on('request', r => { if (r.method() !== 'GET') notGet.push(r.method() + ' ' + r.url()); });
  await page.goto('./video/');
  await page.waitForTimeout(3000);
  expect(notGet).toEqual([]);
});

test('바깥에서 받는 라이브러리는 버전이 고정되어 있다', async () => {
  const src = fs.readFileSync('video/app.js', 'utf8') + fs.readFileSync('video/index.html', 'utf8');
  const urls = src.match(/https:\/\/cdn\.jsdelivr\.net\/npm\/[^'"\s)]+/g) || [];
  expect(urls.length).toBeGreaterThan(0);
  for (const u of urls){
    expect(u, '버전 없는 주소: ' + u).not.toMatch(/@latest/);
    expect(u, '버전 없는 주소: ' + u).toMatch(/\/npm\/(@[\w-]+\/)?[\w.-]+@\d+\.\d+\.\d+/);
  }
});

test('주소에 ?src= 를 붙여도 바깥 영상을 불러오지 않는다', async ({ page }) => {
  const out = [];
  page.on('request', r => { if (new URL(r.url()).hostname === 'example.com') out.push(r.url()); });   // 화면 주소의 ? 뒤 글자가 아니라, 실제로 그 서버에 가는 요청만 센다
  await page.goto('./video/?src=https://example.com/x.mp4');
  await page.waitForTimeout(1500);
  expect(out).toEqual([]);
  expect(await page.locator('#vid').getAttribute('src')).toBeNull();
});

test('영상·사진이 아닌 파일을 넣으면 안내하고, 분석 도구를 받지 않는다', async ({ page }) => {
  await page.goto('./video/');
  await page.locator('#file').setInputFiles({ name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#msg')).toContainText('영상이나 사진 파일만');
  expect(await page.evaluate(() => window.__engine)).toBe('idle');
});

test('통신할 수 있는 곳을 정해 두었다: 구글로 가는 사용 기록(odml)은 막힌다', async ({ page }) => {
  await page.goto('./video/');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  expect(csp).not.toMatch(/odml|\*/);       // odml 이나 "아무 데나(*)"를 허용하지 않는다
  // 실제로 막히는지: 허용한 곳은 되고, 사용 기록 서버로는 요청이 나가지 않는다
  const sent = []; page.on('request', r => { if (/odml\.pa\.googleapis\.com/.test(r.url())) sent.push(r.url()); });
  const r = await page.evaluate(async () => {
    const tryPost = () => fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST', body: 'x' }).then(() => 'sent', () => 'blocked');
    return { log: await tryPost(), own: await fetch('style.css').then(x => x.ok, () => false) };
  });
  expect(r.log).toBe('blocked');
  expect(r.own).toBe(true);
  expect(sent).toEqual([]);
});

// (2026-12-18) MY RUPPELL을 홈페이지에 합침. 영상 분석은 헤드 코치만 쓴다(video/gate.js).
// 자동 검사 주소(127.0.0.1)에서는 잠금이 꺼져 있으므로, 잠금을 보는 검사는 주소 끝에 ?gate=1 을 붙여 켠다.
test('홈페이지 메뉴에는 MY RUPPELL이 있고 영상 분석으로 가는 길은 없다', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('header.nav .mn a[href="my/"]')).toHaveText('MY RUPPELL');
  await expect(page.locator('#side nav a[href="my/"]')).toHaveCount(1);
  await expect(page.locator('a[href^="video"]')).toHaveCount(0);
});

test('영상 분석 잠금: 헤드 코치 표시가 없으면 MY RUPPELL 로그인으로 보내고, 있으면 연다', async ({ page }) => {
  const out = [];
  page.on('request', r => { if (!/^http:\/\/127\.0\.0\.1[:/]|^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//.test(r.url())) out.push(r.url()); });
  await page.goto('./video/?gate=1');
  await page.waitForURL(/\/my\/#admin$/);
  await expect(page.locator('#app h1')).toHaveText('관리자');
  await page.evaluate(() => localStorage.setItem('ruppell-coach', '1'));   // 예전 표시(브라우저에 오래 남는 칸)로는 열리지 않는다
  await page.goto('./video/?gate=1');
  await page.waitForURL(/\/my\/#admin$/);
  await page.evaluate(() => sessionStorage.setItem('ruppell-coach', '1'));
  await page.goto('./video/?gate=1');
  await expect(page.locator('#drop h1')).toBeVisible();
  expect(page.url()).toMatch(/\/video\/\?gate=1$/);
  expect(out, '잠금 확인이 바깥으로 무엇을 보내면 안 됨').toEqual([]);
});

test('MY RUPPELL: 홈페이지로 돌아가는 길이 있고, 로그인 전에는 헤드 코치 표시를 남기지 않는다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('./my/');
  await expect(page.locator('.nav a.lg')).toHaveAttribute('href', '../');
  await expect(page.locator('#app')).toContainText('카카오로 로그인');
  await expect(page.locator('#app a[href="#join"]')).toHaveText('회원가입');
  await expect(page.locator('.demo'), '예시 화면 띠가 실제 화면에 보이면 안 됨').toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('시안');
  expect(await page.evaluate(() => sessionStorage.getItem('ruppell-coach'))).toBeNull();
  expect(await noSideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('홈페이지의 회원가입 단추는 MY RUPPELL 회원가입 화면으로 바로 간다(동의 없이는 넘어가지 않는다)', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#side nav a[href="my/#join"]')).toHaveCount(1);
  await page.goto('./my/#join');
  await expect(page.locator('#app h1')).toHaveText('회원가입');
  await page.locator('[data-who="self"]').click();
  await page.locator('#app button[data-p="kakao"]').click();
  await expect(page.locator('#toast')).toContainText('동의');
  expect(page.url()).toMatch(/\/my\/#join$/);
});

test('관리자: 홈페이지 메뉴에 입구가 있고, 로그인 전에는 헤드 코치 로그인부터 요구한다(비밀번호가 페이지에 적혀 있지 않다)', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#side nav a[href="my/#admin"]')).toHaveText('관리자');
  await page.goto('./my/#admin');
  await expect(page.locator('#app h1')).toHaveText('관리자');
  await expect(page.locator('#app button[data-p="google"]')).toBeVisible();
  await expect(page.locator('#app input')).toHaveCount(0);
  for (const f of ['my/app.js', 'my/index.html', 'video/gate.js', 'index.html'])
    expect(fs.readFileSync(f, 'utf8'), f + ' 에 숫자 6자리 비밀번호처럼 보이는 값이 있으면 안 됨').not.toMatch(/pin[^\n]{0,40}['"][0-9]{6}['"]/i);
});

// 앱으로 설치(PWA), 2026-12-18 대표 요청
test('앱 설치: 홈페이지와 MY RUPPELL 에 앱 설명 파일과 아이콘이 있다', async ({ page, request }) => {
  for (const u of ['./', './my/']) {
    await page.goto(u);
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  }
  const href = await page.locator('link[rel="manifest"]').evaluate(l => l.href);
  const m = await (await request.get(href)).json();
  expect(m.name).toBe('RUPPELL');
  expect(m.start_url).toBe('/my/');
  expect(m.display).toBe('standalone');
  for (const ic of m.icons) {
    const r = await request.get('.' + ic.src);
    expect(r.status(), ic.src).toBe(200);
    const size = await page.evaluate(src => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth + 'x' + i.naturalHeight); i.onerror = () => res('err'); i.src = src; }), ic.src);
    expect(size, ic.src).toBe(ic.sizes);
  }
  expect(m.icons.some(i => i.purpose === 'maskable')).toBe(true);
});

test('앱 설치: 인터넷이 끊기면 안내 화면, 영상 분석은 건드리지 않는다', async ({ page, context }) => {
  await page.goto('./my/?sw=1');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto('./my/');
  await expect(page.locator('body')).toContainText('인터넷 연결을 확인해 주십시오');
  let videoErr = null;
  await page.goto('./video/').catch(e => { videoErr = e; });
  expect(videoErr, '/video/ 는 서비스 워커가 맡지 않는다').not.toBeNull();
  await context.setOffline(false);
  await page.goto('./my/');
  await expect(page.locator('#app h1')).toHaveText('MY RUPPELL');
  const sw = fs.readFileSync('sw.js', 'utf8');
  expect(sw).not.toMatch(/caches\.|cache\.put|addAll/);   // 아무것도 저장하지 않는다
});

test('앱 설치: MY RUPPELL 로그인 화면에 설치 안내, 설치 가능하면 단추', async ({ page }) => {
  await page.goto('./my/');
  const box = page.locator('#app .box', { hasText: '앱으로 설치' });
  await expect(box).toBeVisible();
  await expect(box.locator('[data-act="install"]')).toHaveCount(0);
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt');
    e.prompt = () => { window.__asked = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    dispatchEvent(e);
  });
  await box.locator('[data-act="install"]').click();
  expect(await page.evaluate(() => window.__asked)).toBe(true);
  await expect(page.locator('#app [data-act="install"]')).toHaveCount(0);
});
