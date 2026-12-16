// 홈페이지 핵심 동작. pc(1366)와 phone(360) 두 크기로 돈다.
import { test, expect } from '@playwright/test';
import { readData, mockCounts, collectErrors, noSideScroll, COUNTS_URL } from './helpers.mjs';

const D = readData();
const VIEWS = ['home', 'offline', 'online', 'apply-offline', 'apply-online'];

test.beforeEach(async ({ page }) => { await mockCounts(page); });

test('처음 화면이 뜨고 오류가 없다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./');
  await expect(page.locator('#v-home h1')).toBeVisible();
  await expect(page.locator('#v-home h1')).toContainText('국가대표 출신 코치');
  await expect(page.locator('#v-home .door')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('홈페이지는 분석 모델을 받지 않는다', async ({ page }) => {
  const heavy = [];
  page.on('request', r => { if (/\/video\/|\.onnx|onnxruntime|mediapipe/.test(r.url())) heavy.push(r.url()); });
  await page.goto('./');
  for (const v of VIEWS) { await page.goto('./#' + v); await page.waitForTimeout(150); }
  expect(heavy).toEqual([]);
});

test('주소 끝 #으로 화면이 바뀐다', async ({ page }) => {
  await page.goto('./');
  for (const v of VIEWS) {
    await page.goto('./#' + v);
    for (const o of VIEWS) await expect(page.locator('#v-' + o)).toBeVisible({ visible: o === v });
  }
  await page.goto('./#없는화면');
  await expect(page.locator('#v-home')).toBeVisible();
});

test('대문의 문 두 개가 각 화면으로 간다', async ({ page }) => {
  await page.goto('./');
  await page.locator('#v-home .door[href="#offline"]').click();
  await expect(page.locator('#v-offline')).toBeVisible();
  await page.goto('./');
  await page.locator('#v-home .door[href="#online"]').click();
  await expect(page.locator('#v-online')).toBeVisible();
});

test('사이드 메뉴: 열기, 닫기, Esc, 항목 이동', async ({ page }) => {
  await page.goto('./');
  const side = page.locator('#side');
  await expect(side).toBeHidden();
  await page.locator('#mbtn').click();
  await expect(side).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(side).toBeHidden();
  await page.locator('#mbtn').click();
  await page.locator('#sclose').click();
  await expect(side).toBeHidden();
  await page.locator('#mbtn').click();
  await side.locator('a[href="#online"]').click();
  await expect(side).toBeHidden();
  await expect(page.locator('#v-online')).toBeVisible();
  await page.locator('#mbtn').click();
  await side.locator('a[href="#amb"]').click();
  await expect(page.locator('#v-home')).toBeVisible();
  await expect(page.locator('#amb')).toBeInViewport();
});

test('모든 화면에서 옆으로 넘치지 않는다', async ({ page }) => {
  await page.goto('./');
  for (const v of VIEWS) {
    await page.goto('./#' + v);
    await page.waitForTimeout(150);
    expect(await noSideScroll(page), v + ' 화면이 옆으로 넘침').toBe(true);
  }
  await page.goto('./#home');
  await page.locator('#mbtn').click();
  expect(await noSideScroll(page), '메뉴를 열었을 때 넘침').toBe(true);
});

test('가격이 data.txt 값 그대로 모든 자리에 나온다', async ({ page }) => {
  await page.goto('./#offline');
  const lad = page.locator('#lad button b');
  await expect(lad.nth(0)).toHaveText(D['정규_입문_가격'] + '만 원');
  await expect(lad.nth(1)).toHaveText(D['정규_중급_가격'] + '만 원');
  await expect(lad.nth(2)).toHaveText(D['정규_엘리트_가격'] + '만 원');
  await expect(lad.nth(3)).toHaveText(D['루펠원_가격'] + '만 원');
  const keys = ['입문', '중급', '엘리트'];
  for (const [block, disc] of [['off-free', '프리스타일'], ['off-race', '레이싱']]) {
    if (block === 'off-race') await page.locator('#tabs-off button[data-tab="off-race"]').click();
    const cards = page.locator('#' + block + ' .c');
    await expect(cards).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await expect(cards.nth(i).locator('.pr b')).toHaveText(D['정규_' + keys[i] + '_가격']);
      await expect(cards.nth(i).locator('.tm')).toContainText(D['정규_' + keys[i] + '_수업']);
      await expect(cards.nth(i).locator('.min b').first()).toHaveText(D[disc + '_' + keys[i] + '_최소'] + '명');
      await expect(cards.nth(i).locator('a.pick')).toHaveAttribute('data-c', new RegExp(D['정규_기간'] + ' ' + D['정규_' + keys[i] + '_가격'] + '만 원$'));
    }
  }
  await expect(page.locator('#one .pr b')).toHaveText(D['루펠원_가격']);
  await page.goto('./#online');
  const body = await page.locator('#v-online').innerText();
  for (const k of ['온라인_1건', '온라인_3건', '온라인_5건', '온라인_1개월']) expect(body, k).toContain(D[k]);
  await page.goto('./#apply-online');
  const form = await page.locator('#f-on').innerText();
  for (const k of ['온라인_1건', '온라인_3건', '온라인_5건', '온라인_1개월']) expect(form, k).toContain(D[k] + '원');
  expect(await page.content()).not.toContain('{{');
});

test('반 카드의 신청 버튼을 누르면 신청서에 종목과 반이 골라져 있다', async ({ page }) => {
  await page.goto('./#offline');
  await page.locator('#tabs-off button[data-tab="off-race"]').click();
  await page.locator('#off-race .c').nth(1).locator('a.pick').click();
  await expect(page.locator('#v-apply-offline')).toBeVisible();
  await expect(page.locator('#o-disc')).toHaveValue('BMX 레이싱');
  const want = '중급반 · ' + D['정규_기간'] + ' ' + D['정규_중급_가격'] + '만 원';
  await expect(page.locator('#o-class')).toHaveValue(want);
  await expect(page.locator('#sum-off')).toBeVisible();
  await expect(page.locator('#sum-off')).toContainText('BMX 레이싱 · ' + want + ' · 주 1회 ' + D['정규_중급_수업']);
});

test('정규 신청서: 종목에 맞는 반만 나온다', async ({ page }) => {
  await page.goto('./#apply-offline');
  const cls = page.locator('#o-class');
  await page.locator('#o-disc').selectOption('');
  await expect(cls).toBeDisabled();
  await page.locator('#o-disc').selectOption('밸런스바이크');
  await expect(cls.locator('option')).toHaveText(['골라 주십시오', '밸런스바이크반 1 ~ 3세', '밸런스바이크반 4 ~ 7세']);
  await page.locator('#o-disc').selectOption('BMX 프리스타일');
  await expect(cls.locator('option')).toHaveCount(6);
  await expect(cls.locator('option').nth(4)).toHaveText('엘리트반 · ' + D['정규_기간'] + ' ' + D['정규_엘리트_가격'] + '만 원');
  await expect(cls.locator('option').nth(5)).toContainText('루펠 원');
});

test('정규 신청서: 빈 채로는 넘어가지 않고, 다 채우면 완료 화면이 나온다(시안이라 실제 전송 없음)', async ({ page }) => {
  const sent = [];
  page.on('request', r => { if (r.method() !== 'GET') sent.push(r.method() + ' ' + r.url()); });
  await page.goto('./#apply-offline');
  const form = page.locator('#f-off'), done = page.locator('#v-apply-offline .done');
  await form.locator('button[type=submit]').click();
  await expect(form).toBeVisible();
  await expect(done).toBeHidden();
  await page.locator('#o-disc').selectOption('BMX 프리스타일');
  await page.locator('#o-class').selectOption({ index: 1 });
  await page.locator('#o-child').fill('시험');
  await page.locator('#o-age').fill('9');
  await page.locator('#o-phone').fill('010-0000-0000');
  await form.locator('button[type=submit]').click();
  await expect(done, '동의를 안 누르면 넘어가면 안 됨').toBeHidden();
  await page.locator('#o-agree').check();
  await form.locator('button[type=submit]').click();
  await expect(done).toBeVisible();
  await expect(form).toBeHidden();
  expect(sent, '시안 단계에서는 신청 내용을 어디에도 보내지 않는다').toEqual([]);
  await page.goto('./#home');
  await page.goto('./#apply-offline');
  await expect(form, '다시 들어오면 새 신청서').toBeVisible();
  await expect(page.locator('#o-child')).toHaveValue('');
});

test('온라인 신청서: 상품을 안 고르면 안내가 나오고, 가격표에서 고른 상품이 미리 선택된다', async ({ page }) => {
  await page.goto('./#apply-online');
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#p-err')).toBeVisible();
  await expect(page.locator('#v-apply-online .done')).toBeHidden();
  await page.goto('./#online');
  await page.locator('#v-online a.pick[data-p="3건"]').click();
  await expect(page.locator('#v-apply-online')).toBeVisible();
  await expect(page.locator('#n-p2')).toBeChecked();
  await expect(page.locator('#p-err')).toBeHidden();
});

test('온라인 신청서: 자녀를 고르면 아이 칸이 열리고 필수가 된다', async ({ page }) => {
  await page.goto('./#apply-online');
  await expect(page.locator('#kid')).toBeHidden();
  await page.locator('label:has(#n-t2)').click();
  await expect(page.locator('#kid')).toBeVisible();
  await expect(page.locator('#n-cname')).toHaveAttribute('required', '');
  await page.locator('label:has(#n-t1)').click();
  await expect(page.locator('#kid')).toBeHidden();
});

test('현재 인원: 시트 값이 화면에 들어간다', async ({ page }) => {
  await page.unroute(COUNTS_URL);
  await mockCounts(page, { beginner: 2, intermediate: 1, elite: 3, balance13: 0, balance47: 0 });
  await page.goto('./#offline');
  await expect(page.locator('[data-now="beginner"]')).toHaveText('2명');
  await expect(page.locator('[data-now="intermediate"]')).toHaveText('1명');
  await expect(page.locator('[data-now="elite"]')).toHaveText('3명');
});

test('현재 인원: 시트가 응답하지 않아도 화면은 정상이고, 숫자 대신 "문의"가 나온다', async ({ page }) => {   // 2차 검토(2026-12-15)로 바뀐 요구: 적어 둔 숫자(확인 안 된 값)를 보여 주지 않는다
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.unroute(COUNTS_URL);
  await page.route(COUNTS_URL, r => r.abort());
  await page.goto('./#offline');
  await page.waitForTimeout(500);
  await expect(page.locator('[data-now="beginner"]')).toHaveText('문의');
  await expect(page.locator('#off-free .c')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('현재 인원: 시트가 이상한 값을 줘도 화면에 그대로 넣지 않는다', async ({ page }) => {
  await page.unroute(COUNTS_URL);
  await page.route(COUNTS_URL, r => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, counts: { beginner: '<img src=x onerror=alert(1)>', intermediate: null, elite: {} } }) }));
  await page.goto('./#offline');
  await page.waitForTimeout(400);
  for (const k of ['beginner', 'intermediate', 'elite']) await expect(page.locator('[data-now="' + k + '"]')).toHaveText('문의');
  await expect(page.locator('[data-now="beginner"] img')).toHaveCount(0);
});

// ---- 2026-12-15 교차 검토: 레이싱 반의 현재 인원이 시트와 이어져 있지 않던 문제 ----
test('현재 인원: 레이싱 반도 시트 값을 따른다(프리스타일 숫자와 섞이지 않는다)', async ({ page }) => {
  await page.unroute(COUNTS_URL);
  await mockCounts(page, { beginner: 2, intermediate: 1, elite: 3, racing_beginner: 4, racing_intermediate: 5, racing_elite: 6, balance13: 0, balance47: 0 });
  await page.goto('./#offline');
  await expect(page.locator('#off-free [data-now="beginner"]')).toHaveText('2명');
  await page.locator('#tabs-off button[data-tab="off-race"]').click();
  const race = page.locator('#off-race .now');
  await expect(race).toHaveCount(3);
  await expect(race.nth(0)).toHaveText('4명');
  await expect(race.nth(1)).toHaveText('5명');
  await expect(race.nth(2)).toHaveText('6명');
});
test('현재 인원: 시트에 레이싱 값이 없으면 프리스타일 숫자를 가져다 쓰지 않는다', async ({ page }) => {
  await page.unroute(COUNTS_URL);
  await mockCounts(page, { beginner: 7, intermediate: 8, elite: 9 });
  await page.goto('./#offline');
  await expect(page.locator('#off-free [data-now="beginner"]')).toHaveText('7명');
  await page.locator('#tabs-off button[data-tab="off-race"]').click();
  for (const t of await page.locator('#off-race .now').allTextContents()) expect(['7명', '8명', '9명']).not.toContain(t);
});
test('현재 인원: 음수·소수·너무 큰 값은 화면에 넣지 않는다', async ({ page }) => {
  await page.unroute(COUNTS_URL);
  await mockCounts(page, { beginner: -1, intermediate: 2.5, elite: 1e9 });
  await page.goto('./#offline');
  await page.waitForTimeout(400);
  for (const k of ['beginner', 'intermediate', 'elite']) await expect(page.locator('#off-free [data-now="' + k + '"]')).toHaveText('문의');
});

// ---- 2026-12-15 2차 교차 검토: 확인되지 않은 인원 숫자, 미리보기 신청서, 개인정보 ----
const fail = (page, status, body) => page.route(COUNTS_URL, r => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }));
const allNow = page => page.locator('#v-offline .now').allTextContents();
test('현재 인원: 조회가 실패하면(연결 끊김) 숫자를 지어내지 않고 모두 "문의"로 보여 준다', async ({ page }) => {
  await page.unroute(COUNTS_URL); await page.route(COUNTS_URL, r => r.abort());
  await page.goto('./#offline'); await page.waitForTimeout(600);
  const t = await allNow(page); expect(t.length).toBeGreaterThanOrEqual(7);
  for (const x of t) expect(x, JSON.stringify(t)).toBe('문의');
});
test('현재 인원: 서버가 오류(500)를 주면 본문에 숫자가 있어도 쓰지 않는다', async ({ page }) => {
  await page.unroute(COUNTS_URL); await fail(page, 500, { ok: true, counts: { beginner: 5, intermediate: 5, elite: 5 } });
  await page.goto('./#offline'); await page.waitForTimeout(600);
  for (const x of await allNow(page)) expect(x).toBe('문의');
});
test('현재 인원: 응답의 ok 가 true 가 아니면 숫자를 쓰지 않는다', async ({ page }) => {
  await page.unroute(COUNTS_URL); await fail(page, 200, { ok: false, counts: { beginner: 5, intermediate: 5, elite: 5 } });
  await page.goto('./#offline'); await page.waitForTimeout(600);
  for (const x of await allNow(page)) expect(x).toBe('문의');
});
test('현재 인원: 확인된 0명은 "0명", 시트에 없는 반(레이싱·루펠 원)은 "문의"', async ({ page }) => {
  await page.unroute(COUNTS_URL); await mockCounts(page, { beginner: 0, intermediate: 2, elite: 1, balance13: 0, balance47: 0 });
  await page.goto('./#offline');
  await expect(page.locator('#off-free [data-now="beginner"]')).toHaveText('0명');
  await expect(page.locator('#off-free [data-now="intermediate"]')).toHaveText('2명');
  for (const k of ['racing_beginner', 'racing_intermediate', 'racing_elite']) await expect(page.locator('[data-now="' + k + '"]')).toHaveText('문의');
  await expect(page.locator('#one .seat .now')).toHaveText('문의');
});
for (const [view, form] of [['apply-offline', '#f-off'], ['apply-online', '#f-on']]){
  test('신청서(' + view + '): 적기 전에 미리보기라는 안내가 보이고, 예시로 채워 끝까지 확인할 수 있다', async ({ page }) => {
    const sent = []; page.on('request', r => { if (r.method() !== 'GET') sent.push(r.url()); });
    await page.goto('./#' + view);
    const note = page.locator('#v-' + view + ' .prev');
    await expect(note).toBeVisible();
    await expect(note).toContainText('미리보기'); await expect(note).toContainText('접수되지 않습니다');
    const noteY = (await note.boundingBox()).y, firstY = (await page.locator(form + ' input, ' + form + ' select').first().boundingBox()).y;
    expect(noteY, '안내가 첫 입력 칸보다 위에 있어야 한다').toBeLessThan(firstY);
    await expect(page.locator(form)).not.toContainText('헤드 코치가 확인한 뒤 연락드립니다');     // 접수되지 않는데 연락한다고 쓰지 않는다
    await page.locator('#v-' + view + ' [data-example]').click();
    await page.locator(form + ' button[type=submit]').click();
    await expect(page.locator('#v-' + view + ' .done')).toBeVisible();
    expect(sent).toEqual([]);
  });
}
test('온라인 신청서: 자녀로 보낸 뒤 다시 들어와 본인으로 신청해도 막히지 않는다(숨은 아이 칸이 필수로 남지 않는다)', async ({ page }) => {
  await page.goto('./#apply-online');
  const fill = async () => { await page.locator('label:has(#n-p1)').click(); await page.locator('#n-bike').selectOption('MTB'); await page.locator('#n-name').fill('시험'); await page.locator('#n-phone').fill('010-0000-0000'); await page.locator('#n-safe').check(); await page.locator('#n-agree').check(); };
  await fill(); await page.locator('label:has(#n-t2)').click();
  await expect(page.locator('#n-cname')).toBeEnabled();
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done'), '아이 칸이 비었으면 넘어가면 안 된다').toBeHidden();
  await page.locator('#n-cname').fill('시험아이'); await page.locator('#n-cage').fill('9');
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done')).toBeVisible();
  await page.goto('./#home'); await page.goto('./#apply-online');
  await expect(page.locator('#f-on')).toBeVisible(); await expect(page.locator('#kid')).toBeHidden();
  await expect(page.locator('#n-t1')).toBeChecked(); await expect(page.locator('#n-cname')).toHaveValue('');
  expect(await page.locator('#n-cname').evaluate(e => [e.required, e.disabled]), '숨은 아이 칸: 필수 아님 · 꺼짐').toEqual([false, true]);
  await fill();
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done')).toBeVisible();
});
for (const [view, form] of [['apply-offline', '#f-off'], ['apply-online', '#f-on']]){
  test('신청서(' + view + '): 자바스크립트가 멈춘 상태로 보내기를 눌러도 적은 내용이 주소나 요청에 실리지 않는다', async ({ page }) => {
    const reqs = []; page.on('request', r => reqs.push(r.method() + ' ' + r.url() + ' ' + (r.postData() || '')));
    await page.goto('./#' + view);
    // 동작(이벤트)이 하나도 붙지 않은 신청서로 바꿔치기한다 = 스크립트가 중간에 멈춘 상황
    await page.evaluate(sel => { const f = document.querySelector(sel), c = f.cloneNode(true); c.hidden = false; f.replaceWith(c); c.querySelectorAll('[disabled]').forEach(e => { e.disabled = false; }); c.querySelectorAll('[required]').forEach(e => { e.required = false; }); }, form);
    await page.locator(form + ' input[type=text]').first().fill('비밀이름XYZ');
    await page.locator(form + ' input[type=tel]').fill('010-9999-8888');
    const before = page.url(); reqs.length = 0;
    await page.locator(form + ' button[type=submit]').click();
    await page.waitForTimeout(500);
    expect(page.url(), '주소가 바뀌면 안 된다').toBe(before);
    for (const r of reqs) expect(decodeURIComponent(r)).not.toMatch(/비밀이름XYZ|9999-8888|99998888/);
    expect(reqs.filter(r => !r.startsWith('GET')), '보내는 요청이 있으면 안 된다').toEqual([]);
  });
}
