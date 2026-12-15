# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: video-page.spec.mjs >> 바깥에서 받는 라이브러리는 버전이 고정되어 있다
- Location: tests\video-page.spec.mjs:26:1

# Error details

```
Error: 버전 없는 주소: https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs

expect(received).not.toMatch(expected)

Expected pattern: not /@latest/
Received string:      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs"
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - link "루펠 홈페이지" [ref=e3] [cursor=pointer]:
      - /url: /
      - img "RUPPELL" [ref=e4]
    - generic [ref=e5]:
      - generic [ref=e6]: RUPPELL VIDEO SYSTEM
      - generic [ref=e7]: 루펠 비디오 시스템
    - generic [ref=e8]: 시험판
  - main [ref=e9]:
    - navigation "현재 위치" [ref=e10]:
      - link "홈" [ref=e11] [cursor=pointer]:
        - /url: /
      - generic [ref=e12]: /
      - generic [ref=e13]: 영상 분석
    - generic [ref=e14] [cursor=pointer]:
      - generic [ref=e15]: VIDEO ANALYSIS · ONLINE COACHING
      - heading "라이딩 영상을 동작으로 분석합니다" [level=1] [ref=e16]: 라이딩 영상을동작으로 분석합니다
      - paragraph [ref=e17]: 영상 속 라이더의 몸 뼈대와 머리 방향을 영상 위에 그려 줍니다. 느린 재생과 한 장면씩 넘기기로 동작을 확인하실 수 있습니다.
      - generic [ref=e18]: 영상 고르기
      - text: 눌러서 고르거나 끌어다 놓으면 됩니다.
      - list [ref=e19]:
        - listitem [ref=e20]: 몸 뼈대
        - listitem [ref=e22]: 머리 방향
      - generic [ref=e24]: 영상은 이 기기 안에서만 처리되고 어디에도 올라가지 않습니다.
    - generic [ref=e25]: 분석 도구를 불러오는 중입니다. 처음 한 번은 시간이 걸립니다.
  - contentinfo [ref=e26]: TEAM RUPPELL · 헤드 코치 이지호
```

# Test source

```ts
  1  | // 영상 분석 화면이 뜨는지만 보는 빠른 검사(영상 파일 없이). 실제 분석은 video-full.spec.mjs.
  2  | import { test, expect } from '@playwright/test';
  3  | import { noSideScroll } from './helpers.mjs';
  4  | 
  5  | test('영상 분석 화면이 뜨고, 홈으로 가는 길이 있다', async ({ page }) => {
  6  |   const errors = [];
  7  |   page.on('pageerror', e => errors.push(e.message));
  8  |   await page.goto('./video/');
  9  |   await expect(page.locator('#drop h1')).toBeVisible();
  10 |   await expect(page.locator('#drop .priv')).toContainText('이 기기 안에서만');
  11 |   await expect(page.locator('header a.hm')).toHaveAttribute('href', '../');
  12 |   await expect(page.locator('nav.crumb a')).toHaveAttribute('href', '../');
  13 |   await expect(page.locator('#saveC')).toBeHidden();
  14 |   expect(await noSideScroll(page)).toBe(true);
  15 |   expect(errors).toEqual([]);
  16 | });
  17 | 
  18 | test('영상 분석 화면은 영상이나 분석 결과를 밖으로 보내지 않는다(받기만 한다)', async ({ page }) => {
  19 |   const notGet = [];
  20 |   page.on('request', r => { if (r.method() !== 'GET') notGet.push(r.method() + ' ' + r.url()); });
  21 |   await page.goto('./video/');
  22 |   await page.waitForTimeout(3000);
  23 |   expect(notGet).toEqual([]);
  24 | });
  25 | 
  26 | test('바깥에서 받는 라이브러리는 버전이 고정되어 있다', async ({ page }) => {
  27 |   const urls = [];
  28 |   page.on('request', r => { if (/cdn\.jsdelivr\.net/.test(r.url())) urls.push(r.url()); });
  29 |   await page.goto('./video/');
  30 |   await page.waitForTimeout(3000);
  31 |   expect(urls.length).toBeGreaterThan(0);
> 32 |   for (const u of urls) expect(u, '버전 없는 주소: ' + u).not.toMatch(/@latest/);
     |                                                         ^ Error: 버전 없는 주소: https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs
  33 | });
  34 | 
```