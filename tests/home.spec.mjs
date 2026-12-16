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
  // 3차 검토(2026-12-16): 미리보기에서는 이름·나이·연락처를 받지 않는다 → 그 칸들은 예시 값으로 잠겨 있다(직접 적지 않는다)
  for (const id of ['#o-child', '#o-age', '#o-parent', '#o-phone']) expect(await page.locator(id).evaluate(e => e.readOnly && e.value.length > 0), id + ' 는 예시로 잠겨 있어야 한다').toBe(true);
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
  await expect(page.locator('#o-child')).toHaveValue('김루펠');   // 3차 검토: 미리보기에서는 예시 값으로 되돌아간다(예전에는 빈칸)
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
for (const [view, form, agree] of [['apply-offline', '#f-off', ['#o-agree']], ['apply-online', '#f-on', ['#n-safe', '#n-agree']]]){
  test('신청서(' + view + '): 미리보기라는 안내가 맨 위에 있고, 개인정보 칸은 예시로 잠겨 있으며, 동의는 대신 눌러 주지 않는다', async ({ page }) => {
    const sent = []; page.on('request', r => { if (r.method() !== 'GET') sent.push(r.url()); });
    await page.goto('./#' + view);
    const main = page.locator('#v-' + view), note = main.locator('.prev');
    await expect(note).toBeVisible();
    await expect(note).toContainText('미리보기'); await expect(note).toContainText('접수되지 않습니다');
    const noteY = (await note.boundingBox()).y, firstY = (await page.locator(form + ' input, ' + form + ' select').first().boundingBox()).y;
    expect(noteY, '안내가 첫 입력 칸보다 위에 있어야 한다').toBeLessThan(firstY);
    // 접수되지 않는데 연락·안내를 약속하는 글이 없어야 한다(3차 검토: 화면 맨 위 문장에 남아 있었다)
    const text = await main.innerText();
    expect(text).not.toMatch(/연락드립니다|직접 연락해|연락해 결제|확인한 뒤 연락/);
    await expect(main.locator('button[type=submit]')).toContainText('미리보기');
    // 이름·나이·연락처 칸: 예시 값이 들어 있고 바꿀 수 없다
    const locked = await page.locator(form + ' input[type=text], ' + form + ' input[type=tel], ' + form + ' textarea').evaluateAll(els => els.map(e => [e.id, e.readOnly, e.value]));
    for (const [id, ro, v] of locked){ expect(ro, id + ' 잠김').toBe(true); expect(v.length, id + ' 예시 값').toBeGreaterThan(0); }
    await page.locator(form + ' input[type=tel]').click(); await page.keyboard.type('01099998888');
    await expect(page.locator(form + ' input[type=tel]')).toHaveValue('010-0000-0000');
    // [나머지도 예시로 채우기]는 동의 칸을 누르지 않는다 → 그대로 보내면 넘어가지 않는다
    await main.locator('[data-example]').click();
    for (const a of agree) await expect(page.locator(a), '동의 칸을 대신 누르면 안 된다').not.toBeChecked();
    await page.locator(form + ' button[type=submit]').click();
    await expect(main.locator('.done')).toBeHidden();
    for (const a of agree) await page.locator(a).check();
    await page.locator(form + ' button[type=submit]').click();
    await expect(main.locator('.done')).toBeVisible();
    await expect(main.locator('.done')).toContainText('접수되지 않았습니다');
    expect(sent).toEqual([]);
  });
}
test('온라인 신청서: 자녀로 보낸 뒤 다시 들어와 본인으로 신청해도 막히지 않는다(숨은 아이 칸이 필수로 남지 않는다)', async ({ page }) => {
  await page.goto('./#apply-online');
  const fill = async () => { await page.locator('label:has(#n-p1)').click(); await page.locator('#n-bike').selectOption('MTB'); await page.locator('#n-safe').check(); await page.locator('#n-agree').check(); };
  await fill(); await page.locator('label:has(#n-t2)').click();
  await expect(page.locator('#n-cname')).toBeEnabled();
  // 실제 신청서가 됐을 때의 동작을 본다: 아이 칸을 비우면(미리보기의 예시 값을 지우면) 넘어가지 않아야 한다
  // 잠긴(readonly) 칸은 브라우저가 '필수' 검사를 하지 않는다. 그래서 잠금을 풀고 비워서, 나중에 실제 신청서가 됐을 때의 동작을 본다.
  await page.evaluate(() => { for (const id of ['n-cname', 'n-cage']){ const e = document.getElementById(id); e.readOnly = false; e.value = ''; } });
  expect(await page.locator('#n-cname').evaluate(e => e.required), '보이는 아이 칸은 필수').toBe(true);
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done'), '아이 칸이 비었으면 넘어가면 안 된다').toBeHidden();
  await page.evaluate(() => { document.getElementById('n-cname').value = '김루펠'; document.getElementById('n-cage').value = '9'; });
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done')).toBeVisible();
  await page.goto('./#home'); await page.goto('./#apply-online');
  await expect(page.locator('#f-on')).toBeVisible(); await expect(page.locator('#kid')).toBeHidden();
  await expect(page.locator('#n-t1')).toBeChecked();
  expect(await page.locator('#n-cname').evaluate(e => [e.required, e.disabled]), '숨은 아이 칸: 필수 아님 · 꺼짐').toEqual([false, true]);
  await fill();
  await page.locator('#f-on button[type=submit]').click();
  await expect(page.locator('#v-apply-online .done')).toBeVisible();
});

// ---- 자바스크립트가 멈췄을 때: 적은 내용이 주소(GET)나 요청(POST)에 실리지 않는가 ----
// 3차 검토(2026-12-16): 예전 검사는 신청서를 복제(cloneNode)해 "이벤트가 없는 상태"만 봤는데, 복제는 HTML 에 적힌 onsubmit 까지 같이 옮긴다.
// 그래서 상황을 셋으로 나눠 따로 본다.
//   ① 자바스크립트가 아예 꺼진 브라우저(HTML 에 적힌 onsubmit 도 돌지 않는다) → method="dialog" 만으로 막아야 한다
//   ② 페이지 스크립트만 멈춤(붙인 이벤트 없음, onsubmit 속성은 살아 있음)
//   ③ ②에서 onsubmit 속성까지 없는 경우(method="dialog" 만 남음)
// 각 상황에서 [보내기] 누르기와 입력 칸에서 Enter 누르기를 둘 다 해 본다. 잠긴 칸에도 억지로 표식 값을 넣어 가장 나쁜 경우를 본다.
const MARK = /비밀이름XYZ|9999-8888|99998888/;
async function leakCheck(page, form, how){
  const reqs = []; page.on('request', r => reqs.push(r.method() + ' ' + r.url() + ' ' + (r.postData() || '')));
  await page.evaluate(([sel, how]) => {
    let f = document.querySelector(sel);
    if (how !== 'nojs'){ const c = f.cloneNode(true); f.replaceWith(c); f = c; if (how === 'noattr') f.removeAttribute('onsubmit'); }
    for (let e = f; e; e = e.parentElement) e.hidden = false;
    f.querySelectorAll('[disabled]').forEach(e => { e.disabled = false; }); f.querySelectorAll('[required]').forEach(e => { e.required = false; });
    f.querySelectorAll('[readonly]').forEach(e => { e.readOnly = false; });
    f.querySelector('input[type=text]').value = '비밀이름XYZ'; f.querySelector('input[type=tel]').value = '010-9999-8888';
  }, [form, how]);
  expect(await page.locator(form).getAttribute('method')).toBe('dialog');
  const before = page.url(); reqs.length = 0;
  await page.locator(form + ' button[type=submit]').click();
  await page.waitForTimeout(400);
  expect(page.url(), '[보내기] 뒤 주소가 바뀌면 안 된다').toBe(before);
  await page.locator(form + ' input[type=tel]').focus(); await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect(page.url(), 'Enter 뒤 주소가 바뀌면 안 된다').toBe(before);
  expect(new URL(page.url()).search, '주소에 쿼리가 붙으면 안 된다').toBe('');
  for (const r of reqs) expect(decodeURIComponent(r)).not.toMatch(MARK);
  expect(reqs.filter(r => !r.startsWith('GET')), '보내는 요청(POST 등)이 있으면 안 된다').toEqual([]);
  expect(await page.locator(form + ' input[type=tel]').inputValue(), '표식 값이 실제로 들어 있던 상태에서 확인했다').toBe('010-9999-8888');
}
for (const [view, form] of [['apply-offline', '#f-off'], ['apply-online', '#f-on']]){
  test('신청서(' + view + '): ① 자바스크립트가 아예 꺼진 브라우저에서 보내기·Enter 를 눌러도 내용이 주소나 요청에 실리지 않는다', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL }), page = await ctx.newPage();
    try{
      await page.goto('./#' + view);
      expect(await page.evaluate(() => typeof window.__noJsProbe), '페이지 스크립트가 돌지 않는 상태').toBe('undefined');
      await leakCheck(page, form, 'nojs');
    }finally{ await ctx.close(); }
  });
  test('신청서(' + view + '): ② 페이지 스크립트가 멈춘 상태(붙인 이벤트 없음)에서도 실리지 않는다', async ({ page }) => {
    await page.goto('./#' + view); await leakCheck(page, form, 'clone');
  });
  test('신청서(' + view + '): ③ onsubmit 속성까지 없어도(method="dialog" 만 남아도) 실리지 않는다', async ({ page }) => {
    await page.goto('./#' + view); await leakCheck(page, form, 'noattr');
  });
}
