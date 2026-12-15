#!/bin/bash
# 홈페이지 만들기: src 의 조각을 합치고 src/data.txt 의 값을 채워 맨 위 index.html 을 만든다. (실제로 보이는 파일은 index.html)
#   src/head.html      = 제목·검색 설정·글꼴
#   src/styles.css     = 디자인
#   src/pages/*.html   = 화면 내용. 파일 이름 앞 숫자 순서대로 붙는다(00-menu, 10-home, 20-offline, ...)
#   src/app.js         = 동작(화면 바꾸기·신청서·메뉴·현재 인원)
#   src/data.txt       = 가격·수업 시간·최소 인원·사이트 설정. 본문의 {{이름}} 자리에 들어간다.
# index.html 은 직접 고치지 않는다. src 를 고친 뒤 이 파일을 돌린다:  bash build.sh
set -e
cd "$(dirname "$0")"
export LC_ALL=C
args=()
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in ''|\#*) continue;; esac
  case "$line" in *=*) ;; *) echo "data.txt 에 '이름=값' 모양이 아닌 줄이 있습니다: $line"; exit 1;; esac
  k="${line%%=*}"; v="${line#*=}"
  case "$v" in *\|*|*\&*|*\\*) echo "data.txt 값에 | & \\ 는 쓸 수 없습니다: $line"; exit 1;; esac
  args+=(-e "s|{{$k}}|$v|g")
done < src/data.txt
tmp="$(mktemp)"
{ cat src/head.html
  echo '<style>'; cat src/styles.css; echo '</style>'
  cat src/pages/*.html
  echo '<script>'; cat src/app.js; echo '</script>'
} | sed "${args[@]}" > "$tmp"
if grep -q '{{[^}]*}}' "$tmp"; then
  echo "data.txt 에 없는 이름이 본문에 남아 있어 멈췄습니다(index.html 은 바꾸지 않았습니다):"; grep -o '{{[^}]*}}' "$tmp" | sort -u; rm -f "$tmp"; exit 1
fi
mv "$tmp" index.html
echo "index.html 을 만들었습니다."
