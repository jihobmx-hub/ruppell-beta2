// 영상 분석은 헤드 코치만 쓴다(2026-12-18). MY RUPPELL 에 헤드 코치로 로그인하고 관리자 비밀번호를 맞힌 브라우저 창에서만 열리고, 아니면 관리자 입구로 보낸다.
// 이 파일은 인터넷으로 아무것도 보내지 않는다(같은 사이트의 저장 칸에 적힌 표시만 읽는다). 이 화면의 통신 허용 목록은 그대로다.
// 문패이지 금고가 아니다: 이 도구는 서버·자료가 없는 프로그램이라 지킬 자료가 없고, 회원 자료의 잠금은 데이터베이스가 한다.
// 내 컴퓨터 주소와 집 와이파이 주소(자동 검사, 폰 시험)는 그냥 통과한다. 주소 끝에 ?gate=1 을 붙이면 거기서도 잠금을 켠다(더 조이는 쪽이라 어디서나 된다).
(function () {
  var h = location.hostname;
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h) || /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(h);
  if (local && !/[?&]gate=1(&|$)/.test(location.search)) return;
  var ok = false;
  try { ok = sessionStorage.getItem('ruppell-coach') === '1'; } catch (e) {}
  if (!ok) location.replace('../my/#admin');
})();
