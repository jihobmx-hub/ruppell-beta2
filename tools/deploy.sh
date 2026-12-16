#!/bin/bash
# 안전하게 올리기. 기본은 "점검만" 하고 올리지 않는다. 점검을 다 통과했을 때만, 그리고 --go 를 붙였을 때만 올린다.
#   bash tools/deploy.sh          점검만(아무것도 올리지 않는다)
#   bash tools/deploy.sh --go     점검을 통과하면 main 을 깃허브에 올린다(1~5분 뒤 사이트 반영)
# 이 스크립트는 파일을 대신 커밋하지 않고(git add -A 를 쓰지 않는다), 작업 폴더의 파일을 바꾸거나 되돌리지 않는다.
#   홈페이지 만들기 검사는 임시 폴더에 커밋된 내용을 꺼내서 한다(작업 폴더의 index.html 을 건드리지 않는다).
# 영상 분석(video/)을 고쳤으면 실제 영상 테스트가 필요하다:  RUPPELL_TEST_VIDEO='C:/경로/영상.mp4' bash tools/deploy.sh
#   점검만 할 때는 SKIP_VIDEO_TEST=1 로 건너뛸 수 있지만, --go(실제 올리기)에서는 건너뛸 수 없다.
# Git Bash(Windows)와 macOS 기본 bash 3.2 에서 돌도록 썼다(mapfile·${var,,} 같은 새 문법을 쓰지 않는다). macOS 에서는 아직 돌려 보지 못했다.
set -uo pipefail          # 명령이 실패하면 아래에서 하나씩 직접 확인하고 이유를 알린다(set -e 로 말없이 끝내지 않는다)
cd "$(dirname "$0")/.." || { echo "저장소 폴더로 가지 못했습니다."; exit 1; }
GO=0; [ "${1:-}" = "--go" ] && GO=1
n=0; ok(){ n=$((n+1)); echo "  [$n] 통과: $1"; }
work=""                    # 검사에 쓰는 임시 폴더(끝나면 지운다). 작업 폴더에는 테스트 기록(.deploy-*.log) 말고는 아무것도 만들지 않는다
cleanup(){ if [ -n "$work" ] && [ -d "$work" ]; then rm -rf "${work:?}"; fi; }
trap cleanup EXIT
stop(){ echo; echo "멈췄습니다: $1"; echo "아무것도 올리지 않았습니다."; exit 1; }
G(){ git -c core.quotepath=off "$@"; }                      # 한글 파일 이름을 \353\243\250 처럼 바꾸지 않고 그대로 다룬다
BADNAME='\.(mp4|mov|m4v|avi|mkv|webm|pem|key|p12|pfx)$|(^|/)\.env(\.[^/]*)?$|(^|/)node_modules/'
SECRET='AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJhbGciOi[A-Za-z0-9_-]{20,}'

echo "== 올리기 전 점검 =="
G rev-parse --git-dir >/dev/null 2>&1 || stop "git 저장소가 아닙니다."
branch="$(G branch --show-current)" || stop "지금 브랜치를 알 수 없습니다."
if [ "$branch" != "main" ]; then
  [ "$GO" = 1 ] && stop "지금 브랜치가 main 이 아닙니다($branch). 올리기는 main 에서만 합니다."
  echo "  (알림) 지금 브랜치는 $branch 입니다. 점검만 합니다."
else ok "main 브랜치"; fi

dirty="$(G status --porcelain)" || stop "git 상태를 읽지 못했습니다."
[ -z "$dirty" ] || { echo "$dirty" | head -10; stop "커밋하지 않은 변경이 있습니다. 올릴 것은 커밋하고, 아닌 것은 치운 뒤 다시 해 주세요."; }
ok "커밋하지 않은 변경 없음"

G fetch -q origin || stop "깃허브에서 최신 내용을 받지 못했습니다(인터넷 연결·로그인을 확인해 주세요)."
G rev-parse -q --verify origin/main >/dev/null || stop "깃허브의 main 을 찾지 못했습니다."
behind="$(G rev-list --count HEAD..origin/main)" || stop "깃허브와 비교하지 못했습니다."
[ "$behind" = "0" ] || stop "깃허브에 팀원이 올린 것이 $behind 개 있습니다. 먼저 받아 주세요(git pull --rebase). 겹치면 Claude 에게 '충돌 풀어 줘'."
ok "깃허브의 최신 내용 위에서 작업함"

work="$(mktemp -d)" || stop "임시 폴더를 만들지 못했습니다."

# 올라가면 안 되는 파일(공개 저장소): 영상, 비밀 설정, 설치 폴더, 99MB 넘는 파일.
# ① 지금 저장소에 들어 있는 파일. 목록을 파일로 받아 두고, 목록을 못 받았으면(git 오류) 통과시키지 않고 멈춘다. 파일 이름에 빈칸·따옴표·한글이 있어도 하나씩 정확히 본다(-z).
G ls-files -z > "$work/files" || stop "저장소의 파일 목록을 읽지 못했습니다(git ls-files 오류). 검사를 할 수 없어 멈춥니다."
[ -s "$work/files" ] || stop "저장소의 파일 목록이 비어 있습니다. 검사를 할 수 없어 멈춥니다."
bad=""; big=""
while IFS= read -r -d '' f; do
  if printf '%s\n' "$f" | tr 'A-Z' 'a-z' | grep -qE "$BADNAME"; then bad="$bad"$'\n'"  $f"; fi
  if [ -f "$f" ]; then sz="$(wc -c < "$f")" || stop "파일 크기를 읽지 못했습니다: $f"; [ "$sz" -le 99000000 ] || big="$big"$'\n'"  $f"; fi
done < "$work/files"
[ -z "$bad" ] || { echo "$bad" | head -12; stop "올라가면 안 되는 파일이 저장소에 들어 있습니다(영상·비밀 파일)."; }
[ -z "$big" ] || { echo "$big"; stop "99MB 를 넘는 파일이 있습니다(GitHub 는 100MB 를 넘는 파일을 받지 않습니다)."; }
# ② 이번에 올라갈 커밋들의 중간 기록. 중간 커밋에 넣었다가 마지막에 지운 파일도 깃허브에는 올라가서 남는다 → 올라갈 범위(origin/main..HEAD)에서 한 번이라도 넣거나 고친 파일을 모두 본다.
G log --format= --name-only --diff-filter=ACMR -z origin/main..HEAD > "$work/hist" || stop "올라갈 커밋의 기록을 읽지 못했습니다(git log 오류)."
hbad=""
while IFS= read -r -d '' f; do
  f="${f#$'\n'}"; [ -n "$f" ] || continue
  if printf '%s\n' "$f" | tr 'A-Z' 'a-z' | grep -qE "$BADNAME"; then
    case "$hbad"$'\n' in *$'\n'"  $f"$'\n'*) ;; *) hbad="$hbad"$'\n'"  $f";; esac
  fi
done < "$work/hist"
[ -z "$hbad" ] || { echo "$hbad" | head -12; stop "올라갈 커밋의 중간 기록에 올라가면 안 되는 파일이 있습니다(지금은 지웠더라도 기록에 남아 같이 올라갑니다). Claude 에게 '기록에서 빼 줘'라고 해 주세요."; }
G rev-list --objects origin/main..HEAD > "$work/objs" || stop "올라갈 내용의 목록을 읽지 못했습니다(git rev-list 오류)."
cut -d' ' -f1 "$work/objs" | G cat-file --batch-check='%(objecttype) %(objectsize) %(objectname)' > "$work/sizes" || stop "올라갈 내용의 크기를 읽지 못했습니다(git cat-file 오류)."
hbig="$(awk '$1 == "blob" && $2 > 99000000 { print "  " $3 }' "$work/sizes")"
[ -z "$hbig" ] || { echo "$hbig" | head -5; stop "올라갈 커밋의 기록에 99MB 를 넘는 파일이 있습니다."; }
ok "영상·비밀 파일·너무 큰 파일 없음(지금 파일 + 올라갈 커밋의 중간 기록)"

# 비밀 키 모양(구글 API 키, sk- 키, 개인 키, 로그인 토큰). 찾은 글자는 화면에 찍지 않고 파일과 줄 번호(기록은 커밋 번호)만 알린다(기록에 키가 남지 않게).
hit="$(G grep -nIE "$SECRET" -- . ':!tools/deploy.sh' | cut -d: -f1,2)"
rc=("${PIPESTATUS[@]}"); [ "${rc[0]}" -le 1 ] || stop "비밀 키 검사를 하지 못했습니다(git grep 오류)."
[ -z "$hit" ] || { echo "$hit" | head -10 | sed 's/^/  /'; stop "위 파일·줄에 비밀 키처럼 보이는 글자가 있습니다. 지운 뒤 다시 해 주세요(이미 올린 적이 있으면 그 키는 새로 발급)."; }
hhit="$(G log --format='%h' -E -G"$SECRET" origin/main..HEAD -- . ':!tools/deploy.sh')" || stop "올라갈 커밋의 비밀 키 검사를 하지 못했습니다(git log 오류)."
[ -z "$hhit" ] || { echo "$hhit" | head -10 | sed 's/^/  커밋 /'; stop "올라갈 커밋의 중간 기록에 비밀 키처럼 보이는 글자가 있습니다(지금은 지웠더라도 기록에 남아 같이 올라갑니다). 그 키는 새로 발급하고, Claude 에게 '기록에서 빼 줘'라고 해 주세요."; }
ok "비밀 키 모양 없음(지금 파일 + 올라갈 커밋의 중간 기록)"

# index.html 이 src 에서 만든 것과 같은가. 커밋된 내용을 임시 폴더에 꺼내 거기서 만들어 본다(작업 폴더는 건드리지 않는다).
G cat-file -e HEAD:index.html 2>/dev/null || stop "저장소에 index.html 이 없습니다. bash build.sh 를 돌리고 index.html 을 커밋해 주세요."
mkdir "$work/b" || stop "임시 폴더를 만들지 못했습니다."
G archive -o "$work/b.tar" HEAD build.sh src index.html || stop "커밋된 내용을 꺼내지 못했습니다(build.sh·src·index.html 이 모두 커밋돼 있어야 합니다)."
tar -xf "$work/b.tar" -C "$work/b" || stop "커밋된 내용을 풀지 못했습니다."
cp "$work/b/index.html" "$work/index.committed" || stop "index.html 을 읽지 못했습니다."
bash "$work/b/build.sh" >/dev/null || stop "홈페이지 만들기(build.sh)가 실패했습니다. bash build.sh 를 직접 돌려 이유를 확인해 주세요."
cmp -s "$work/b/index.html" "$work/index.committed" || stop "index.html 이 src 와 다릅니다. bash build.sh 를 돌리고 index.html 을 같이 커밋해 주세요."
ok "index.html 이 src 에서 만든 것과 같음"

echo "  테스트를 돌립니다(약 2분)…"
npm test > .deploy-test.log 2>&1 || { grep -E '^[[:space:]]+(x|✘)|failed|✖' .deploy-test.log | head -20; stop "테스트가 실패했습니다(전체 기록: .deploy-test.log)."; }
sum="$(grep -E 'ℹ pass|ℹ fail| passed| failed| skipped' .deploy-test.log | tr -s ' ' | tr '\n' ' ')"
case "$sum" in *passed*) ;; *) stop "테스트 결과를 확인하지 못했습니다(전체 기록: .deploy-test.log).";; esac
ok "테스트 통과: $sum"

if ! G diff --quiet origin/main HEAD -- video/; then
  if [ -n "${RUPPELL_TEST_VIDEO:-}" ] && [ -f "$RUPPELL_TEST_VIDEO" ]; then
    echo "  영상 분석이 바뀌어 실제 영상 테스트를 돌립니다(약 25분)…"
    npm run test:video > .deploy-video.log 2>&1 || { grep -E '^[[:space:]]+(x|✘)|failed' .deploy-video.log | head -20; stop "실제 영상 테스트가 실패했습니다(전체 기록: .deploy-video.log)."; }
    vsum="$(grep -E ' passed| failed| skipped' .deploy-video.log | tr -s ' ' | tr '\n' ' ')"
    case "$vsum" in *skipped*|*failed*) stop "실제 영상 테스트가 건너뛰어졌거나 실패했습니다: $vsum";; *passed*) ;; *) stop "실제 영상 테스트 결과를 확인하지 못했습니다(전체 기록: .deploy-video.log).";; esac
    ok "실제 영상 테스트 통과: $vsum"
  elif [ "$GO" = 1 ]; then stop "영상 분석(video/)이 바뀌었습니다. 올리려면 실제 영상 테스트가 꼭 필요합니다(건너뛸 수 없습니다): RUPPELL_TEST_VIDEO='C:/경로/영상.mp4' bash tools/deploy.sh --go"
  elif [ "${SKIP_VIDEO_TEST:-}" = "1" ]; then echo "  (경고) 영상 분석이 바뀌었는데 실제 영상 테스트를 건너뛰었습니다. 점검만 할 때의 일이고, 올릴 때(--go)는 건너뛸 수 없습니다."
  else stop "영상 분석(video/)이 바뀌었습니다. 실제 영상 테스트가 필요합니다: RUPPELL_TEST_VIDEO='C:/경로/영상.mp4' bash tools/deploy.sh"; fi
else ok "영상 분석은 바뀌지 않음(실제 영상 테스트 생략)"; fi

echo; echo "== 올라갈 내용 (깃허브 → 지금) =="
G log --oneline origin/main..HEAD | sed 's/^/  /'
G diff --stat origin/main HEAD | tail -1 | sed 's/^/  /'
[ -n "$(G log --oneline origin/main..HEAD)" ] || { echo "  올릴 것이 없습니다."; exit 0; }

if [ "$GO" != 1 ]; then echo; echo "점검을 모두 통과했습니다. 올리지는 않았습니다. 올리려면: bash tools/deploy.sh --go"; exit 0; fi

tag="before-deploy-$(date +%Y%m%d-%H%M%S)"
G tag "$tag" origin/main || stop "되돌릴 지점(태그)을 만들지 못했습니다."     # 되돌릴 지점: 올리기 직전의 사이트
G push -q origin main || { G tag -d "$tag" >/dev/null 2>&1; stop "깃허브에 올리지 못했습니다(인터넷 연결·로그인을 확인해 주세요)."; }
G push -q origin "$tag" || echo "  (알림) 되돌릴 지점 태그 $tag 는 이 컴퓨터에만 있습니다(깃허브에 올리지 못했습니다)."
echo; echo "올렸습니다. 1~5분 뒤 사이트에 반영됩니다. 실제 주소에서 PC·폰으로 확인해 주세요."
echo "문제가 생기면 되돌리기(기록을 지우지 않고 되돌리는 커밋을 만든다):"
echo "  git revert --no-edit $tag..HEAD && bash tools/deploy.sh --go"
