import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// src/data.txt 를 읽어 { 이름: 값 } 으로 돌려준다. 테스트는 가격을 직접 적지 않고 여기서 읽는다.
export function readData() {
  const out = {};
  for (const raw of fs.readFileSync(path.join(ROOT, 'src', 'data.txt'), 'utf8').split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    out[line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
  }
  return out;
}

export const COUNTS_URL = /script\.google\.com\/macros\//;

// 현재 인원을 구글 시트 대신 정해 둔 값으로 돌려준다(테스트가 실제 시트에 기대지 않게).
export async function mockCounts(page, counts = { beginner: 0, intermediate: 0, elite: 1, balance13: 0, balance47: 0 }) {
  await page.route(COUNTS_URL, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, counts }) }));
}

// 페이지에서 난 오류를 모은다.
export function collectErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return errors;
}

export async function noSideScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}
