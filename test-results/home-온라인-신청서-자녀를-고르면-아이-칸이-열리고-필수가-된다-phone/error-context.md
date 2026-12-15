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
      - button "메뉴" [ref=e7] [cursor=pointer]
  - text: → ▾ → ▾ → ▾ → ▾ → ▾ → ▾ → → → ▾ → → → → →
  - main [ref=e9]:
    - generic [ref=e11]:
      - heading "온라인 코칭 신청" [level=1] [ref=e12]
      - paragraph [ref=e13]: 신청해도 바로 결제되지 않습니다. 헤드 코치가 연락해 결제와 영상 보내는 방법을 안내합니다.
    - generic [ref=e16]:
      - group "원하는 상품" [ref=e17]:
        - generic [ref=e19]:
          - generic [ref=e20] [cursor=pointer]:
            - radio "1개월 매일 코칭 99,000원"
            - generic [ref=e21]: 1개월 매일 코칭
            - generic [ref=e22]: 99,000원
          - generic [ref=e23] [cursor=pointer]:
            - radio "5건 묶음 39,000원"
            - generic [ref=e24]: 5건 묶음
            - generic [ref=e25]: 39,000원
          - generic [ref=e26] [cursor=pointer]:
            - radio "3건 묶음 27,000원"
            - generic [ref=e27]: 3건 묶음
            - generic [ref=e28]: 27,000원
          - generic [ref=e29] [cursor=pointer]:
            - radio "1건 피드백 9,900원"
            - generic [ref=e30]: 1건 피드백
            - generic [ref=e31]: 9,900원
          - generic [ref=e32] [cursor=pointer]:
            - radio "첫 영상 피드백 처음 1회 · 1건 무료"
            - generic [ref=e33]: 첫 영상 피드백 처음 1회 · 1건
            - generic [ref=e34]: 무료
      - generic [ref=e35]:
        - generic [ref=e36]: 종목
        - combobox "종목" [required] [ref=e37]:
          - option "골라 주십시오"
          - option "MTB" [selected]
          - option "BMX 프리스타일"
          - option "BMX 레이싱"
      - generic [ref=e38]:
        - generic [ref=e39]: 이름
        - textbox "이름" [required] [ref=e40]:
          - /placeholder: 김루펠
      - generic [ref=e41]:
        - generic [ref=e42]: 연락받을 휴대폰 번호
        - textbox "연락받을 휴대폰 번호" [required] [ref=e43]:
          - /placeholder: 010-1234-5678
      - group "누가 배웁니까" [ref=e44]:
        - generic [ref=e46]:
          - generic [ref=e47] [cursor=pointer]:
            - radio "본인" [checked]
            - text: 본인
          - generic [ref=e48] [cursor=pointer]:
            - radio "자녀"
            - text: 자녀
      - generic [ref=e49]:
        - generic [ref=e50]: 라이딩 경력
        - combobox "라이딩 경력" [ref=e51]:
          - option "처음" [selected]
          - option "6개월 미만"
          - option "6개월 ~ 1년"
          - option "1 ~ 3년"
          - option "3년 이상"
      - generic [ref=e52]:
        - generic [ref=e53]: 배우고 싶은 기술 선택
        - textbox "배우고 싶은 기술 선택" [ref=e54]:
          - /placeholder: "예: 바니홉, 메뉴얼"
      - generic [ref=e55]:
        - generic [ref=e56]: 루펠을 어디서 알게 되셨습니까
        - combobox "루펠을 어디서 알게 되셨습니까" [ref=e57]:
          - option "골라 주십시오" [selected]
          - option "소개"
          - option "인스타그램"
          - option "검색"
          - option "광고"
          - option "기타"
      - generic [ref=e58]:
        - checkbox "연습은 보호 장비를 착용하고 안전한 곳에서 하겠습니다." [required] [ref=e59]
        - generic [ref=e60]: 연습은 보호 장비를 착용하고 안전한 곳에서 하겠습니다.
      - generic [ref=e61]:
        - checkbox "상담 연락을 위해 이름과 연락처를 수집하는 데 동의합니다." [required] [ref=e62]
        - generic [ref=e63]: 상담 연락을 위해 이름과 연락처를 수집하는 데 동의합니다.
      - button "신청서 보내기" [ref=e64] [cursor=pointer]
      - paragraph [ref=e65]: 보내면 헤드 코치가 확인한 뒤 연락드립니다.
  - contentinfo [ref=e66]:
    - generic [ref=e67]:
      - generic [ref=e68]:
        - text: RUPPELL BMX ACADEMY · 문의 010-7485-8084 ·
        - link "인스타그램 @ruppell.bmx" [ref=e69] [cursor=pointer]:
          - /url: https://www.instagram.com/ruppell.bmx/
      - generic [ref=e70]: 사업자등록번호 675-54-01021
```