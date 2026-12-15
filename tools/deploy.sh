#!/bin/bash
# 안전하게 올리기. 기본은 "점검만" 하고 올리지 않는다. 점검을 다 통과했을 때만, 그리고 --go 를 붙였을 때만 올린다.
#   bash tools/deploy.sh          점검만(아무것도 올리지 않는다)
#   bash tools/deploy.sh --go     점검을 통과하면 main 을 깃허브에 올린다(1~5분 뒤 사이트 반영)
# 이 스크립트는 파일을 대신 커밋하지 않는다(git add -A 를 쓰지 않는다). 올릴 것은 먼저 직접 커밋해 둔다.
#   → 실수로 영상·비밀 파일·작업 중인 파일이 같이 올라가는 일을 막는다.
# 영상 분석(video/)을 고쳤으면 실제 영상 테스트도 돌려야 한다:  RUPPELL_TEST_VIDEO='C:/경로/영상.mp4' bash tools/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
GO=0; [ "${1:-}" = "--go" ] && GO=1
n=0; ok(){ n=$((n+1)); echo "  [$n] 통과: $1"; }
stop(){ echo; echo "멈췄습니다: $1"; echo "아무것도 올리지 않았습니다."; exit 1; }

echo "== 올리기 전 점검 =="
branch="$(git branch --show-current)"
if [ "$branch" != "main" ]; then
  [ "$GO" = 1 ] && stop "지금 브랜치가 main 이 아닙니다($branch). 올리기는 main 에서만 합니다."
  echo "  (알림) 지금 브랜치는 $branch 입니다. 점검만 합니다."
else ok "main 브랜치"; fi

[ -z "$(git status --porcelain)" ] || { git status --short | head -10; stop "커밋하지 않은 변경이 있습니다. 올릴 것은 커밋하고, 아닌 것은 치운 뒤 다시 해 주세요."; }
ok "커밋하지 않은 변경 없음"

git fetch -q origin
behind="$(git rev-list --count HEAD..origin/main)"
[ "$behind" = "0" ] || stop "깃허브에 팀원이 올린 것이 $behind 개 있습니다. 먼저 받아 주세요(git pull --rebase). 겹치면 Claude 에게 '충돌 풀어 줘'."
ok "깃허브의 최신 내용 위에서 작업함"

# 올라가면 안 되는 파일(공개 저장소): 영상, 비밀 설정, 설치 폴더
bad="$(git ls-files | grep -iE '\.(mp4|mov|m4v|avi|mkv|webm)$|(^|/)\.env|(^|/)node_modules/|\.pem$|\.key$' || true)"
[ -z "$bad" ] || { echo "$bad" | head; stop "올라가면 안 되는 파일이 저장소에 들어 있습니다(영상·비밀 파일)."; }
big="$(git ls-files -z | xargs -0 -I{} sh -c 'f="{}"; [ -f "$f" ] && [ "$(wc -c < "$f")" -gt 99000000 ] && echo "$f" || true')"
[ -z "$big" ] || { echo "$big"; stop "99MB 를 넘는 파일이 있습니다(GitHub 는 100MB 를 넘는 파일을 받지 않습니다)."; }
ok "영상·비밀 파일·너무 큰 파일 없음"

# 비밀 키 모양(구글 API 키, sk- 키, 개인 키, 로그인 토큰)
hit="$(git grep -nIE 'AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJhbGciOi[A-Za-z0-9_-]{20,}' -- . ':!tools/deploy.sh' | cut -c1-80 || true)"
[ -z "$hit" ] || { echo "$hit" | head; stop "비밀 키처럼 보이는 글자가 있습니다. 지운 뒤 다시 해 주세요(이미 올린 적이 있으면 그 키는 새로 발급)."; }
ok "비밀 키 모양 없음"

bash build.sh >/dev/null || stop "홈페이지 만들기(build.sh)가 실패했습니다."
git diff --quiet -- index.html || { git checkout -- index.html; stop "index.html 이 src 와 다릅니다. bash build.sh 를 돌리고 index.html 을 같이 커밋해 주세요."; }
ok "index.html 이 src 에서 만든 것과 같음"

echo "  테스트를 돌립니다(약 2분)…"
npm test > .deploy-test.log 2>&1 || { tail -25 .deploy-test.log; stop "테스트가 실패했습니다(전체 기록: .deploy-test.log)."; }
ok "테스트 통과: $(grep -E 'ℹ pass|passed' .deploy-test.log | tr -s ' ' | tr '\n' ' ')"

if ! git diff --quiet origin/main HEAD -- video/; then
  if [ -n "${RUPPELL_TEST_VIDEO:-}" ] && [ -f "$RUPPELL_TEST_VIDEO" ]; then
    echo "  영상 분석이 바뀌어 실제 영상 테스트를 돌립니다(약 10분)…"
    npm run test:video > .deploy-video.log 2>&1 || { tail -25 .deploy-video.log; stop "실제 영상 테스트가 실패했습니다(전체 기록: .deploy-video.log)."; }
    ok "실제 영상 테스트 통과: $(grep -E 'passed' .deploy-video.log | tr -s ' ')"
  elif [ "${SKIP_VIDEO_TEST:-}" = "1" ]; then echo "  (경고) 영상 분석이 바뀌었는데 실제 영상 테스트를 건너뛰었습니다(SKIP_VIDEO_TEST=1)."
  else stop "영상 분석(video/)이 바뀌었습니다. 실제 영상 테스트가 필요합니다: RUPPELL_TEST_VIDEO='C:/경로/영상.mp4' bash tools/deploy.sh"; fi
else ok "영상 분석은 바뀌지 않음(실제 영상 테스트 생략)"; fi

echo; echo "== 올라갈 내용 (깃허브 → 지금) =="
git log --oneline origin/main..HEAD | sed 's/^/  /'
git diff --stat origin/main HEAD | tail -1 | sed 's/^/  /'
[ -n "$(git log --oneline origin/main..HEAD)" ] || { echo "  올릴 것이 없습니다."; exit 0; }

if [ "$GO" != 1 ]; then echo; echo "점검을 모두 통과했습니다. 올리지는 않았습니다. 올리려면: bash tools/deploy.sh --go"; exit 0; fi

tag="before-deploy-$(date +%Y%m%d-%H%M%S)"
git tag "$tag" origin/main            # 되돌릴 지점: 올리기 직전의 사이트
git push -q origin main
git push -q origin "$tag"
echo; echo "올렸습니다. 1~5분 뒤 사이트에 반영됩니다. 실제 주소에서 PC·폰으로 확인해 주세요."
echo "문제가 생기면 되돌리기(기록을 지우지 않고 되돌리는 커밋을 만든다):"
echo "  git revert --no-edit $tag..HEAD && bash tools/deploy.sh --go"
