// 영상 분석 화면이 뜨는지만 보는 빠른 검사(영상 파일 없이). 실제 분석은 video-full.spec.mjs.
import { test, expect } from '@playwright/test';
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

test('영상 분석 화면은 영상이나 분석 결과를 밖으로 보내지 않는다(받기만 한다)', async ({ page }) => {
  const notGet = [];
  page.on('request', r => { if (r.method() !== 'GET') notGet.push(r.method() + ' ' + r.url()); });
  await page.goto('./video/');
  await page.waitForTimeout(3000);
  expect(notGet).toEqual([]);
});

test('바깥에서 받는 라이브러리는 버전이 고정되어 있다', async ({ page }) => {
  const urls = [];
  page.on('request', r => { if (/cdn\.jsdelivr\.net/.test(r.url())) urls.push(r.url()); });
  await page.goto('./video/');
  await page.waitForTimeout(3000);
  expect(urls.length).toBeGreaterThan(0);
  for (const u of urls) expect(u, '버전 없는 주소: ' + u).not.toMatch(/@latest/);
});
