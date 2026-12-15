# 바뀐 기록 (CHANGELOG)

구조·동작이 바뀐 것만 적는다. 문구·디자인 수정은 git 기록에 있다.

## 2026-12-15 구조 정리 (화면은 그대로)
- 원본을 역할별로 나눔: `src/part1~3.html` → `src/head.html`, `src/styles.css`, `src/pages/*.html`(화면 7조각), `src/app.js`. 만든 index.html 은 나누기 전과 바이트 단위로 같음.
- 사이트 설정을 `src/data.txt` 로 모음: 제목, 검색 노출, 현재 인원 주소, 전화, 인스타그램, 사업자번호.
- 영상 분석: `@mediapipe/tasks-vision@latest` → `@1.4.0` 고정(그날의 latest 와 같은 버전). 모델 위치를 `MODEL_BASE` 한 줄로.
- 줄바꿈을 LF 로 고정(`.gitattributes`). 윈도우에서 새로 받으면 build 결과가 달라지던 문제.
- 자동 테스트 추가(`tests/`, `npm test`).
- 문서 추가: ARCHITECTURE, SECURITY, TESTING, CHANGELOG. README·CLAUDE 갱신.
- 되돌리는 법: 정리 전 상태는 태그 `backup-2026-12-15-before-refactor`.

## 2026-12-15 가격·반 정보 한 곳으로
- 가격·수업 시간·최소 인원을 `src/data.txt` 로 모으고 본문은 `{{이름}}` 으로.

## 2026-12-14 한 곳에서 같이 고치기
- 고치는 원본을 이 저장소로 옮김(홈페이지 `src/`, 영상 분석 `video/`).
- 사이드 메뉴 추가, 영상 분석(베타)을 `video/` 로 공개. 큰 모델을 두 조각으로 나눔(깃허브 100MB 제한).
