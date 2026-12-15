#!/bin/bash
# 홈페이지 만들기: src 의 조각을 합치고 src/data.txt 의 값을 채워 맨 위 index.html 을 만든다. (실제로 보이는 파일은 index.html)
#   src/head.html      = 제목·검색 설정·글꼴
#   src/styles.css     = 디자인
#   src/pages/*.html   = 화면 내용. 파일 이름 앞 숫자 순서대로 붙는다(00-menu, 10-home, 20-offline, ...)
#   src/app.js         = 동작(화면 바꾸기·신청서·메뉴·현재 인원)
#   src/data.txt       = 가격·수업 시간·최소 인원·사이트 설정. 본문의 {{이름}} 자리에 들어간다.
# index.html 은 직접 고치지 않는다. src 를 고친 뒤 이 파일을 돌린다:  bash build.sh
set -euo pipefail          # 중간에 하나라도 실패하면 멈춘다(파이프 안의 실패도 포함)
cd "$(dirname "$0")"
export LC_ALL=C
# 원본 파일이 하나라도 없거나 비어 있으면 시작하지 않는다(예전에는 빠진 채로 "만들었습니다"라고 했다)
need=(src/head.html src/styles.css src/app.js src/data.txt)
shopt -s nullglob; pages=(src/pages/*.html); shopt -u nullglob
if [ "${#pages[@]}" -eq 0 ]; then echo "src/pages 에 화면 파일이 없어 멈췄습니다(index.html 은 바꾸지 않았습니다)."; exit 1; fi
for f in "${need[@]}" "${pages[@]}"; do
  if [ ! -s "$f" ]; then echo "원본 파일이 없거나 비어 있어 멈췄습니다(index.html 은 바꾸지 않았습니다): $f"; exit 1; fi
done
args=()
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in ''|\#*) continue;; esac
  case "$line" in *=*) ;; *) echo "data.txt 에 '이름=값' 모양이 아닌 줄이 있습니다: $line"; exit 1;; esac
  k="${line%%=*}"; v="${line#*=}"
  case "$v" in *\|*|*\&*|*\\*) echo "data.txt 값에 | & \\ 는 쓸 수 없습니다: $line"; exit 1;; esac
  args+=(-e "s|{{$k}}|$v|g")
done < src/data.txt
tmp="$(mktemp)"; trap 'rm -f "${tmp:?}"' EXIT
{ cat src/head.html
  echo '<style>'; cat src/styles.css; echo '</style>'
  cat "${pages[@]}"
  echo '<script>'; cat src/app.js; echo '</script>'
} | sed "${args[@]}" > "$tmp"
if grep -q '{{[^}]*}}' "$tmp"; then
  echo "data.txt 에 없는 이름이 본문에 남아 있어 멈췄습니다(index.html 은 바꾸지 않았습니다):"; grep -o '{{[^}]*}}' "$tmp" | sort -u; rm -f "$tmp"; exit 1
fi
# 화면이 하나라도 빠지면 화면 바꾸기(route)가 멈춘다. 동작이 찾는 화면이 다 들어 있는지 본다.
for v in $(grep -o 'var views=\[[^]]*\]' src/app.js | grep -o '"[a-z-]*"' | tr -d '"'); do
  if ! grep -q "id=\"v-$v\"" "$tmp"; then echo "화면 '$v' (id=\"v-$v\") 가 없어 멈췄습니다(index.html 은 바꾸지 않았습니다). src/pages 의 파일이 빠졌는지 확인해 주세요."; exit 1; fi
done
mv "$tmp" index.html
trap - EXIT
echo "index.html 을 만들었습니다."
