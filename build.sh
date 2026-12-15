#!/bin/bash
# 홈페이지 만들기: src/part1~3.html 을 합치고 src/data.txt 의 값을 채워 맨 위 index.html 을 만든다. (깃허브가 보여 주는 파일은 index.html)
# part1.html = 디자인(CSS) / part2.html = 위 메뉴·사이드 메뉴·대문·정규 강습 / part3.html = 온라인 코칭·신청·바닥글·스크립트
# data.txt   = 가격·수업 시간·최소 인원. 본문의 {{이름}} 자리에 들어간다. 가격은 data.txt 한 곳만 고친다.
# index.html 은 직접 고치지 않는다. src 를 고친 뒤 이 파일을 돌린다:  bash build.sh
set -e
cd "$(dirname "$0")"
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
{ printf '<!doctype html>\n<html lang="ko">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="robots" content="noindex,nofollow">\n<meta name="theme-color" content="#000000">\n'
  cat src/part1.html src/part2.html src/part3.html | sed 's|<title>루펠 베타베타 시안</title>|<title>RUPPELL BMX ACADEMY · 새 시안</title>|' | sed "${args[@]}"; } > "$tmp"
if grep -n -o '{{[^}]*}}' "$tmp" | sort -u | head -5 | grep -q .; then
  echo "data.txt 에 없는 이름이 본문에 남아 있어 멈췄습니다(index.html 은 바꾸지 않았습니다):"; grep -o '{{[^}]*}}' "$tmp" | sort -u; rm -f "$tmp"; exit 1
fi
mv "$tmp" index.html
echo "index.html 을 만들었습니다."
