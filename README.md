# RUPPELL BMX ACADEMY 홈페이지 (베타)

- 주소: https://jihobmx-hub.github.io/ruppell-beta2/
- 영상 분석(베타): https://jihobmx-hub.github.io/ruppell-beta2/video/
- 이 저장소가 **고치는 원본이자 실제로 보이는 사이트**입니다. main 브랜치에 올리면 1~5분 뒤 주소에 반영됩니다.

## 폴더

| 위치 | 내용 | 고쳐도 되나 |
|---|---|---|
| `src/part1.html` | 홈페이지 디자인(CSS) | 고침 |
| `src/part2.html` | 위 메뉴·사이드 메뉴·대문·정규 강습 | 고침 |
| `src/part3.html` | 온라인 코칭·신청 화면·바닥글·스크립트 | 고침 |
| `src/data.txt` | **가격·수업 시간·최소 인원**. 여기 한 곳만 고치면 카드·버튼·신청서가 같이 바뀜 | 헤드 코치 확인 후 고침 |
| `build.sh` | src 세 파일을 합치고 data.txt 값을 채워 `index.html`을 만듦 | |
| `index.html` | 합쳐진 결과(실제로 보이는 홈페이지) | **직접 고치지 않음** (build.sh가 덮어씀) |
| `*.jpg`, `*.webp`, `logo.png` | 홈페이지 사진·로고 | 실제 루펠 사진만 |
| `video/index.html`, `app.js`, `style.css` | 영상 분석(루펠 비디오 시스템) 화면·코드·디자인 | 고침 |
| `video/models/` | 분석 모델. 큰 모델은 깃허브 한도(100MB) 때문에 `.part1`, `.part2` 두 조각 | 고치지 않음 |

## 작업 순서

1. 시작 전에 최신본 받기: `git pull`
2. `src/` 또는 `video/`를 고칩니다.
3. 홈페이지를 고쳤으면 `bash build.sh` (가격은 `src/part*.html`에 직접 적지 않고 `src/data.txt`에서 고칩니다. 본문에는 `{{정규_입문_가격}}`처럼 이름으로 들어 있습니다)
4. 브라우저로 확인합니다. PC와 폰 폭(390, 360) 둘 다 봅니다.
5. `git add -A && git commit -m "무엇을 바꿨는지" && git push`
6. 1~5분 뒤 실제 주소에서 PC·폰 화면을 다시 봅니다.

여러 사람이 같은 파일을 동시에 고치면 충돌이 납니다. 큰 작업은 시작 전에 팀에 알려 주세요.

## 지킬 것

- 공개 저장소입니다. 개인정보(강습생 이름·연락처·영상), 비밀 키, 비밀번호를 올리지 않습니다.
- 가격·반 구성·문구를 바꾸는 것은 헤드 코치 확인 후에 합니다.
- 자세한 작업 규칙은 `CLAUDE.md`에 있습니다. Claude Code로 작업하면 Claude가 그 파일을 먼저 읽습니다.
