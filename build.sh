#!/bin/bash
# 홈페이지 만들기: src 의 조각을 합치고 src/data.txt 의 값을 채워 맨 위 index.html 을 만든다. (실제로 보이는 파일은 index.html)
#   src/head.html      = 제목·검색 설정·글꼴
#   src/styles.css     = 디자인
#   src/pages/*.html   = 화면 내용. 파일 이름 앞 숫자 순서대로 붙는다(00-menu, 10-home, 20-offline, ...)
#   src/app.js         = 동작(화면 바꾸기·신청서·메뉴·현재 인원)
#   src/data.txt       = 가격·수업 시간·최소 인원·사이트 설정. 본문의 {{이름}} 자리에 들어간다.
# index.html 은 직접 고치지 않는다. src 를 고친 뒤 이 파일을 돌린다:  bash build.sh
# 다른 곳에 만들어 보기만 하려면(작업 폴더의 index.html 을 건드리지 않는다):  OUT=/어디/index.html bash build.sh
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
# data.txt 확인.
#   값은 세 군데에 들어간다: HTML 글자, HTML 속성("…" 안), 자바스크립트 글자열("…" 안). 들어가는 자리에 맞게 바꿔 넣는다(아래 fill).
#     HTML 자리:  &  →  &amp;   "  →  &quot;   '  →  &#39;
#     자바스크립트 자리:  "  →  \"   '  →  \'
#   그래서 작은따옴표(Ruppell's)나 &(주소의 a=1&b=2)는 써도 된다. 어느 자리에서도 안전하게 바꿀 수 없는 글자  < > \ `  와 보이지 않는 제어 글자는 받지 않는다.
#   이름별로 모양도 본다(가격·인원·시간·주소·전화·사업자번호·인스타그램·검색 노출). 모양이 정해지지 않은 값(사이트 제목)은 위 글자 규칙만 본다.
re_url='^https://[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}(:[0-9]{1,5})?(/[A-Za-z0-9._~%/+=&?,:@-]*)?$'
re_money='^([0-9]{1,3}(,[0-9]{3})+|[0-9]+)$'
re_phone='^0[0-9]{1,2}-[0-9]{3,4}-[0-9]{4}$'
re_biz='^[0-9]{3}-[0-9]{2}-[0-9]{5}$'
re_insta='^[0-9A-Za-z._]{1,30}$'
seen=$'\n'; nkeys=0
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$line" in ''|\#*) continue;; esac
  case "$line" in *=*) ;; *) stop "data.txt 에 '이름=값' 모양이 아닌 줄이 있습니다: $line";; esac
  k="${line%%=*}"; v="${line#*=}"
  case "$k" in ''|*[!0-9A-Za-z_$'\x80'-$'\xff']*) stop "data.txt 의 이름에는 한글·영문·숫자·_ 만 쓸 수 있습니다: $line";; esac
  case "$seen" in *$'\n'"$k"$'\n'*) stop "data.txt 에 같은 이름이 두 번 있습니다(어느 값이 들어갈지 알 수 없습니다): $k";; esac
  seen="$seen$k"$'\n'; nkeys=$((nkeys+1))
  [ -n "$v" ] || stop "data.txt 의 값이 비어 있습니다: $k"
  case "$v" in *\\*|*\<*|*\>*|*\`*|*[$'\x01'-$'\x1f']*) stop "data.txt 값에 < > \\ \` 와 제어 글자는 쓸 수 없습니다: $line";; esac
  bad=""
  case "$k" in
    *_가격|*_최소|*_정원)          case "$v" in *[!0-9]*) bad="숫자만 쓸 수 있습니다";; esac;;
    온라인_*)                       [[ "$v" =~ $re_money ]] || bad="12,000 처럼 숫자와 세 자리마다의 쉼표만 쓸 수 있습니다";;
    *_기간|*_수업|*_시간)           case "$v" in *[!0-9A-Za-z\ $'\x80'-$'\xff']*) bad="글자·숫자·빈칸만 쓸 수 있습니다";; esac;;
    설정_현재인원_주소)             [[ "$v" =~ $re_url ]] || bad="https://사이트이름/… 모양의 주소여야 합니다";;
    설정_검색_노출)                 case "$v" in noindex,nofollow|index,follow) ;; *) bad="noindex,nofollow 또는 index,follow 여야 합니다";; esac;;
    설정_문의_전화)                 [[ "$v" =~ $re_phone ]] || bad="010-1234-5678 모양이어야 합니다";;
    설정_사업자번호)                [[ "$v" =~ $re_biz ]] || bad="123-45-67890 모양이어야 합니다";;
    설정_인스타그램)                [[ "$v" =~ $re_insta ]] || bad="영문·숫자·.·_ 만 쓸 수 있습니다";;
  esac
  [ -z "$bad" ] || stop "data.txt 의 $k 값이 잘못됐습니다($bad): $v"
done < src/data.txt
[ "$nkeys" -gt 0 ] || stop "data.txt 에 값이 하나도 없습니다."
# {{이름}} 자리에 값을 넣는다. mode=html 이면 HTML 자리에 맞게, mode=js 이면 자바스크립트 글자열에 맞게 바꿔 넣는다. data.txt 에 없는 이름은 그대로 둔다(아래에서 잡는다).
fill(){ # $1 = html | js,  $2.. = 파일
  local mode="$1"; shift
  awk -v mode="$mode" '
    function esc(v,   i, c, o){ o = ""
      for(i = 1; i <= length(v); i++){ c = substr(v, i, 1)
        if(mode == "html"){ if(c == "&") c = "&amp;"; else if(c == "\"") c = "&quot;"; else if(c == "\x27") c = "&#39;" }
        else if(c == "\"" || c == "\x27") c = "\\" c
        o = o c }
      return o }
    FNR == NR { sub(/\r$/, ""); if($0 == "" || substr($0, 1, 1) == "#") next
      p = index($0, "="); if(p > 1) map[substr($0, 1, p - 1)] = substr($0, p + 1); next }
    { line = $0; out = ""
      while((i = index(line, "{{")) > 0){
        j = index(substr(line, i + 2), "}}"); if(j == 0) break
        k = substr(line, i + 2, j - 1)
        if(k in map) out = out substr(line, 1, i - 1) esc(map[k]); else out = out substr(line, 1, i + j + 2)
        line = substr(line, i + j + 3) }
      print out line }' src/data.txt "$@"
}
tmp="$(mktemp)"; trap 'rm -f "${tmp:?}"' EXIT
{ fill html src/head.html
  echo '<style>'; cat src/styles.css; echo '</style>'
  fill html "${pages[@]}"
  echo '<script>'; fill js src/app.js; echo '</script>'
} > "$tmp"
if grep -q '{{[^}]*}}' "$tmp"; then
  echo "data.txt 에 없는 이름이 본문에 남아 있어 멈췄습니다(index.html 은 바꾸지 않았습니다):"; grep -o '{{[^}]*}}' "$tmp" | sort -u; exit 1
fi
# 화면이 하나라도 빠지면 화면 바꾸기(route)가 멈춘다. 동작이 찾는 화면과 메뉴·바닥글이 다 들어 있는지 본다.
#   화면 목록은 src/app.js 의 views 에서 읽는다. 띄어쓰기·줄바꿈·따옴표 종류가 달라도 읽고, 목록을 못 읽으면 통과시키지 않고 멈춘다.
#   그와 별개로, 꼭 있어야 하는 화면 5개는 여기에도 적어 두고 확인한다(app.js 를 어떻게 쓰든 빠지면 안 되는 화면).
views="$(tr '\n' ' ' < src/app.js | grep -oE 'views[[:space:]]*=[[:space:]]*\[[^]]*\]' | head -1 | grep -oE "[\"'][a-z0-9-]+[\"']" | tr -d "\"'" || true)"
[ -n "$views" ] || stop "src/app.js 에서 화면 목록(views)을 읽지 못해 멈췄습니다. var views=[\"home\", …] 모양인지 확인해 주세요."
for v in $views home offline online apply-offline apply-online; do
  grep -q "id=\"v-$v\"" "$tmp" || stop "화면 '$v' (id=\"v-$v\") 가 없어 멈췄습니다. src/pages 의 파일 내용을 확인해 주세요."
done
for id in side mbtn navcta; do grep -q "id=\"$id\"" "$tmp" || stop "메뉴(id=\"$id\")가 없어 멈췄습니다. src/pages/00-menu.html 을 확인해 주세요."; done
grep -q '<footer' "$tmp" || stop "바닥글(<footer>)이 없어 멈췄습니다. src/pages/90-footer.html 을 확인해 주세요."
out="${OUT:-index.html}"
mv "$tmp" "$out"
trap - EXIT
echo "$out 을 만들었습니다."
