# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: home.spec.mjs >> 온라인 신청서: 자녀를 고르면 아이 칸이 열리고 필수가 된다
- Location: tests\home.spec.mjs:171:1

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: locator.check: Test timeout of 60000ms exceeded.
Call log:
  - waiting for locator('#n-t2')
    - locator resolved to <input id="n-t2" value="자녀" type="radio" name="target"/>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <label>…</label> intercepts pointer events
    - retrying click action
    - waiting 20ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <label>…</label> intercepts pointer events
  2 × retrying click action
      - waiting 100ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div class="in">…</div> from <header class="nav">…</header> subtree intercepts pointer events
  27 × retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <label>…</label> intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <label>…</label> intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div class="in">…</div> from <header class="nav">…</header> subtree intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div class="in">…</div> from <header class="nav">…</header> subtree intercepts pointer events
  2 × retrying click action
      - waiting 500ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <label>…</label> intercepts pointer events
  - retrying click action
    - waiting 500ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]:
      - link "루펠 처음 화면" [ref=e4] [cursor=pointer]:
        - /url: /#home
        - img "RUPPELL" [ref=e5]
        - generic [ref=e6]: 시안
      - navigation "주 메뉴" [ref=e7]:
        - link "정규 강습" [ref=e8] [cursor=pointer]:
          - /url: /#offline
        - link "온라인 코칭" [ref=e9] [cursor=pointer]:
          - /url: /#online
        - link "코치" [ref=e10] [cursor=pointer]:
          - /url: /#coach
        - link "영상 분석" [ref=e11] [cursor=pointer]:
          - /url: /video/
      - button "메뉴" [ref=e12] [cursor=pointer]
  - text: → ▾ → ▾ → ▾ → ▾ → ▾ → ▾ → → → ▾ → → → → →
  - main [ref=e14]:
    - generic [ref=e16]:
      - navigation "현재 위치" [ref=e17]:
        - link "홈" [ref=e18] [cursor=pointer]:
          - /url: /#home
        - generic [ref=e19]: /
        - link "온라인 코칭" [ref=e20] [cursor=pointer]:
          - /url: /#online
        - generic [ref=e21]: /
        - generic [ref=e22]: 신청
      - heading "온라인 코칭 신청" [level=1] [ref=e23]
      - paragraph [ref=e24]: 신청해도 바로 결제되지 않습니다. 헤드 코치가 연락해 결제와 영상 보내는 방법을 안내합니다.
    - generic [ref=e27]:
      - group "원하는 상품" [ref=e28]:
        - generic [ref=e30]:
          - generic [ref=e31] [cursor=pointer]:
            - radio "1개월 매일 코칭 99,000원"
            - generic [ref=e32]: 1개월 매일 코칭
            - generic [ref=e33]: 99,000원
          - generic [ref=e34] [cursor=pointer]:
            - radio "5건 묶음 39,000원"
            - generic [ref=e35]: 5건 묶음
            - generic [ref=e36]: 39,000원
          - generic [ref=e37] [cursor=pointer]:
            - radio "3건 묶음 27,000원"
            - generic [ref=e38]: 3건 묶음
            - generic [ref=e39]: 27,000원
          - generic [ref=e40] [cursor=pointer]:
            - radio "1건 피드백 9,900원"
            - generic [ref=e41]: 1건 피드백
            - generic [ref=e42]: 9,900원
          - generic [ref=e43] [cursor=pointer]:
            - radio "첫 영상 피드백 처음 1회 · 1건 무료"
            - generic [ref=e44]: 첫 영상 피드백 처음 1회 · 1건
            - generic [ref=e45]: 무료
      - generic [ref=e46]:
        - generic [ref=e47]: 종목
        - combobox "종목" [required] [ref=e48]:
          - option "골라 주십시오"
          - option "MTB" [selected]
          - option "BMX 프리스타일"
          - option "BMX 레이싱"
      - generic [ref=e49]:
        - generic [ref=e50]: 이름
        - textbox "이름" [required] [ref=e51]:
          - /placeholder: 김루펠
      - generic [ref=e52]:
        - generic [ref=e53]: 연락받을 휴대폰 번호
        - textbox "연락받을 휴대폰 번호" [required] [ref=e54]:
          - /placeholder: 010-1234-5678
      - group "누가 배웁니까" [ref=e55]:
        - generic [ref=e57]:
          - generic [ref=e58] [cursor=pointer]:
            - radio "본인" [checked]
            - text: 본인
          - generic [ref=e59] [cursor=pointer]:
            - radio "자녀"
            - text: 자녀
      - generic [ref=e60]:
        - generic [ref=e61]: 라이딩 경력
        - combobox "라이딩 경력" [ref=e62]:
          - option "처음" [selected]
          - option "6개월 미만"
          - option "6개월 ~ 1년"
          - option "1 ~ 3년"
          - option "3년 이상"
      - generic [ref=e63]:
        - generic [ref=e64]: 배우고 싶은 기술 선택
        - textbox "배우고 싶은 기술 선택" [ref=e65]:
          - /placeholder: "예: 바니홉, 메뉴얼"
      - generic [ref=e66]:
        - generic [ref=e67]: 루펠을 어디서 알게 되셨습니까
        - combobox "루펠을 어디서 알게 되셨습니까" [ref=e68]:
          - option "골라 주십시오" [selected]
          - option "소개"
          - option "인스타그램"
          - option "검색"
          - option "광고"
          - option "기타"
      - generic [ref=e69]:
        - checkbox "연습은 보호 장비를 착용하고 안전한 곳에서 하겠습니다." [required] [ref=e70]
        - generic [ref=e71]: 연습은 보호 장비를 착용하고 안전한 곳에서 하겠습니다.
      - generic [ref=e72]:
        - checkbox "상담 연락을 위해 이름과 연락처를 수집하는 데 동의합니다." [required] [ref=e73]
        - generic [ref=e74]: 상담 연락을 위해 이름과 연락처를 수집하는 데 동의합니다.
      - button "신청서 보내기" [ref=e75] [cursor=pointer]
      - paragraph [ref=e76]: 보내면 헤드 코치가 확인한 뒤 연락드립니다.
  - contentinfo [ref=e77]:
    - generic [ref=e78]:
      - generic [ref=e79]:
        - text: RUPPELL BMX ACADEMY · 문의 010-7485-8084 ·
        - link "인스타그램 @ruppell.bmx" [ref=e80] [cursor=pointer]:
          - /url: https://www.instagram.com/ruppell.bmx/
      - generic [ref=e81]: 사업자등록번호 675-54-01021
```

# Test source

```ts
  74  |   await page.goto('./#home');
  75  |   await page.locator('#mbtn').click();
  76  |   expect(await noSideScroll(page), '메뉴를 열었을 때 넘침').toBe(true);
  77  | });
  78  | 
  79  | test('가격이 data.txt 값 그대로 모든 자리에 나온다', async ({ page }) => {
  80  |   await page.goto('./#offline');
  81  |   const lad = page.locator('#lad button b');
  82  |   await expect(lad.nth(0)).toHaveText(D['정규_입문_가격'] + '만 원');
  83  |   await expect(lad.nth(1)).toHaveText(D['정규_중급_가격'] + '만 원');
  84  |   await expect(lad.nth(2)).toHaveText(D['정규_엘리트_가격'] + '만 원');
  85  |   await expect(lad.nth(3)).toHaveText(D['루펠원_가격'] + '만 원');
  86  |   const keys = ['입문', '중급', '엘리트'];
  87  |   for (const [block, disc] of [['off-free', '프리스타일'], ['off-race', '레이싱']]) {
  88  |     if (block === 'off-race') await page.locator('#tabs-off button[data-tab="off-race"]').click();
  89  |     const cards = page.locator('#' + block + ' .c');
  90  |     await expect(cards).toHaveCount(3);
  91  |     for (let i = 0; i < 3; i++) {
  92  |       await expect(cards.nth(i).locator('.pr b')).toHaveText(D['정규_' + keys[i] + '_가격']);
  93  |       await expect(cards.nth(i).locator('.tm')).toContainText(D['정규_' + keys[i] + '_수업']);
  94  |       await expect(cards.nth(i).locator('.min b').first()).toHaveText(D[disc + '_' + keys[i] + '_최소'] + '명');
  95  |       await expect(cards.nth(i).locator('a.pick')).toHaveAttribute('data-c', new RegExp(D['정규_기간'] + ' ' + D['정규_' + keys[i] + '_가격'] + '만 원$'));
  96  |     }
  97  |   }
  98  |   await expect(page.locator('#one .pr b')).toHaveText(D['루펠원_가격']);
  99  |   await page.goto('./#online');
  100 |   const body = await page.locator('#v-online').innerText();
  101 |   for (const k of ['온라인_1건', '온라인_3건', '온라인_5건', '온라인_1개월']) expect(body, k).toContain(D[k]);
  102 |   await page.goto('./#apply-online');
  103 |   const form = await page.locator('#f-on').innerText();
  104 |   for (const k of ['온라인_1건', '온라인_3건', '온라인_5건', '온라인_1개월']) expect(form, k).toContain(D[k] + '원');
  105 |   expect(await page.content()).not.toContain('{{');
  106 | });
  107 | 
  108 | test('반 카드의 신청 버튼을 누르면 신청서에 종목과 반이 골라져 있다', async ({ page }) => {
  109 |   await page.goto('./#offline');
  110 |   await page.locator('#tabs-off button[data-tab="off-race"]').click();
  111 |   await page.locator('#off-race .c').nth(1).locator('a.pick').click();
  112 |   await expect(page.locator('#v-apply-offline')).toBeVisible();
  113 |   await expect(page.locator('#o-disc')).toHaveValue('BMX 레이싱');
  114 |   const want = '중급반 · ' + D['정규_기간'] + ' ' + D['정규_중급_가격'] + '만 원';
  115 |   await expect(page.locator('#o-class')).toHaveValue(want);
  116 |   await expect(page.locator('#sum-off')).toBeVisible();
  117 |   await expect(page.locator('#sum-off')).toContainText('BMX 레이싱 · ' + want + ' · 주 1회 ' + D['정규_중급_수업']);
  118 | });
  119 | 
  120 | test('정규 신청서: 종목에 맞는 반만 나온다', async ({ page }) => {
  121 |   await page.goto('./#apply-offline');
  122 |   const cls = page.locator('#o-class');
  123 |   await page.locator('#o-disc').selectOption('');
  124 |   await expect(cls).toBeDisabled();
  125 |   await page.locator('#o-disc').selectOption('밸런스바이크');
  126 |   await expect(cls.locator('option')).toHaveText(['골라 주십시오', '밸런스바이크반 1 ~ 3세', '밸런스바이크반 4 ~ 7세']);
  127 |   await page.locator('#o-disc').selectOption('BMX 프리스타일');
  128 |   await expect(cls.locator('option')).toHaveCount(6);
  129 |   await expect(cls.locator('option').nth(4)).toHaveText('엘리트반 · ' + D['정규_기간'] + ' ' + D['정규_엘리트_가격'] + '만 원');
  130 |   await expect(cls.locator('option').nth(5)).toContainText('루펠 원');
  131 | });
  132 | 
  133 | test('정규 신청서: 빈 채로는 넘어가지 않고, 다 채우면 완료 화면이 나온다(시안이라 실제 전송 없음)', async ({ page }) => {
  134 |   const sent = [];
  135 |   page.on('request', r => { if (r.method() !== 'GET') sent.push(r.method() + ' ' + r.url()); });
  136 |   await page.goto('./#apply-offline');
  137 |   const form = page.locator('#f-off'), done = page.locator('#v-apply-offline .done');
  138 |   await form.locator('button[type=submit]').click();
  139 |   await expect(form).toBeVisible();
  140 |   await expect(done).toBeHidden();
  141 |   await page.locator('#o-disc').selectOption('BMX 프리스타일');
  142 |   await page.locator('#o-class').selectOption({ index: 1 });
  143 |   await page.locator('#o-child').fill('시험');
  144 |   await page.locator('#o-age').fill('9');
  145 |   await page.locator('#o-phone').fill('010-0000-0000');
  146 |   await form.locator('button[type=submit]').click();
  147 |   await expect(done, '동의를 안 누르면 넘어가면 안 됨').toBeHidden();
  148 |   await page.locator('#o-agree').check();
  149 |   await form.locator('button[type=submit]').click();
  150 |   await expect(done).toBeVisible();
  151 |   await expect(form).toBeHidden();
  152 |   expect(sent, '시안 단계에서는 신청 내용을 어디에도 보내지 않는다').toEqual([]);
  153 |   await page.goto('./#home');
  154 |   await page.goto('./#apply-offline');
  155 |   await expect(form, '다시 들어오면 새 신청서').toBeVisible();
  156 |   await expect(page.locator('#o-child')).toHaveValue('');
  157 | });
  158 | 
  159 | test('온라인 신청서: 상품을 안 고르면 안내가 나오고, 가격표에서 고른 상품이 미리 선택된다', async ({ page }) => {
  160 |   await page.goto('./#apply-online');
  161 |   await page.locator('#f-on button[type=submit]').click();
  162 |   await expect(page.locator('#p-err')).toBeVisible();
  163 |   await expect(page.locator('#v-apply-online .done')).toBeHidden();
  164 |   await page.goto('./#online');
  165 |   await page.locator('#v-online a.pick[data-p="3건"]').click();
  166 |   await expect(page.locator('#v-apply-online')).toBeVisible();
  167 |   await expect(page.locator('#n-p2')).toBeChecked();
  168 |   await expect(page.locator('#p-err')).toBeHidden();
  169 | });
  170 | 
  171 | test('온라인 신청서: 자녀를 고르면 아이 칸이 열리고 필수가 된다', async ({ page }) => {
  172 |   await page.goto('./#apply-online');
  173 |   await expect(page.locator('#kid')).toBeHidden();
> 174 |   await page.locator('#n-t2').check();
      |                               ^ Error: locator.check: Test timeout of 60000ms exceeded.
  175 |   await expect(page.locator('#kid')).toBeVisible();
  176 |   await expect(page.locator('#n-cname')).toHaveAttribute('required', '');
  177 |   await page.locator('#n-t1').check();
  178 |   await expect(page.locator('#kid')).toBeHidden();
  179 | });
  180 | 
  181 | test('현재 인원: 시트 값이 화면에 들어간다', async ({ page }) => {
  182 |   await page.unroute(COUNTS_URL);
  183 |   await mockCounts(page, { beginner: 2, intermediate: 1, elite: 3, balance13: 0, balance47: 0 });
  184 |   await page.goto('./#offline');
  185 |   await expect(page.locator('[data-now="beginner"]')).toHaveText('2명');
  186 |   await expect(page.locator('[data-now="intermediate"]')).toHaveText('1명');
  187 |   await expect(page.locator('[data-now="elite"]')).toHaveText('3명');
  188 | });
  189 | 
  190 | test('현재 인원: 시트가 응답하지 않아도 적어 둔 숫자로 정상 표시된다', async ({ page }) => {
  191 |   const errors = [];
  192 |   page.on('pageerror', e => errors.push(e.message));
  193 |   await page.unroute(COUNTS_URL);
  194 |   await page.route(COUNTS_URL, r => r.abort());
  195 |   await page.goto('./#offline');
  196 |   await page.waitForTimeout(500);
  197 |   await expect(page.locator('[data-now="beginner"]')).toHaveText(/^\d+명$/);
  198 |   await expect(page.locator('#off-free .c')).toHaveCount(3);
  199 |   expect(errors).toEqual([]);
  200 | });
  201 | 
  202 | test('현재 인원: 시트가 이상한 값을 줘도 화면에 그대로 넣지 않는다', async ({ page }) => {
  203 |   await page.unroute(COUNTS_URL);
  204 |   await page.route(COUNTS_URL, r => r.fulfill({ status: 200, contentType: 'application/json',
  205 |     body: JSON.stringify({ ok: true, counts: { beginner: '<img src=x onerror=alert(1)>', intermediate: null, elite: {} } }) }));
  206 |   await page.goto('./#offline');
  207 |   await page.waitForTimeout(400);
  208 |   await expect(page.locator('[data-now="beginner"]')).toHaveText(/^\d+명$/);
  209 |   await expect(page.locator('[data-now="beginner"] img')).toHaveCount(0);
  210 | });
  211 | 
```