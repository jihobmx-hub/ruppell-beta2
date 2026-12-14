#!/bin/bash
# 홈페이지 만들기: src/part1~3.html 을 합쳐 맨 위 index.html 을 만든다. (깃허브가 보여 주는 파일은 index.html)
# part1.html = 디자인(CSS) / part2.html = 위 메뉴·사이드 메뉴·대문·정규 강습 / part3.html = 온라인 코칭·신청·바닥글·스크립트
# index.html 은 직접 고치지 않는다. src 를 고친 뒤 이 파일을 돌린다:  bash build.sh
set -e
cd "$(dirname "$0")"
{ printf '<!doctype html>\n<html lang="ko">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="robots" content="noindex,nofollow">\n<meta name="theme-color" content="#000000">\n'
  cat src/part1.html src/part2.html src/part3.html | sed 's|<title>루펠 베타베타 시안</title>|<title>RUPPELL BMX ACADEMY · 새 시안</title>|'; } > index.html
echo "index.html 을 만들었습니다."
