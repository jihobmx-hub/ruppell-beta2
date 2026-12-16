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
stop(){ echo "$1"; echo "(index.html 은 바꾸지 않았습니다)"; exit 1; }
# 원본 파일이 하나라도 없거나 비어 있으면 시작하지 않는다(예전에는 빠진 채로 "만들었습니다"라고 했다).
# 화면 파일 7개는 이름을 적어 두고 하나씩 확인한다. 화면을 새로 만들면 여기에 이름을 더한다(더하지 않아도 src/pages/*.html 은 모두 붙는다).
need=(src/head.html src/styles.css src/app.js src/data.txt
      src/pages/00-menu.html src/pages/10-home.html src/pages/20-offline.html src/pages/30-online.html
      src/pages/40-apply-offline.html src/pages/50-apply-online.html src/pages/90-footer.html)
shopt -s nullglob; pages=(src/pages/*.html); shopt -u nullglob
for f in "${need[@]}" "${pages[@]}"; do
  [ -s "$f" ] || stop "원본 파일이 없거나 비어 있어 멈췄습니다: $f"
done
# data.txt 확인. 값은 HTML(글자·속성)과 자바스크립트 글자열("…") 안에 그대로 들어가므로, 어느 쪽이든 깨뜨릴 수 있는 글자는 받지 않는다.
#   모든 값: 비어 있으면 안 되고  " ' < > ` | & \  를 쓸 수 없다.
#   이름별: 가격·인원 = 숫자 / 온라인 가격 = 숫자와 쉼표 / 주소 = https 주소 / 검색 노출 = 정해진 두 값 / 전화·사업자번호 = 숫자와 -
args=(); seen=$'\n'
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in ''|\#*) continue;; esac
  case "$line" in *=*) ;; *) stop "data.txt 에 '이름=값' 모양이 아닌 줄이 있습니다: $line";; esac
  k="${line%%=*}"; v="${line#*=}"
  case "$k" in ''|*[!0-9A-Za-z_$'\x80'-$'\xff']*) stop "data.txt 의 이름에는 한글·영문·숫자·_ 만 쓸 수 있습니다: $line";; esac
  case "$seen" in *$'\n'"$k"$'\n'*) stop "data.txt 에 같은 이름이 두 번 있습니다(어느 값이 들어갈지 알 수 없습니다): $k";; esac
  seen="$seen$k"$'\n'
  [ -n "$v" ] || stop "data.txt 의 값이 비어 있습니다: $k"
  case "$v" in *\|*|*\&*|*\\*|*\"*|*\'*|*\<*|*\>*|*\`*) stop "data.txt 값에 | & \\ \" ' < > \` 는 쓸 수 없습니다: $line";; esac
  bad=""
  case "$k" in
    *_가격|*_최소|*_정원)          case "$v" in *[!0-9]*) bad="숫자만 쓸 수 있습니다";; esac;;
    온라인_*)                       case "$v" in *[!0-9,]*|,*|*,) bad="숫자와 쉼표만 쓸 수 있습니다";; esac;;
    설정_현재인원_주소)             case "$v" in https://*) case "${v#https://}" in ''|*[!0-9A-Za-z./_?=%-]*) bad="주소에 쓸 수 없는 글자가 있습니다";; esac;; *) bad="https:// 로 시작하는 주소여야 합니다";; esac;;
    설정_검색_노출)                 case "$v" in noindex,nofollow|index,follow) ;; *) bad="noindex,nofollow 또는 index,follow 여야 합니다";; esac;;
    설정_문의_전화|설정_사업자번호) case "$v" in *[!0-9-]*) bad="숫자와 - 만 쓸 수 있습니다";; esac;;
    설정_인스타그램)                case "$v" in *[!0-9A-Za-z._]*) bad="영문·숫자·.·_ 만 쓸 수 있습니다";; esac;;
  esac
  [ -z "$bad" ] || stop "data.txt 의 $k 값이 잘못됐습니다($bad): $v"
  args+=(-e "s|{{$k}}|$v|g")
done < src/data.txt
tmp="$(mktemp)"; trap 'rm -f "${tmp:?}"' EXIT
{ cat src/head.html
  echo '<style>'; cat src/styles.css; echo '</style>'
  cat "${pages[@]}"
  echo '<script>'; cat src/app.js; echo '</script>'
} | sed "${args[@]}" > "$tmp"
if grep -q '{{[^}]*}}' "$tmp"; then
  echo "data.txt 에 없는 이름이 본문에 남아 있어 멈췄습니다(index.html 은 바꾸지 않았습니다):"; grep -o '{{[^}]*}}' "$tmp" | sort -u; exit 1
fi
# 화면이 하나라도 빠지면 화면 바꾸기(route)가 멈춘다. 동작이 찾는 화면과 메뉴·바닥글이 다 들어 있는지 본다.
for v in $(grep -o 'var views=\[[^]]*\]' src/app.js | grep -o '"[a-z-]*"' | tr -d '"'); do
  grep -q "id=\"v-$v\"" "$tmp" || stop "화면 '$v' (id=\"v-$v\") 가 없어 멈췄습니다. src/pages 의 파일 내용을 확인해 주세요."
done
for id in side mbtn navcta; do grep -q "id=\"$id\"" "$tmp" || stop "메뉴(id=\"$id\")가 없어 멈췄습니다. src/pages/00-menu.html 을 확인해 주세요."; done
grep -q '<footer' "$tmp" || stop "바닥글(<footer>)이 없어 멈췄습니다. src/pages/90-footer.html 을 확인해 주세요."
mv "$tmp" index.html
trap - EXIT
echo "index.html 을 만들었습니다."
