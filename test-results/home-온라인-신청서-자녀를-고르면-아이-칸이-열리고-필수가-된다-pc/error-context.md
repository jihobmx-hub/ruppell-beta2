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