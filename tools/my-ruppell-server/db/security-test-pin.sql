-- 관리자 비밀번호 잠금 검사. 끝에서 전부 되돌린다(rollback). 실제 자료와 실제 비밀번호는 건드리지 않는다.
-- 돌리는 법: Supabase SQL 편집기에 붙여 넣고 실행. 결과가 '모두 통과' 여야 한다.
begin;
create temp table _r (v text) on commit drop;
do $$
declare adm uuid := (select user_id from public.admins limit 1); other uuid := gen_random_uuid(); r text := ''; ok boolean; i int;
begin
  delete from public.admin_pin where user_id = adm;
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  if public.admin_pin_state() <> 'no' then r := r || '1 남이 헤드 코치로 보임 | '; end if;
  begin perform public.admin_pin_set('111111'); r := r || '2 남이 비밀번호를 정함 | '; exception when others then null; end;
  begin perform public.admin_pin_check('111111'); r := r || '3 남이 확인을 부름 | '; exception when others then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  if public.admin_pin_state() <> 'none' then r := r || '4 처음 상태가 none 이 아님 | '; end if;
  if public.is_admin() then r := r || '5 비밀번호 없이 관리자 열림 | '; end if;
  begin perform public.admin_students(); r := r || '6 비밀번호 없이 명단이 나옴 | '; exception when others then null; end;
  begin perform public.admin_pin_set('12345'); r := r || '7 5자리가 통과 | '; exception when others then null; end;
  begin perform public.admin_pin_set('abcdef'); r := r || '8 글자가 통과 | '; exception when others then null; end;
  if not public.admin_pin_set('246810') then r := r || '9 정하기 실패 | '; end if;
  if (select hash from public.admin_pin where user_id = adm) like '%246810%' then r := r || '10 비밀번호가 그대로 저장됨 | '; end if;
  if not public.is_admin() or public.admin_pin_state() <> 'ok' then r := r || '11 맞힌 뒤에도 안 열림 | '; end if;
  perform public.admin_students();
  perform public.admin_pin_lock();
  if public.is_admin() or public.admin_pin_state() <> 'need' then r := r || '12 잠근 뒤에도 열려 있음 | '; end if;
  if public.admin_pin_set('999999') then r := r || '13 옛 비밀번호 없이 바뀜 | '; end if;
  if public.admin_pin_set('999999', '000000') then r := r || '14 틀린 옛 비밀번호로 바뀜 | '; end if;
  if public.admin_pin_check('000000') then r := r || '15 틀린 번호가 통과 | '; end if;
  if public.is_admin() then r := r || '16 틀렸는데 열림 | '; end if;
  if public.admin_pin_check('000001') then r := r || '17 | '; end if;
  if public.admin_pin_check('000002') then r := r || '18 | '; end if;   -- 여기까지 5번 틀림(13·14 포함)
  if public.admin_pin_state() <> 'locked' then r := r || '19 5번 틀려도 안 잠김 | '; end if;
  begin ok := public.admin_pin_check('246810'); r := r || '20 잠긴 동안 맞는 번호가 통함 | '; exception when others then null; end;
  if public.is_admin() then r := r || '21 잠긴 동안 열림 | '; end if;
  update public.admin_pin set locked_until = now() - interval '1 second' where user_id = adm;
  -- 확인(바꾸는 함수)과 조회(is_admin)는 한 문장에 같이 쓰지 않는다: 같은 문장 안에서는 조회가 방금 바뀐 값을 보지 못한다.
  ok := public.admin_pin_check('246810');
  if not ok then r := r || '22a 잠금이 풀린 뒤 맞는 번호가 안 통함 | '; end if;
  if not public.is_admin() then r := r || '22b 맞혔는데 안 열림 | '; end if;
  update public.admin_pin set ok_until = now() - interval '1 second' where user_id = adm;
  if public.is_admin() then r := r || '23 12시간이 지나도 열려 있음 | '; end if;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  if public.admin_pin_state() <> 'no' then r := r || '24 비로그인이 헤드 코치로 보임 | '; end if;
  insert into _r values (case when r = '' then '모두 통과 (25개)' else '실패: ' || r end);
end $$;
select v as result, has_table_privilege('authenticated', 'public.admin_pin', 'select') as table_readable,
       has_function_privilege('anon', 'public.admin_pin_check(text)', 'execute') as anon_can_check from _r;
rollback;
