/* MY RUPPELL 화면. 로그인하면 실제 자료를 쓴다. 파일 안의 이름·숫자는 내 컴퓨터에서 화면을 볼 때만 쓰는 예시다. */
(function () {
  'use strict';

  var CLASSES = ['프리스타일 입문·초급반', '프리스타일 중급반', '프리스타일 엘리트반', '레이싱 입문·초급반', '레이싱 중급반', '레이싱 엘리트반', '루펠 원', '밸런스 바이크', '온라인 코칭'];

  /* 온라인 상품. keep = 피드백 받은 날부터 영상을 보관하는 기간, n = 처음 넣는 건수(매일 코칭은 건수로 세지 않는다) */
  var PRODUCTS = [
    { k: '무료 체험', n: 1, keep: '1주일', d: 7 },
    { k: '1건 피드백', n: 1, keep: '1개월', m: 1 },
    { k: '3건 묶음', n: 3, keep: '3개월', m: 3 },
    { k: '5건 묶음', n: 5, keep: '5개월', m: 5 },
    { k: '1개월 매일 코칭', n: 0, keep: '1년', m: 12, daily: true }
  ];
  function prod(k) { return PRODUCTS.filter(function (p) { return p.k === k; })[0]; }
  function delDate(from, k) {
    var p = prod(k), a = from.split('-').map(Number), dt = new Date(Date.UTC(a[0], a[1] - 1, a[2]));
    if (!p) return '';
    if (p.d) dt.setUTCDate(dt.getUTCDate() + p.d); else dt.setUTCMonth(dt.getUTCMonth() + p.m);
    return dt.toISOString().slice(0, 10);
  }

  var S = {
    role: 'guest',
    kid: 1,
    students: [
      { id: 1, name: '김루펠', cls: '프리스타일 입문·초급반', left: 4, linked: true },
      { id: 2, name: '김하늘', cls: '온라인 코칭', prod: '3건 묶음', left: 2, linked: true },
      { id: 3, name: '이루펠', cls: '프리스타일 입문·초급반', left: 1, linked: true },
      { id: 4, name: '박루펠', cls: '프리스타일 입문·초급반', left: 4, linked: false },
      { id: 5, name: '최루펠', cls: '온라인 코칭', prod: '1개월 매일 코칭', left: 0, start: '2026-12-17', linked: true },
      { id: 6, name: '정루펠', cls: '밸런스 바이크', left: 5, linked: true }
    ],
    myKids: [1, 2, 5],
    videos: [
      { id: 11, sid: 2, title: '바니홉', sent: '2026-12-16', note: '뒷바퀴가 잘 안 뜹니다.', status: 'wait' },
      { id: 10, sid: 2, title: '메뉴얼', sent: '2026-12-09', note: '', status: 'done', fbDate: '2026-12-09', del: '2027-03-09',
        fb: { first: '(예시) 가장 먼저 고칠 점이 여기에 들어갑니다.', how: '(예시) 맞춤 연습 방법이 여기에 들어갑니다.', next: '(예시) 다음 연습 방향이 여기에 들어갑니다.' } },
      { id: 12, sid: 5, title: '윌리', sent: '2026-12-17', note: '', status: 'wait' }
    ],
    att: {},          /* 지금 화면에서 고른 것(저장 전) */
    rec: {},          /* 저장된 출석 기록. '날짜|강습생번호' → 'y'(출석) 또는 'n'(결석) */
    attDate: '2026-12-17',
    attCls: '프리스타일 입문·초급반',
    joinWho: 'self',
    smsSent: false
  };

  /* 실제 로그인(Supabase). 아래 키는 공개용(publishable) 키라 화면 코드에 넣어도 된다. 비밀 키는 여기에 절대 넣지 않는다. */
  var SB_URL = 'https://vcsnnrpdjowrcnbqelde.supabase.co';
  var SB_KEY = 'sb_publishable_Ge0HurJfJ1meghmb2yDLMw_d0dCDEji';
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;
  var USER = null;   /* 로그인한 사람. 없으면 null */
  function provName() {
    var p = USER && USER.app_metadata && USER.app_metadata.provider;
    return p === 'kakao' ? '카카오' : p === 'google' ? '구글' : '';
  }
  function signIn(p) {
    if (!sb) return toast('로그인 준비 파일을 불러오지 못했습니다. 인터넷 연결을 확인해 주십시오.');
    sb.auth.signInWithOAuth({ provider: p, options: { redirectTo: location.origin + location.pathname } }).then(function (r) {
      if (r.error) toast('로그인을 시작하지 못했습니다. 잠시 뒤 다시 눌러 주십시오.');
    });
  }

  /* ── 실제 자료(로그인했을 때만). 읽기는 직접, 바꾸기는 전부 서버 함수(rpc)로 한다 ── */
  var LIVE = false, INVITE = null, DEMO = JSON.stringify(S);
  try { INVITE = sessionStorage.getItem('invite'); } catch (e) {}
  var inv = /[?&]invite=([0-9a-f]{32})/.exec(location.search);
  if (inv) { INVITE = { code: inv[1] }; try { sessionStorage.setItem('invite', JSON.stringify(INVITE)); } catch (e) {} history.replaceState(null, '', location.pathname + '#invite'); }
  else if (INVITE) { try { INVITE = JSON.parse(INVITE); } catch (e) { INVITE = null; } }
  function dropInvite() { INVITE = null; try { sessionStorage.removeItem('invite'); } catch (e) {} }
  function fail(msg) { return function (r) { if (r && r.error) { toast(msg); throw r.error; } return r; }; }
  function loadAtt() {
    return sb.from('attendance').select('student_id,day,status').eq('day', S.attDate).then(function (r) {
      S.rec = {}; S.att = {};
      (r.data || []).forEach(function (a) { S.rec[a.day + '|' + a.student_id] = a.status; });
    });
  }
  function load() {
    return sb.rpc('admin_pin_state').then(function (r) {
      /* 관리자 비밀번호 상태: no(헤드 코치 아님) / none(아직 안 정함) / need(입력 필요) / locked(잠김) / ok(열림).
         서버가 열려 있어도(12시간) 브라우저를 새로 열었으면 다시 묻는다. */
      var st = r.data || 'no', admin = st !== 'no';
      if (st === 'ok' && !pinOk()) st = 'need';
      S.pin = admin ? st : null;
      if (admin && st !== 'ok') { S.role = 'admin'; S.students = []; S.videos = []; S.myKids = []; coach(false); return; }
      var q = admin ? sb.rpc('admin_students') : sb.from('students').select('id,name,cls,prod,left_count,start_date').order('created_at');
      return Promise.all([q, sb.from('videos').select('*').order('created_at', { ascending: false })]).then(function (rs) {
        if (rs[0].error || rs[1].error) { toast('자료를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주십시오.'); return; }
        S.students = rs[0].data.map(function (x) {
          return { id: x.id, name: x.name, cls: x.cls, prod: x.prod || undefined, left: x.left_count, start: x.start_date, linked: admin ? x.linked : true, code: x.invite_code };
        });
        S.videos = rs[1].data.map(function (v) {
          return { id: v.id, sid: v.student_id, title: v.title, sent: v.sent_on, note: v.note, status: v.status, fbDate: v.fb_on, del: v.delete_on, hasFile: !!v.file_key, hasFb: !!v.fb_file_key,
            fb: v.status === 'done' ? { first: v.fb_first, how: v.fb_how, next: v.fb_next } : undefined };
        });
        S.myKids = admin ? [] : S.students.map(function (x) { return x.id; });
        if (!stu(S.kid)) S.kid = S.myKids[0];
        S.role = admin ? 'admin' : 'member'; coach(admin);
        if (admin) {
          S.attDate = today();
          if (!S.students.some(function (x) { return x.cls === S.attCls; })) S.attCls = (S.students.filter(function (x) { return x.cls !== '온라인 코칭'; })[0] || {}).cls || CLASSES[0];
          return loadAtt();
        }
      });
    });
  }
  function reload() { return load().then(render); }
  /* 영상 파일: 서버 함수(video-url)가 잠깐만 쓸 수 있는 주소를 내어 주고, 파일은 그 주소로 R2 에 바로 올라간다 */
  var VTYPES = ['video/mp4', 'video/quicktime', 'video/webm'], VMAX = 500 * 1024 * 1024, PENDING = null;
  function vurl(body) {
    return sb.functions.invoke('video-url', { body: body }).then(function (r) {
      if (r.error || !r.data || !r.data.url) throw r.error || new Error('no url');
      return r.data;
    });
  }
  function fileOk(file) {
    if (VTYPES.indexOf(file.type) < 0) { toast('mp4, mov, webm 영상만 올릴 수 있습니다.'); return false; }
    if (file.size > VMAX) { toast('영상이 500MB보다 큽니다. 짧게 잘라서 올려 주십시오.'); return false; }
    return true;
  }
  function sendFile(videoId, kind, file, btn) {
    return vurl({ action: 'put', video: videoId, kind: kind, type: file.type }).then(function (d) {
      return new Promise(function (ok, no) {
        var x = new XMLHttpRequest();
        x.open('PUT', d.url); x.setRequestHeader('Content-Type', file.type);
        x.upload.onprogress = function (e) { if (btn && e.lengthComputable) btn.textContent = '올리는 중 ' + Math.round(e.loaded / e.total * 100) + '%'; };
        x.onload = function () { if (x.status >= 200 && x.status < 300) ok(d.key); else no(new Error('put ' + x.status)); };
        x.onerror = function () { no(new Error('network')); };
        x.send(file);
      });
    });
  }
  function showVideos() {
    Array.prototype.forEach.call(app.querySelectorAll('[data-video]'), function (box) {
      vurl({ action: 'get', video: box.dataset.video, kind: box.dataset.kind }).then(function (d) {
        if (!box.isConnected) return;
        box.style.padding = '0';
        box.innerHTML = '<video controls playsinline preload="metadata" style="width:100%;height:100%"></video>';
        box.firstChild.src = d.url;
      }, function () { box.textContent = '영상을 불러오지 못했습니다. 새로 고쳐 주십시오.'; });
    });
  }
  function saveLeft(id) { render(); return sb.rpc('admin_set_left', { p_id: id, p_left: stu(id).left }).then(fail('저장하지 못했습니다.')).then(null, reload); }
  /* 예시 화면 띠(보는 사람 바꾸기)는 내 컴퓨터에서만 쓴다. 실제 사이트에서는 없앤다. */
  var LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  function band(show) { var el = document.querySelector('.demo'); if (!el) return; if (LOCAL && /[?&]demo=1(&|$)/.test(location.search)) el.hidden = !show; else el.remove(); }
  /* 영상 분석 화면(../video/)이 헤드 코치인지 알아보는 표시. 자료를 지키는 잠금이 아니라 문패다(자료 잠금은 데이터베이스가 한다). */
  function coach(on) { try { localStorage.removeItem('ruppell-coach'); if (on) sessionStorage.setItem('ruppell-coach', '1'); else sessionStorage.removeItem('ruppell-coach'); } catch (e) {} }
  /* 이 브라우저 창에서 관리자 비밀번호를 맞혔는지(창을 닫으면 사라진다) */
  function pinOk(v) { try { if (v === true) sessionStorage.setItem('ruppell-pin', '1'); else if (v === false) sessionStorage.removeItem('ruppell-pin'); return sessionStorage.getItem('ruppell-pin') === '1'; } catch (e) { return false; } }
  function goLive() {
    LIVE = true; band(false);
    var first = INVITE ? sb.rpc('claim_invite', { p_code: INVITE.code }).then(function (r) {
      dropInvite(); toast(r.error ? '초대 링크가 이미 쓰였거나 맞지 않습니다. 헤드 코치에게 새 링크를 받으십시오.' : '강습생을 연결했습니다.');
    }) : Promise.resolve();
    return first.then(load).then(function () {
      go(HOME[S.role]);
      /* 따로 도는 예약 작업이 아직 없어서, 헤드 코치가 들어올 때마다 보관 기간이 지난 영상 파일을 지운다 */
      if (S.role === 'admin') sb.functions.invoke('manage', { body: { action: 'purge' } }).then(function (r) {
        if (r.data && r.data.purged) reload().then(function () { toast('보관 기간이 지난 영상 ' + r.data.purged + '개를 지웠습니다.'); });
      }, function () {});
    });
  }
  function goDemo() {
    LIVE = false; band(true); coach(false); pinOk(false);
    var d = JSON.parse(DEMO); Object.keys(d).forEach(function (k) { S[k] = d[k]; });
    S.role = 'guest';
    /* 홈페이지의 회원가입 단추로 바로 들어온 주소(#join)는 그대로 연다 */
    if (ROUTES.guest[location.hash.replace(/^#/, '').split('/')[0]]) render(); else go(HOME.guest);
    window.scrollTo(0, 0);
  }

  var app = document.getElementById('app');
  var mn = document.getElementById('mn');
  var toastEl = document.getElementById('toast');
  var toastT;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }
  function idOf(x) { return /^\d+$/.test(String(x)) ? Number(x) : (x == null ? x : String(x)); }
  function stu(id) { return S.students.filter(function (s) { return s.id === id; })[0]; }
  function vid(id) { return S.videos.filter(function (v) { return v.id === id; })[0]; }
  function isOn(s) { return s.cls === '온라인 코칭'; }
  function unit(s) { return isOn(s) ? '건' : '회'; }
  function isDaily(s) { var p = prod(s.prod); return !!(p && p.daily); }
  /* 1개월 매일 코칭: 헤드 코치가 결제를 확인하고 추가한 날(start)부터 한 달(2026-12-18 감독님 확정). 남은 날은 오늘 기준으로 센다(끝나는 날 포함) */
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function utc(x) { var a = x.split('-').map(Number); return Date.UTC(a[0], a[1] - 1, a[2]); }
  function endDate(s) { var dt = new Date(utc(s.start || today())); dt.setUTCMonth(dt.getUTCMonth() + 1); return dt.toISOString().slice(0, 10); }
  function daysLeft(s) { return Math.round((utc(endDate(s)) - utc(today())) / 864e5); }
  function periodText(s) { var n = daysLeft(s); return (n >= 0 ? n + '일 남음' : '기간 끝남') + ' · ' + endDate(s) + '까지'; }
  function clsName(s) { return s.cls + (isOn(s) && s.prod ? ' · ' + s.prod : ''); }
  function onKids() { return S.myKids.map(stu).filter(isOn); }

  var MENUS = {
    guest: [['#login', '로그인'], ['#join', '회원가입']].concat(/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? [['#invite', '초대 링크']] : []),
    member: [['#my', 'MY RUPPELL'], ['#upload', '영상 올리기'], ['#me', '내 정보']],
    admin: [['#a-list', '강습생 명단'], ['#a-att', '출석부'], ['#a-inbox', '받은 영상'], ['../video/', '영상 분석'], ['#me', '내 정보']]
  };

  /* ── 관리자 ── */
  function vAdminDoor() {
    if (S.role === 'member') return '<div class="in narrow"><div class="vh"><h1 class="h1">관리자</h1><p class="sub">헤드 코치 계정이 아닙니다. 관리자 페이지는 헤드 코치만 들어갈 수 있습니다.</p></div>' +
      '<div class="stack"><a class="btn dk full" href="#my">MY RUPPELL로 돌아가기</a></div></div>';
    return '<div class="in narrow"><div class="vh"><h1 class="h1">관리자</h1><p class="sub">헤드 코치만 들어갈 수 있습니다. 헤드 코치 계정으로 로그인한 뒤 비밀번호를 넣습니다.</p></div>' +
      '<div class="stack"><button class="btn google full" data-act="login" data-p="google">구글로 로그인</button>' +
      '<button class="btn kakao full" data-act="login" data-p="kakao">카카오로 로그인</button></div></div>';
  }
  function pinInput(name, label) {
    return '<label class="fld"><span>' + label + '</span><input type="password" name="' + name + '" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label>';
  }
  function vPin() {
    var h = '<div class="in narrow"><div class="vh"><h1 class="h1">관리자</h1>';
    if (S.pin === 'locked') return h + '<p class="sub">비밀번호를 5번 틀려서 잠겼습니다. 15분 뒤에 다시 해 주십시오.</p></div>' +
      '<div class="stack"><button class="btn dk full" data-act="logout">로그아웃</button></div></div>';
    if (S.pin === 'none') return h + '<p class="sub">관리자 비밀번호를 정합니다. 숫자 6자리입니다.</p></div>' +
      '<form id="f-pinset" class="stack">' + pinInput('pin', '새 비밀번호 (숫자 6자리)') + pinInput('pin2', '한 번 더') +
      '<button class="btn full" type="submit">비밀번호 정하기</button></form>' +
      '<div class="stack"><button class="btn dk full" data-act="logout">로그아웃</button></div></div>';
    return h + '<p class="sub">비밀번호 숫자 6자리를 넣어 주십시오.</p></div>' +
      '<form id="f-pin" class="stack">' + pinInput('pin', '관리자 비밀번호') +
      '<button class="btn full" type="submit">들어가기</button></form>' +
      '<p class="hint">5번 틀리면 15분 동안 잠깁니다.</p>' +
      '<div class="stack"><button class="btn dk full" data-act="logout">로그아웃</button></div></div>';
  }

  /* ── 로그인 전 ── */
  /* 앱으로 설치(PWA): 이미 앱으로 열었으면 안 보인다 */
  function vInstall() {
    var P = window.RUPPELL_PWA;
    if (!P || P.standalone()) return '';
    var h = '<div class="box alt"><h2 class="h2">앱으로 설치</h2>';
    if (P.prompt) h += '<p class="sub">폰 홈 화면에 RUPPELL 아이콘을 만들어 앱처럼 엽니다.</p><button class="btn dk full" data-act="install">앱으로 설치하기</button>';
    else if (P.ios) h += '<p class="sub">Safari 아래쪽 공유 버튼을 누르고 <b>홈 화면에 추가</b>를 고르면 RUPPELL 아이콘이 생깁니다.</p>';
    else h += '<p class="sub">브라우저 메뉴(⋮)에서 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 고르면 RUPPELL 아이콘이 생깁니다.</p>';
    return h + '</div>';
  }
  function vLogin() {
    return '<div class="in narrow"><div class="vh"><h1 class="h1">MY RUPPELL</h1>' +
      '<p class="sub">남은 강습 횟수와 헤드 코치의 영상 피드백을 여기서 확인합니다.</p></div>' +
      '<div class="stack"><button class="btn kakao full" data-act="login" data-p="kakao">카카오로 로그인</button>' +
      '<button class="btn google full" data-act="login" data-p="google">구글로 로그인</button>' +
      '<a class="btn dk full" href="#join">회원가입</a></div>' +
      '<p class="hint">루펠은 비밀번호를 받거나 보관하지 않습니다. 카카오·구글이 본인 확인만 해 줍니다.</p>' + vInstall() + '</div>';
  }
  function vJoin() {
    var w = S.joinWho;
    var h = '<div class="in narrow"><div class="vh"><h1 class="h1">회원가입</h1>' +
      '<p class="sub">누가 쓰는 계정인지 골라 주십시오.</p></div>' +
      '<div class="tabs col" role="tablist">' +
      '<button type="button" data-who="self" aria-selected="' + (w === 'self') + '">배우는 본인 · 만 14세 이상</button>' +
      '<button type="button" data-who="kid" aria-selected="' + (w === 'kid') + '">배우는 본인 · 만 14세 미만</button>' +
      '<button type="button" data-who="parent" aria-selected="' + (w === 'parent') + '">보호자</button></div>';
    if (w === 'kid') {
      h += '<div class="box"><h2 class="h2">보호자 계정으로 가입해 주십시오</h2>' +
        '<p class="sub">만 14세 미만은 본인 계정을 만들지 않습니다. 보호자가 카카오나 구글로 로그인하고, 헤드 코치가 보내 드린 초대 링크로 자녀를 연결합니다.</p>' +
        '<p class="hint">남은 횟수 확인과 영상 올리기는 보호자 계정에서 합니다.</p></div>';
    }
    if (w === 'parent') {
      h += '<div class="box"><h2 class="h2">자녀 연결</h2>' +
        '<p class="sub">자녀는 헤드 코치가 보내 드린 초대 링크로 연결합니다. 링크를 누르고 로그인하면 바로 연결됩니다.</p>' +
        '<p class="hint">자녀가 여러 명이면 초대 링크를 자녀마다 하나씩 받습니다.</p></div>';
    }
    if (w === 'kid') return h + '<div class="stack"><button class="btn dk full" data-who="parent">보호자로 가입하기</button></div></div>';
    h += '<div class="stack"><label class="check"><input type="checkbox" id="agree"><span>이름과 로그인 정보(이메일)를 수집·보관하는 데 동의합니다. <a href="#privacy" class="lk">개인정보 처리방침</a></span></label>' +
      '<button class="btn kakao full" data-act="login" data-p="kakao" data-need="1">카카오로 회원가입</button>' +
      '<button class="btn google full" data-act="login" data-p="google" data-need="1">구글로 회원가입</button>' +
      '<p class="hint">가입한 뒤 헤드 코치가 보낸 초대 링크를 누르면 강습생이 연결됩니다.</p></div></div>';
    return h;
  }
  function vInvite() {
    var s = INVITE ? (INVITE.who || { name: '확인하는 중', cls: '' }) : stu(4);
    if (INVITE && INVITE.bad) return '<div class="in narrow"><div class="vh"><h1 class="h1">초대 링크를 쓸 수 없습니다</h1><p class="sub">이미 쓰인 링크이거나 주소가 맞지 않습니다. 헤드 코치에게 새 링크를 받으십시오.</p></div></div>';
    return '<div class="in narrow"><div class="vh"><h1 class="h1">초대 링크로 오셨습니다</h1>' +
      '<p class="sub">아래 강습생을 내 계정에 연결합니다. 맞는지 확인해 주십시오.</p></div>' +
      '<div class="box"><div class="stu" style="padding:0;background:none"><div class="nm"><b>' + esc(s.name) + '</b><span>' + esc(s.cls) + '</span></div></div>' +
      '<p class="hint">이 링크는 한 번 연결하면 다시 쓸 수 없습니다.</p></div>' +
      '<div class="stack"><button class="btn kakao full" data-act="login" data-p="kakao">카카오로 로그인하고 연결</button>' +
      '<button class="btn google full" data-act="login" data-p="google">구글로 로그인하고 연결</button></div></div>';
  }

  /* ── 수강생·보호자 ── */
  function vMy() {
    var kids = S.myKids.map(stu);
    var k = stu(S.kid) || kids[0];
    if (!k) return '<div class="in narrow"><div class="vh"><h1 class="h1">MY RUPPELL</h1></div><div class="box"><h2 class="h2">아직 연결된 강습생이 없습니다</h2><p class="sub">헤드 코치가 보내 드린 초대 링크를 누르면 연결됩니다. 링크를 받지 못했으면 헤드 코치에게 말씀해 주십시오.</p></div></div>';
    var vs = S.videos.filter(function (v) { return v.sid === k.id; });
    var h = '<div class="in"><div class="vh"><h1 class="h1">MY RUPPELL</h1></div>';
    if (kids.length > 1) {
      h += '<div class="tabs" role="tablist">' + kids.map(function (x) {
        return '<button type="button" data-kid="' + x.id + '" aria-selected="' + (x.id === k.id) + '">' + esc(x.name) + '</button>';
      }).join('') + '</div>';
    }
    if (!isOn(k)) {
      return h + '<div class="cnt one"><div><span>남은 강습</span><p class="big">' + k.left + '<small>회</small></p><p class="hint">' + esc(k.cls) + '</p></div></div>' +
        '<p class="hint">횟수는 헤드 코치가 출석을 확인하면 바뀝니다.</p></div>';
    }
    h += '<div class="cnt"><div><span>' + (isDaily(k) ? '남은 기간' : '남은 피드백') + '</span>' + (isDaily(k) ? (daysLeft(k) >= 0 ? '<p class="big">' + daysLeft(k) + '<small>일 남음</small></p>' : '<p class="big">기간 끝남</p>') : '<p class="big">' + k.left + '<small>' + unit(k) + '</small></p>') + '<p class="hint">' + esc(clsName(k)) + (isDaily(k) ? ' · 매일 1건 · ' + endDate(k) + '까지' : '') + '</p></div>' +
      '<div><span>받은 피드백</span><p class="big">' + vs.filter(function (v) { return v.status === 'done'; }).length + '<small>건</small></p><p class="hint">영상 피드백</p></div></div>';
    h += '<div class="row"><h2 class="h2 grow">내 영상</h2><a class="btn sm" href="#upload">영상 올리기</a></div>';
    if (!vs.length) {
      h += '<div class="box"><p class="sub">아직 올린 영상이 없습니다.</p></div>';
    } else {
      h += '<div class="list">' + vs.map(function (v) {
        return v.status === 'done'
          ? '<a class="item" href="#fb/' + v.id + '"><span class="t"><b>' + esc(v.title) + '</b><span>보낸 날 ' + v.sent + '</span></span><span class="st ok">피드백 도착</span></a>'
          : '<div class="item"><span class="t"><b>' + esc(v.title) + '</b><span>보낸 날 ' + v.sent + '</span></span><span class="st">' + (LIVE && !v.hasFile ? '영상 파일이 없습니다' : '헤드 코치가 보는 중') + '</span></div>';
      }).join('') + '</div>';
    }
    return h + '</div>';
  }
  function vUpload() {
    var kids = onKids();
    if (!kids.length) return vMy();
    return '<div class="in narrow"><div class="vh"><nav class="crumb"><a href="#my">MY RUPPELL</a><i>/</i><b>영상 올리기</b></nav>' +
      '<h1 class="h1">영상 올리기</h1></div>' +
      '<form class="stack" id="f-up">' +
      (kids.length > 1 ? '<label class="fl"><span>누구의 영상입니까</span><select name="sid">' + kids.map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === S.kid ? ' selected' : '') + '>' + esc(x.name) + '</option>';
      }).join('') + '</select></label>' : '') +
      '<label class="fl"><span>연습한 기술</span><input type="text" name="title" maxlength="40" placeholder="예: 바니홉" required></label>' +
      (LIVE ? '<label class="fl"><span>영상 파일 <small>mp4·mov·webm, 500MB까지</small></span><input type="file" name="file" accept="video/mp4,video/quicktime,video/webm" required></label>' : '<label class="fl"><span>영상 파일</span><input type="file" accept="video/*"></label>') +
      '<label class="fl"><span>헤드 코치에게 할 말 <small>선택</small></span><textarea name="note" maxlength="300"></textarea></label>' +
      '<label class="check"><input type="checkbox" required><span>이 영상을 헤드 코치의 피드백을 위해 보관하는 데 동의합니다. 보관 기간이 지나면 지워집니다. <a href="#privacy" class="lk">개인정보 처리방침</a></span></label>' +
      '<button class="btn full" type="submit">보내기</button>' +
      '<p class="hint">보낸 영상은 본인과 헤드 코치만 볼 수 있습니다.</p></form></div>';
  }
  function vFb(id) {
    var v = vid(id);
    if (!v || !v.fb) return vMy();
    return '<div class="in narrow"><div class="vh"><nav class="crumb"><a href="#my">MY RUPPELL</a><i>/</i><b>피드백</b></nav>' +
      '<h1 class="h1">' + esc(v.title) + '</h1><p class="hint">' + esc(stu(v.sid).name) + ' · 피드백 받은 날 ' + v.fbDate + '</p></div>' +
      (function () {
        if (!LIVE) return '<div class="vid">헤드 코치가 고친 영상이 여기에 나옵니다</div><button class="btn full" data-act="dl">영상 내려받기</button>';
        var kind = v.hasFb ? 'fb' : v.hasFile ? 'orig' : '';
        if (!kind) return '<div class="vid">' + (v.del && v.del <= today() ? '보관 기간이 지나 영상이 지워졌습니다' : '영상 파일이 없습니다') + '</div>';
        return '<div class="vid" data-video="' + v.id + '" data-kind="' + kind + '">영상을 불러오는 중입니다</div>' +
          (kind === 'orig' ? '<p class="hint">헤드 코치가 고친 영상은 없습니다. 보내신 영상입니다.</p>' : '') +
          '<button class="btn full" data-act="dl" data-id="' + v.id + '" data-kind="' + kind + '">영상 내려받기</button>';
      })() +
      '<div class="fbk"><div><b>가장 먼저 고칠 점</b><p>' + esc(v.fb.first) + '</p></div>' +
      '<div><b>맞춤 연습 방법</b><p>' + esc(v.fb.how) + '</p></div>' +
      '<div><b>다음 연습 방향</b><p>' + esc(v.fb.next) + '</p></div></div>' +
      (LIVE && !v.hasFb && !v.hasFile ? '' : '<p class="hint">' + (v.del ? '이 영상은 ' + v.del + '에 지워집니다.' : '영상은 보관 기간이 지나면 지워집니다.') + ' 필요하면 미리 내려받아 주십시오.</p>') + '</div>';
  }
  function vMe() {
    return '<div class="in narrow"><div class="vh"><h1 class="h1">내 정보</h1></div>' + vInstall() +
      '<div class="box"><h2 class="h2">로그인</h2><p class="sub">' + (USER ? esc(provName() + ' 계정으로 로그인했습니다.') + (USER.email ? '<br>' + esc(USER.email) : '') : '로그인하지 않았습니다. 지금은 예시 화면입니다.') + '</p></div>' +
      (S.role === 'admin' ? '<div class="box"><h2 class="h2">헤드 코치 계정</h2><p class="sub">강습생 명단, 출석부, 받은 영상을 관리하는 계정입니다.</p></div><div class="stack"><button class="btn dk full" data-act="logout">로그아웃</button></div></div>' : '') +
      (S.role === 'admin' ? '<!--' : '') + '<div class="box"><h2 class="h2">연결된 강습생</h2><div class="list">' + S.myKids.map(function (id) {
        var s = stu(id);
        return '<div class="item" style="background:var(--panel)"><span class="t"><b>' + esc(s.name) + '</b><span>' + esc(clsName(s)) + '</span></span></div>';
      }).join('') + '</div><p class="hint">자녀를 더 연결하려면 헤드 코치에게 초대 링크를 받으십시오.</p></div>' +
      '<div class="stack"><button class="btn dk full" data-act="logout">로그아웃</button>' +
      '<button class="btn dk full" data-act="leave">탈퇴하고 내 정보·영상 모두 지우기</button></div></div>' + (S.role === 'admin' ? '-->' : '');
  }
  function vPrivacy() {
    return '<div class="in narrow pol"><div class="vh"><h1 class="h1">개인정보 처리방침</h1><p class="hint">2026-12-18 확정.</p></div>' +
      '<h2 class="h2">모으는 것</h2><ul class="stack"><li>이름, 카카오·구글 로그인 정보(이메일, 닉네임, 동의한 경우 프로필 사진)</li><li>이메일은 로그인 확인과 피드백 도착 알림에 씁니다.</li><li>강습생 이름, 반, 남은 강습 횟수, 출석 기록</li><li>올린 연습 영상과 헤드 코치의 피드백</li></ul>' +
      '<h2 class="h2">보관 기간</h2><ul class="stack"><li>무료 체험 영상: 1주일 뒤 삭제</li><li>1건 피드백 영상: 1개월 뒤 삭제</li><li>3건 묶음 영상: 3개월 뒤 삭제</li><li>5건 묶음 영상: 5개월 뒤 삭제</li><li>1개월 매일 코칭 영상: 1년 뒤 삭제</li><li>기간은 피드백을 받은 날부터 셉니다.</li><li>탈퇴하면 바로 삭제</li></ul>' +
      '<h2 class="h2">만 14세 미만</h2><ul class="stack"><li>만 14세 미만은 본인 계정을 만들지 않습니다. 보호자가 자기 계정으로 가입해 자녀를 연결합니다.</li></ul>' +
      '<h2 class="h2">맡기는 곳</h2><ul class="stack"><li>Supabase: 로그인, 회원 정보 보관 (서버 위치: 한국 서울)</li><li>Cloudflare R2: 영상 파일 보관 (서버 위치: 아시아 태평양)</li><li>Resend: 피드백 도착 알림 이메일 발송 (미국 회사, 발송 서버: 일본 도쿄)</li></ul>' +
      '<h2 class="h2">삭제 요청</h2><ul class="stack"><li>내 정보 화면에서 탈퇴하거나 인스타그램 DM으로 요청합니다.</li></ul></div>';
  }

  /* ── 헤드 코치 ── */
  function vAList() {
    return '<div class="in"><div class="vh"><h1 class="h1">강습생 명단</h1><p class="sub">남은 횟수는 숫자를 직접 고치거나 − ＋ 로 바꿉니다.</p></div>' +
      '<div class="tbl">' + S.students.map(function (s) {
        return '<div class="stu"><div class="nm"><b>' + esc(s.name) + '</b><span>' + esc(clsName(s)) + '</span>' +
          (LIVE ? '<button type="button" class="mini" data-act="rename" data-id="' + s.id + '">이름 고치기</button><button type="button" class="mini" data-act="del-stu" data-id="' + s.id + '">삭제</button>' : '') + '</div>' +
          (isDaily(s) ? '<div class="step"><i>' + periodText(s) + '</i></div>' : '<div class="step"><button type="button" data-step="-1" data-id="' + s.id + '" aria-label="1 줄이기">−</button>' +
          '<input type="number" inputmode="numeric" min="0" max="999" autocomplete="off" value="' + s.left + '" data-left="' + s.id + '" aria-label="' + esc(s.name) + ' 남은 횟수">' +
          '<button type="button" data-step="1" data-id="' + s.id + '" aria-label="1 늘리기">＋</button><i>남은 ' + unit(s) + '</i></div>') +
          (s.linked ? '<span class="st ok">연결됨</span>' : '<button class="btn sm dk" data-act="copy" data-id="' + s.id + '">초대 링크 복사</button>') + '</div>';
      }).join('') + '</div>' +
      '<form class="box" id="f-add"><h2 class="h2">강습생 추가</h2>' +
      '<label class="fl"><span>이름</span><input type="text" name="name" maxlength="20" required autocomplete="off"></label>' +
      '<label class="fl"><span>반</span><select name="cls">' + CLASSES.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fl" id="add-prod" hidden><span>온라인 상품 <small>영상 보관 기간이 상품마다 다릅니다</small></span><select name="prod">' + PRODUCTS.map(function (p) { return '<option value="' + esc(p.k) + '">' + esc(p.k) + ' · 영상 보관 ' + p.keep + '</option>'; }).join('') + '</select></label>' +
      '<p class="hint" id="add-start" hidden>결제를 확인한 날 추가하면 됩니다. 추가한 오늘(' + today() + ')부터 한 달(' + endDate({ start: today() }) + '까지)로 계산합니다.</p>' +
      '<label class="fl" id="add-left"><span>횟수</span><input type="number" name="left" inputmode="numeric" min="0" max="999" value="5" required></label>' +
      '<button class="btn" type="submit">추가하고 초대 링크 만들기</button></form></div>';
  }
  function vAAtt() {
    var list = S.students.filter(function (s) { return s.cls === S.attCls; });
    var used = CLASSES.filter(function (c) { return c !== '온라인 코칭' && S.students.some(function (s) { return s.cls === c; }); });
    var h = '<div class="in narrow"><div class="vh"><h1 class="h1">출석부</h1><p class="sub">출석으로 저장하면 남은 횟수가 1회 줄어듭니다. 결석은 줄지 않습니다. 같은 날을 다시 저장해도 두 번 줄지 않습니다.</p></div>' +
      '<div class="stack"><label class="fl"><span>날짜</span><input type="date" id="att-date" value="' + S.attDate + '"></label>' +
      '<label class="fl"><span>반</span><select id="att-cls">' + used.map(function (c) {
        return '<option' + (c === S.attCls ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select></label></div><div class="list">';
    list.forEach(function (s) {
      var a = attNow(s.id);
      h += '<div class="att"><span class="t"><b>' + esc(s.name) + '</b> <span class="hint">남은 ' + s.left + '회</span></span>' +
        '<div class="tabs"><button type="button" class="yes" data-att="y" data-id="' + s.id + '" aria-selected="' + (a === 'y') + '">출석</button>' +
        '<button type="button" data-att="n" data-id="' + s.id + '" aria-selected="' + (a === 'n') + '">결석</button></div></div>';
    });
    if (!list.length) h += '<div class="box"><p class="sub">이 반에 강습생이 없습니다.</p></div>';
    return h + '</div><button class="btn full" data-act="att-save">출석 저장</button></div>';
  }
  function vAInbox() {
    return '<div class="in"><div class="vh"><h1 class="h1">받은 영상</h1></div><div class="list">' + S.videos.map(function (v) {
      var s = stu(v.sid);
      return '<a class="item" href="#a-fb/' + v.id + '"><span class="t"><b>' + esc(s.name) + ' · ' + esc(v.title) + '</b><span>받은 날 ' + v.sent + '</span></span>' +
        (v.status === 'done' ? '<span class="st ok">보냄</span>' : (LIVE && !v.hasFile ? '<span class="st">영상 파일 없음</span>' : '<span class="st new">피드백 할 차례</span>')) + '</a>';
    }).join('') + '</div></div>';
  }
  function vAFb(id) {
    var v = vid(id);
    if (!v) return vAInbox();
    var s = stu(v.sid), f = v.fb || {};
    return '<div class="in narrow"><div class="vh"><nav class="crumb"><a href="#a-inbox">받은 영상</a><i>/</i><b>피드백</b></nav>' +
      '<h1 class="h1">' + esc(s.name) + ' · ' + esc(v.title) + '</h1>' +
      (v.note ? '<p class="sub">수강생 메모: ' + esc(v.note) + '</p>' : '') + '</div>' +
      (!LIVE ? '<div class="vid">수강생이 보낸 영상이 여기에 나옵니다</div><button class="btn dk full" data-act="dl">원본 영상 내려받기</button>'
        : v.hasFile ? '<div class="vid" data-video="' + v.id + '" data-kind="orig">영상을 불러오는 중입니다</div><button class="btn dk full" data-act="dl" data-id="' + v.id + '" data-kind="orig">원본 영상 내려받기</button>'
        : '<div class="vid">수강생이 영상 파일을 올리지 않았습니다</div>') +
      '<form class="stack" id="f-fb" data-id="' + v.id + '">' +
      '<label class="fl"><span>고친 영상 파일 <small>영상 분석 도구에서 저장한 파일' + (LIVE && v.hasFb ? ' · 이미 보낸 파일이 있습니다. 새로 고르면 바뀝니다' : '') + '</small></span><input type="file" name="file" accept="video/mp4,video/quicktime,video/webm"></label>' +
      '<label class="fl"><span>가장 먼저 고칠 점</span><textarea name="first" required>' + esc(f.first) + '</textarea></label>' +
      '<label class="fl"><span>맞춤 연습 방법</span><textarea name="how">' + esc(f.how) + '</textarea></label>' +
      '<label class="fl"><span>다음 연습 방향</span><textarea name="next">' + esc(f.next) + '</textarea></label>' +
      '<button class="btn full" type="submit">' + (v.status === 'done' ? '고쳐서 다시 보내기' : '수강생에게 보내기') + '</button></form></div>';
  }

  /* ── 길 찾기 ── */
  var ROUTES = {
    guest: { login: vLogin, join: vJoin, invite: vInvite, privacy: vPrivacy, admin: vAdminDoor },
    member: { admin: vAdminDoor, my: vMy, upload: vUpload, fb: vFb, me: vMe, privacy: vPrivacy },
    admin: { admin: vAList, 'a-list': vAList, 'a-att': vAAtt, 'a-inbox': vAInbox, 'a-fb': vAFb, me: vMe, privacy: vPrivacy }
  };
  var HOME = { guest: '#login', member: '#my', admin: '#a-list' };

  function render() {
    var parts = location.hash.replace(/^#/, '').split('/');
    /* 헤드 코치 계정이어도 관리자 비밀번호를 맞히기 전에는 이 화면만 보인다(자료도 서버가 내주지 않는다) */
    if (LIVE && S.role === 'admin' && S.pin !== 'ok') {
      app.innerHTML = '<main class="view">' + vPin() + '</main>'; mn.innerHTML = '';
      var pi = app.querySelector('input[name=pin]'); if (pi) pi.focus();
      return;
    }
    var fn = ROUTES[S.role][parts[0]];
    /* 로그인하고 막 돌아온 주소(#access_token=…)는 건드리지 않는다. 로그인 처리가 읽고 스스로 지운다. */
    if (!fn && /access_token=|error_description=/.test(location.hash)) fn = ROUTES[S.role][HOME[S.role].slice(1)];
    else if (!fn) { location.hash = HOME[S.role]; return; }
    app.innerHTML = '<main class="view">' + fn(idOf(parts[1])) + '</main>';
    if (LIVE) showVideos();
    mn.innerHTML = MENUS[S.role].filter(function (m) { return m[0] !== '#upload' || onKids().length; }).map(function (m) {
      return '<a href="' + m[0] + '"' + (m[0] === '#' + parts[0] ? ' aria-current="page"' : '') + '>' + m[1] + '</a>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.demo-sw button'), function (b) {
      b.setAttribute('aria-selected', String(b.dataset.role === S.role));
    });
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function setRole(r) { S.role = r; go(HOME[r]); window.scrollTo(0, 0); }

  function attKey(id) { return S.attDate + '|' + id; }
  function attNow(id) { return Object.prototype.hasOwnProperty.call(S.att, id) ? S.att[id] : S.rec[attKey(id)]; }
  function setLeft(id, n) {
    var s = stu(id);
    if (!s || isNaN(n)) return;
    s.left = Math.max(0, Math.min(999, Math.round(n)));
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-act]');
    if (!t) return;
    var d = t.dataset;
    if (d.role) return setRole(d.role);
    if (d.who) { S.joinWho = d.who; S.smsSent = false; return render(); }
    if (d.kid) { S.kid = idOf(d.kid); return render(); }
    if (d.step) { setLeft(idOf(d.id), stu(idOf(d.id)).left + Number(d.step)); if (LIVE) return saveLeft(idOf(d.id)); return render(); }
    if (d.att) { S.att[d.id] = attNow(d.id) === d.att ? null : d.att; return render(); }
    switch (d.act) {
      case 'login':
        if (d.need && !(document.getElementById('agree') || {}).checked) { toast('개인정보 수집·보관에 동의해 주십시오.'); break; }
        if (d.p) signIn(d.p); else go('#login'); break;
      case 'install':
        if (window.RUPPELL_PWA && RUPPELL_PWA.prompt) {
          RUPPELL_PWA.prompt.prompt();
          RUPPELL_PWA.prompt.userChoice.then(function () { RUPPELL_PWA.prompt = null; render(); });
        }
        return;
      case 'logout':
        if (sb && USER) { var out = function () { pinOk(false); coach(false); sb.auth.signOut(); }; if (S.role === 'admin') sb.rpc('admin_pin_lock').then(out, out); else out(); }
        else setRole('guest');
        break;
      case 'leave':
        if (!LIVE) { toast('시안입니다. 실제로는 한 번 더 묻고 지웁니다.'); break; }
        if (!window.confirm('탈퇴하면 올린 영상과 받은 피드백, 강습생 연결이 모두 지워지고 되돌릴 수 없습니다. 탈퇴하시겠습니까?')) break;
        t.disabled = true;
        sb.functions.invoke('manage', { body: { action: 'leave' } }).then(function (r) {
          if (r.error || !r.data || !r.data.ok) { t.disabled = false; toast('탈퇴하지 못했습니다. 잠시 뒤 다시 눌러 주십시오.'); return; }
          var msg = r.data.account ? '탈퇴했습니다. 올린 영상과 정보를 지웠습니다.' : '영상과 정보를 지웠습니다. 로그인 계정 삭제는 헤드 코치에게 요청해 주십시오.';
          /* 계정이 이미 지워져 서버 로그아웃은 실패할 수 있으니 이 기기의 로그인만 지운다 */
          sb.auth.signOut({ scope: 'local' }).then(function () { toast(msg); }, function () { goDemo(); toast(msg); });
        });
        break;
      case 'rename':
        (function (st) {
          var nm = window.prompt('새 이름을 적어 주십시오. (20자까지)', st.name);
          if (nm == null || !nm.trim() || nm.trim() === st.name) return;
          sb.rpc('admin_rename_student', { p_id: st.id, p_name: nm.trim() }).then(fail('이름을 고치지 못했습니다.')).then(function () {
            return reload().then(function () { toast('이름을 고쳤습니다.'); });
          }).then(null, function () {});
        })(stu(idOf(d.id)));
        break;
      case 'del-stu':
        (function (st) {
          if (!window.confirm(st.name + ' 강습생을 지웁니다. 출석 기록, 올린 영상, 피드백이 모두 지워지고 되돌릴 수 없습니다. 지우시겠습니까?')) return;
          t.disabled = true;
          sb.functions.invoke('manage', { body: { action: 'del_student', student: st.id } }).then(function (r) {
            if (r.error || !r.data || !r.data.ok) { t.disabled = false; toast('지우지 못했습니다. 잠시 뒤 다시 눌러 주십시오.'); return; }
            reload().then(function () { toast(st.name + ' 강습생을 지웠습니다.'); });
          });
        })(stu(idOf(d.id)));
        break;
      case 'dl':
        if (!LIVE) { toast('시안입니다. 실제 영상은 아직 없습니다.'); break; }
        vurl({ action: 'get', video: d.id, kind: d.kind, dl: true }).then(function (r) { location.href = r.url; }, function () { toast('영상을 내려받지 못했습니다. 잠시 뒤 다시 눌러 주십시오.'); });
        break;
      case 'copy':
        if (!LIVE) { toast(stu(idOf(d.id)).name + ' 초대 링크를 복사했습니다. (시안)'); break; }
        (function (st) {
          var link = location.origin + location.pathname + '?invite=' + st.code;
          (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () {
            toast(st.name + ' 초대 링크를 복사했습니다.');
          }, function () { window.prompt('아래 링크를 복사해 보내 주십시오.', link); });
        })(stu(idOf(d.id)));
        break;
      case 'att-save':
        if (LIVE) {
          var items = Object.keys(S.att).map(function (id) { return { id: id, status: S.att[id] || null }; });
          if (!items.length) { toast('바뀐 것이 없습니다. 출석이나 결석을 골라 주십시오.'); break; }
          sb.rpc('admin_save_attendance', { p_day: S.attDate, p_items: items }).then(fail('출석부를 저장하지 못했습니다.')).then(function (r) {
            return reload().then(function () { toast(r.data ? r.data + '명 출석부를 저장했습니다.' : '바뀐 것이 없습니다.'); });
          }).then(null, function () {});
          break;
        }
        var n = 0;
        Object.keys(S.att).forEach(function (id) {
          var s = stu(idOf(id));
          if (s && s.cls === S.attCls) {
            var was = S.rec[attKey(id)], now = S.att[id];
            /* 이미 저장된 날을 고치면 차이만 반영한다: 새로 출석이면 -1, 출석을 지우거나 결석으로 바꾸면 +1 */
            if (was !== 'y' && now === 'y') setLeft(s.id, s.left - 1);
            if (was === 'y' && now !== 'y') setLeft(s.id, s.left + 1);
            if (now) S.rec[attKey(id)] = now; else delete S.rec[attKey(id)];
            if (was !== (now || undefined)) n++;
            delete S.att[id];
          }
        });
        render();
        toast(n ? n + '명 출석부를 저장했습니다.' : '바뀐 것이 없습니다. 출석이나 결석을 골라 주십시오.');
        break;
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.left) { setLeft(idOf(t.dataset.left), Number(t.value)); if (LIVE) saveLeft(idOf(t.dataset.left)); else render(); }
    if (t.id === 'att-cls') { S.attCls = t.value; S.att = {}; render(); }
    if (t.id === 'att-date' && t.value) { S.attDate = t.value; S.att = {}; if (LIVE) loadAtt().then(render); else render(); }
    if (t.form && t.form.id === 'f-add' && (t.name === 'cls' || t.name === 'prod')) {
      var on = t.form.cls.value === '온라인 코칭', p = prod(t.form.prod.value);
      document.getElementById('add-prod').hidden = !on;
      document.getElementById('add-left').hidden = on && p.daily;
      document.getElementById('add-start').hidden = !(on && p.daily);
      if (on) t.form.left.value = p.n; else if (t.name === 'cls') t.form.left.value = 5;
    }
  });
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'f-pin' || e.target.id === 'f-pinset') {
      e.preventDefault();
      var pf = e.target, pin = pf.pin.value, pb = pf.querySelector('button[type=submit]');
      if (!/^[0-9]{6}$/.test(pin)) { toast('숫자 6자리를 넣어 주십시오.'); return; }
      if (pf.id === 'f-pinset' && pf.pin2.value !== pin) { toast('두 칸의 비밀번호가 다릅니다.'); return; }
      pb.disabled = true;
      (pf.id === 'f-pinset' ? sb.rpc('admin_pin_set', { p_pin: pin }) : sb.rpc('admin_pin_check', { p_pin: pin })).then(function (r) {
        if (r.error) {
          if (/locked/.test(r.error.message || '')) { S.pin = 'locked'; render(); return; }
          pb.disabled = false; toast('확인하지 못했습니다. 잠시 뒤 다시 해 주십시오.'); return;
        }
        if (r.data !== true) {
          return sb.rpc('admin_pin_state').then(function (s) {
            if (s.data === 'locked') { S.pin = 'locked'; render(); return; }
            pb.disabled = false; pf.pin.value = ''; pf.pin.focus(); toast('비밀번호가 맞지 않습니다.');
          });
        }
        pinOk(true);
        return load().then(function () { go(HOME.admin); render(); toast(pf.id === 'f-pinset' ? '관리자 비밀번호를 정했습니다.' : '관리자 페이지에 들어왔습니다.'); });
      });
      return;
    }
    e.preventDefault();
    var f = e.target, fd = new FormData(f);
    if (LIVE) {
      var btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
      var done = function () { if (btn) btn.disabled = false; };
      if (f.id === 'f-up') {
        var lsid = idOf(fd.get('sid')) || onKids()[0].id;
        var file = fd.get('file'), label = btn.textContent;
        if (!file || !file.size) { toast('영상 파일을 골라 주십시오.'); return done(); }
        if (!fileOk(file)) return done();
        /* 올리다 끊기면 같은 기록에 다시 올린다(기록이 두 번 생기지 않게) */
        var mk = PENDING && PENDING.sid === lsid ? Promise.resolve(PENDING.id)
          : sb.rpc('submit_video', { p_student: lsid, p_title: String(fd.get('title')), p_note: String(fd.get('note') || '') }).then(fail('보내지 못했습니다.')).then(function (r) { PENDING = { id: r.data, sid: lsid }; return r.data; });
        mk.then(function (vidId) {
          return sendFile(vidId, 'orig', file, btn).then(function (key) { return sb.rpc('set_video_file', { p_video: vidId, p_key: key }).then(fail('보내지 못했습니다.')); });
        }).then(function () {
          PENDING = null; S.kid = lsid;
          return load().then(function () { go('#my'); toast('영상을 보냈습니다.'); });
        }).then(null, function () { btn.textContent = label; done(); toast('영상을 올리지 못했습니다. 보내기를 다시 눌러 주십시오.'); });
      }
      if (f.id === 'f-add') {
        sb.rpc('admin_add_student', { p_name: String(fd.get('name')), p_cls: String(fd.get('cls')), p_prod: String(fd.get('prod')), p_left: Number(fd.get('left')) || 0 }).then(fail('추가하지 못했습니다.')).then(function () {
          return reload().then(function () { toast('추가했습니다. 초대 링크를 복사해 보내 주십시오.'); });
        }).then(null, done);
      }
      if (f.id === 'f-fb') {
        var lv = vid(idOf(f.dataset.id)), was = lv.status === 'done', lst = stu(lv.sid);
        var ff = fd.get('file'), hasF = ff && ff.size, flabel = btn.textContent;
        if (hasF && !fileOk(ff)) return done();
        (hasF ? sendFile(lv.id, 'fb', ff, btn) : Promise.resolve(null)).then(function (key) {
          return sb.rpc('admin_send_feedback', { p_video: lv.id, p_first: String(fd.get('first')), p_how: String(fd.get('how')), p_next: String(fd.get('next')), p_file_key: key }).then(fail('보내지 못했습니다.'));
        }).then(function (r) {
          var msg = !was && !isDaily(lst) ? '피드백을 보냈습니다. ' + lst.name + ' 남은 ' + r.data + '건' : '피드백을 보냈습니다.';
          /* 처음 보낼 때만 회원에게 도착 메일을 보낸다. 메일이 실패해도 피드백은 이미 저장됐다. */
          var mail = was ? Promise.resolve(null) : sb.functions.invoke('notify-feedback', { body: { video: lv.id } }).then(function (m) {
            return m.error || !m.data ? ' 알림 메일은 보내지 못했습니다.' : m.data.total && m.data.sent === m.data.total ? ' 알림 메일도 보냈습니다.' : m.data.total ? ' 알림 메일은 보내지 못했습니다.' : '';
          }, function () { return ' 알림 메일은 보내지 못했습니다.'; });
          return Promise.all([load(), mail]).then(function (x) { go('#a-inbox'); toast(msg + (x[1] || '')); });
        }).then(null, function () { btn.textContent = flabel; done(); toast('보내지 못했습니다. 다시 눌러 주십시오.'); });
      }
      return;
    }
    if (f.id === 'f-up') {
      var sid = Number(fd.get('sid')) || onKids()[0].id;
      S.videos.unshift({ id: Date.now(), sid: sid, title: String(fd.get('title')).trim(), sent: '2026-12-17', note: String(fd.get('note')).trim(), status: 'wait' });
      S.kid = sid; go('#my'); toast('영상을 보냈습니다. (시안)');
    }
    if (f.id === 'f-add') {
      var nc = String(fd.get('cls'));
      S.students.push({ id: Date.now(), name: String(fd.get('name')).trim(), cls: nc, prod: nc === '온라인 코칭' ? String(fd.get('prod')) : undefined, left: 0, start: today(), linked: false });
      setLeft(S.students[S.students.length - 1].id, Number(fd.get('left')));
      render(); toast('추가했습니다. 초대 링크를 복사해 보내 주십시오.');
    }
    if (f.id === 'f-fb') {
      var v = vid(Number(f.dataset.id));
      v.fb = { first: String(fd.get('first')).trim(), how: String(fd.get('how')).trim(), next: String(fd.get('next')).trim() };
      var st = stu(v.sid), firstSend = v.status !== 'done';
      /* 처음 보낼 때만 남은 건수를 1 줄인다. 고쳐서 다시 보내면 줄지 않는다. 매일 코칭은 건수로 세지 않는다 */
      if (firstSend && !isDaily(st)) setLeft(st.id, st.left - 1);
      v.status = 'done'; v.fbDate = '2026-12-17'; v.del = delDate(v.fbDate, stu(v.sid).prod);
      go('#a-inbox'); toast(firstSend && !isDaily(st) ? '피드백을 보냈습니다. ' + st.name + ' 남은 ' + st.left + '건 (시안)' : '피드백을 보냈습니다. (시안)');
    }
  });
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });
  render();

  addEventListener('ruppell-pwa', function () { var h = location.hash.slice(1) || ''; if (!h || h === 'login' || h === 'me') render(); });
  band(true);   /* 예시 띠: 내 컴퓨터에서 주소에 ?demo=1 을 붙였을 때만 남기고, 그 밖에는 페이지에서 지운다 */
  /* 로그인 상태가 바뀌면 화면을 맞춘다. 로그인하고 돌아왔을 때도 여기로 온다. */
  if (sb) {
    var err = /error_description=([^&]+)/.exec(location.hash + location.search);
    if (err) { toast('로그인하지 못했습니다: ' + decodeURIComponent(err[1].replace(/\+/g, ' '))); history.replaceState(null, '', location.pathname); render(); }
    if (INVITE && !INVITE.who) sb.rpc('invite_peek', { p_code: INVITE.code }).then(function (r) {
      if (r.data && r.data[0]) INVITE.who = r.data[0]; else INVITE.bad = true;
      if (!USER) render();
    });
    sb.auth.onAuthStateChange(function (ev, session) {
      var was = USER;
      USER = session ? session.user : null;
      /* 로그인 처리 안에서 바로 서버를 부르면 멈출 수 있어 한 박자 늦춘다 */
      if (USER && !was) setTimeout(function () { goLive().then(function () { toast(provName() + '로 로그인했습니다.'); }); }, 0);
      else if (!USER && was) goDemo();
    });
  }
})();
