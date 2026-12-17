// 실제 영상으로 분석 → 고스트 → 저장까지. 오래 걸리고 영상 파일이 필요해서 따로 돌린다.
//   실행(PowerShell):  $env:RUPPELL_TEST_VIDEO='C:\경로\영상.mp4'; npm run test:video
// 영상은 저장소에 넣지 않는다(공개 저장소, 강습생 영상 금지).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const VIDEO = process.env.RUPPELL_TEST_VIDEO;

test('영상 넣기 → 분석 → 고스트 → mp4 저장', async ({ page }) => {
  test.skip(!VIDEO || !fs.existsSync(VIDEO), 'RUPPELL_TEST_VIDEO 에 영상 경로를 넣어야 돕니다');
  const errors = [], notGet = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() !== 'GET') notGet.push(r.method() + ' ' + r.url()); });
  await page.goto('./video/' + (process.env.RUPPELL_TEST_MODEL ? '?model=' + process.env.RUPPELL_TEST_MODEL : ''));
  await page.locator('#file').setInputFiles(VIDEO);
  await expect(page.locator('#trim')).toBeVisible({ timeout: 5 * 60_000 });      // 모델을 다 받아야 구간 정하기가 뜬다
  await page.locator('#go').click();
  await expect(page.locator('#saveC')).toBeVisible({ timeout: 10 * 60_000 });    // 분석이 끝나면 저장 칸이 뜬다
  await expect(page.locator('#tGhost')).toBeChecked();
  // 저장 속도: 1배·0.5배·0.25배(3차에 1배를 없앴다가 2026-12-17 아이폰 시험 뒤 대표 결정으로 다시 넣었다. 처음 고른 값은 0.5배)
  expect(await page.locator('#saveSp option').evaluateAll(o => o.map(x => x.value).sort())).toEqual(['0.25', '0.5', '1']);
  expect(await page.locator('#saveSp').inputValue()).toBe('0.5');
  await page.locator('#saveSp').selectOption('0.5');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5 * 60_000 }),
    page.locator('#saveGo').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ruppell-ghost-\d{8}-\d{4}\.mp4$/);
  const file = await download.path();
  expect(fs.statSync(file).size).toBeGreaterThan(100_000);
  expect(await page.evaluate(() => window.__serr || null)).toBeNull();
  // 다른 영상 넣기 → 처음 화면으로 돌아오는지(반복 실행)
  await page.locator('#other').click();
  expect(notGet, '영상·결과를 밖으로 보내면 안 됨').toEqual([]);
  expect(errors).toEqual([]);
});
