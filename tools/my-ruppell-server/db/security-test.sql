-- 잠금 규칙 시험. 마지막에 일부러 오류를 내서 시험 중 만든 자료를 모두 되돌린다(남는 것 없음).
do $$
declare
  adm text := '00000000-0000-0000-0000-000000000000';  -- 돌릴 때 public.admins 의 실제 값으로 바꾼다  -- 헤드 코치(구글)
  mem text := '6052826b-80f0-4179-ba6d-1a70e0a7552b';  -- 일반 회원(카카오)
  r text := ''; a uuid; b uuid; code text; v uuid; n int; x text;
begin
  -- 헤드 코치로
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  a := public.admin_add_student('시험A', '프리스타일 입문·초급반', null, 5);
  b := public.admin_add_student('시험B', '온라인 코칭', '3건 묶음', 3);
  select count(*) into n from public.admin_students() where name like '시험%'; r := r || '1 코치 명단 ' || n || '명(기대 2) | ';
  select invite_code into code from public.admin_students() where id = b;

  -- 일반 회원으로
  perform set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  select count(*) into n from public.students; r := r || '2 회원이 보는 강습생 ' || n || '명(기대 0) | ';
  begin perform public.admin_students(); r := r || '3 회원이 코치 명단 열림!!! | '; exception when others then r := r || '3 코치 명단 막힘 | '; end;
  begin perform public.admin_set_left(a, 99); r := r || '4 회원이 횟수 바꿈!!! | '; exception when others then r := r || '4 횟수 바꾸기 막힘 | '; end;
  begin update public.students set left_count = 99; r := r || '5 직접 수정됨!!! | '; exception when others then r := r || '5 직접 수정 막힘 | '; end;
  begin execute 'select invite_code from public.students limit 1' into x; r := r || '6 초대 코드 읽힘!!! | '; exception when others then r := r || '6 초대 코드 읽기 막힘 | '; end;
  begin insert into public.admins values (mem::uuid); r := r || '7 스스로 코치 등록됨!!! | '; exception when others then r := r || '7 스스로 코치 등록 막힘 | '; end;
  begin perform public.submit_video(b, '남의 영상', ''); r := r || '8 연결 전 영상 보내짐!!! | '; exception when others then r := r || '8 연결 전 영상 막힘 | '; end;
  perform public.claim_invite(code);
  select count(*) into n from public.students; r := r || '9 초대 뒤 보이는 강습생 ' || n || '명(기대 1) | ';
  begin perform public.claim_invite(code); r := r || '10 초대 코드 두 번 써짐!!! | '; exception when others then r := r || '10 초대 코드 재사용 막힘 | '; end;
  v := public.submit_video(b, '바니홉', '시험');
  begin perform public.submit_video(a, 'x', ''); r := r || '11 남의 강습생 영상 보내짐!!! | '; exception when others then r := r || '11 남의 강습생 영상 막힘 | '; end;
  begin perform public.admin_send_feedback(v, 'a', 'b', 'c', null); r := r || '12 회원이 피드백 보냄!!! | '; exception when others then r := r || '12 회원 피드백 막힘 | '; end;

  -- 다시 헤드 코치로: 자동 차감
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform public.admin_save_attendance('2026-12-18', jsonb_build_array(jsonb_build_object('id', a, 'status', 'y')));
  perform public.admin_save_attendance('2026-12-18', jsonb_build_array(jsonb_build_object('id', a, 'status', 'y')));
  select left_count into n from public.students where id = a; r := r || '13 출석 두 번 저장 뒤 ' || n || '(기대 4) | ';
  perform public.admin_save_attendance('2026-12-18', jsonb_build_array(jsonb_build_object('id', a, 'status', 'n')));
  select left_count into n from public.students where id = a; r := r || '14 결석으로 바꾼 뒤 ' || n || '(기대 5) | ';
  perform public.admin_send_feedback(v, 'a', 'b', 'c', null);
  perform public.admin_send_feedback(v, 'a2', 'b', 'c', null);
  select left_count into n from public.students where id = b; r := r || '15 피드백 두 번 보낸 뒤 ' || n || '(기대 2) | ';
  select delete_on::text into x from public.videos where id = v; r := r || '16 지워지는 날 ' || x || '(기대 2027-03-18) | ';

  -- 로그인 안 한 사람으로
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin select count(*) into n from public.students; r := r || '17 비로그인이 강습생 읽음!!! | '; exception when others then r := r || '17 비로그인 읽기 막힘 | '; end;
  begin perform public.is_admin(); r := r || '18 비로그인 함수 실행됨!!! | '; exception when others then r := r || '18 비로그인 함수 막힘 | '; end;
  select count(*) into n from public.invite_peek('00000000000000000000000000000000'); r := r || '19 틀린 초대 코드 ' || n || '건(기대 0)';

  raise exception 'RESULT: %', r;
end $$;
