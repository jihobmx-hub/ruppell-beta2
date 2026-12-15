// 분석 도구(라이브러리·모델) 받기 검사. 영상 없이 저장소의 사진 한 장으로 돈다(사진을 넣어도 분석 도구를 받는다).
// 빠른 모델(55MB)을 이 컴퓨터의 테스트 서버에서 받는다. 라이브러리는 실제 CDN 에서 받으므로 인터넷이 필요하다.
import { test, expect } from '@playwright/test';

const PHOTO = 'coach-waist.jpg';
const M = /rtmpose-m-halpe26\.onnx/;
const pick = page => page.locator('#file').setInputFiles(PHOTO);
const engine = page => page.evaluate(() => window.__engine);
const waitEngine = (page, state, timeout = 120_000) => page.waitForFunction(s => window.__engine === s, state, { timeout });

test.describe.configure({ timeout: 4 * 60_000 });

test('사진을 넣으면 받기 시작하고 진행률이 보이며, 끝나면 분석한다. 다시 열면 보관해 둔 것을 쓴다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const model = []; page.on('request', r => { if (M.test(r.url())) model.push(r.url()); });
  // 받는 속도를 늦춰 진행률 글자를 볼 수 있게 한다
  await page.route(M, async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
  await page.goto('./video/?model=m');
  await pick(page);
  await expect(page.locator('#mact')).toBeVisible();
  await expect(page.locator('#mstop')).toBeVisible();
  await waitEngine(page, 'ok');
  expect(model.length).toBe(1);
  expect(await page.evaluate(() => window.__model)).toBe('m-256');
  expect(['webgpu', 'wasm', 'wasm(fallback)']).toContain(await page.evaluate(() => window.__ep));
  await expect(page.locator('#mact')).toBeHidden();
  // 같은 모델을 다시 열라고 여러 번 불러도 다시 받지 않는다
  await page.evaluate(async () => { await Promise.all([window.__start(), window.__start(), window.__start()]); });
  expect(model.length).toBe(1);
  // 새로 고침: 보관함에서 꺼내 쓴다(모델 요청 없음). 처음 안내도 '받습니다'가 아니다
  await page.unroute(M);
  await page.reload();
  await expect(page.locator('#msg')).toHaveText('영상을 넣어 주세요.');
  await pick(page);
  await waitEngine(page, 'ok');
  expect(model.length).toBe(1);
  expect(errors).toEqual([]);
});

test('받는 중에 멈출 수 있고, 다시 시도하면 이어진다', async ({ page }) => {
  await page.route(M, async route => { await new Promise(r => setTimeout(r, 4000)); await route.continue().catch(() => {}); });   // 멈춘 요청은 이어 줄 수 없다(정상)
  await page.goto('./video/?model=m');
  await pick(page);
  await expect(page.locator('#mstop')).toBeVisible();
  await page.locator('#mstop').click();
  await waitEngine(page, 'fail', 20_000);
  await expect(page.locator('#msg')).toContainText('받기를 멈췄습니다');
  await expect(page.locator('#mretry')).toBeVisible();
  await page.unroute(M);
  await page.locator('#mretry').click();
  await waitEngine(page, 'ok');
});

test('라이브러리 서버(CDN)가 안 될 때: 화면이 멈추지 않고 안내와 다시 시도가 나온다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route(/cdn\.jsdelivr\.net/, route => route.abort());
  await page.goto('./video/?model=m');
  await expect(page.locator('#drop h1')).toBeVisible();          // CDN 이 죽어도 화면은 뜬다
  await pick(page);
  await waitEngine(page, 'fail', 30_000);
  await expect(page.locator('#msg')).toContainText('분석 도구를 받지 못했습니다');
  await expect(page.locator('#mretry')).toBeVisible();
  await expect(page.locator('#pic')).toBeVisible();              // 넣은 사진은 그대로 보인다
  await page.unroute(/cdn\.jsdelivr\.net/);
  await page.locator('#mretry').click();
  await waitEngine(page, 'ok');
  expect(errors).toEqual([]);
});

test('모델 서버가 끊길 때: 몇 번 다시 해 보고, 안 되면 안내한다', async ({ page }) => {
  test.setTimeout(3 * 60_000);
  let n = 0;
  await page.route(M, route => { n++; route.abort('connectionreset'); });
  await page.goto('./video/?model=m');
  await pick(page);
  await waitEngine(page, 'fail', 120_000);
  await expect(page.locator('#msg')).toContainText('분석 도구를 받지 못했습니다');
  expect(n).toBeGreaterThan(1);       // 한 번에 포기하지 않는다
  expect(n).toBeLessThanOrEqual(8);   // 끝없이 되풀이하지도 않는다
});

test('받은 모델이 원본과 다르면 쓰지 않고 보관하지도 않는다(두 번만 받아 본다)', async ({ page }) => {
  let n = 0;
  await page.route(M, route => { n++; route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.alloc(55685444, 7) }); });
  await page.goto('./video/?model=m');
  await pick(page);
  await waitEngine(page, 'fail', 120_000);
  await expect(page.locator('#msg')).toContainText('원본과 달라');
  expect(n).toBe(2);
  expect(await page.evaluate(async () => (await (await caches.open('ruppell-models-2')).keys()).filter(k => /rtmpose-m/.test(k.url)).length)).toBe(0);
});

test('보관함의 모델이 깨져 있으면 지우고 새로 받는다', async ({ page }) => {
  const model = []; page.on('request', r => { if (M.test(r.url())) model.push(r.url()); });
  await page.goto('./video/?model=m');
  // 크기는 맞지만 내용이 깨진 파일을 보관함에 넣어 둔다
  await page.evaluate(async () => {
    const url = new URL('models/rtmpose-m-halpe26.onnx', location.href).href + '?v=26f3a19e6130';
    await (await caches.open('ruppell-models-2')).put(url, new Response(new Uint8Array(55685444)));
  });
  await pick(page);
  await waitEngine(page, 'ok');
  expect(model.length).toBe(1);        // 깨진 것을 알아채고 한 번 새로 받았다
  expect(await page.evaluate(() => window.__model)).toBe('m-256');
});

test('예전 보관함(ruppell-models-1)에 받아 둔 모델은 다시 받지 않고 옮겨 쓴다', async ({ page }) => {
  await page.goto('./video/?model=m');
  await page.evaluate(async () => {
    const url = new URL('models/rtmpose-m-halpe26.onnx', location.href).href;
    await (await caches.open('ruppell-models-1')).put(url, await fetch(url));
  });
  const model = []; page.on('request', r => { if (M.test(r.url())) model.push(r.url()); });
  await pick(page);
  await waitEngine(page, 'ok');
  expect(model.length).toBe(0);
  expect(await page.evaluate(() => caches.has('ruppell-models-1'))).toBe(false);
  expect(await page.evaluate(async () => (await (await caches.open('ruppell-models-2')).keys()).some(k => /rtmpose-m/.test(k.url)))).toBe(true);
});

test('보관함에 저장하지 못해도(저장 공간 부족) 분석은 된다', async ({ page }) => {
  await page.addInitScript(() => { Cache.prototype.put = () => Promise.reject(new DOMException('quota', 'QuotaExceededError')); });
  await page.goto('./video/?model=m');
  await pick(page);
  await waitEngine(page, 'ok');
});

test('그래픽 가속 없이(WASM)도 열린다', async ({ page }) => {
  await page.goto('./video/?model=m&ep=wasm');
  await pick(page);
  await waitEngine(page, 'ok');
  expect(await page.evaluate(() => window.__ep)).toBe('wasm');
});

test('정밀 모델을 열다가 브라우저가 꺼진 적이 있으면, 자동은 빠른 모델을 고르고 그 사실을 알린다', async ({ page }) => {
  await page.goto('./video/');
  await page.evaluate(() => localStorage.setItem('ruppell-model-opening', 'l'));
  await page.reload();
  await expect(page.locator('#msg')).toContainText('약 72MB');        // 받을 용량 안내도 빠른 모델 기준(모델 56MB + 사람 찾기 모델 7MB + 라이브러리 9MB)
  await pick(page);
  await waitEngine(page, 'ok');
  expect(await page.evaluate(() => window.__model)).toBe('m-256');
  await expect(page.locator('#msg')).toContainText('지난번에 정밀 모델을 열다가 멈춰서');
  // 직접 정밀 모델을 고르는 길은 막지 않는다
  await expect(page.locator('#mdl option[value="l"]')).toHaveCount(1);
});
