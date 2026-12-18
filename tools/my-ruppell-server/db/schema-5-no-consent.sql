-- 2026-12-18: 만 14세 미만은 보호자 계정으로만 가입하기로 정함. 잠깐 만들었던 보호자 문자 인증을 걷어 낸다(자료 없음).
create or replace function public.claim_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'login first'; end if;
  update public.students set invite_code = null where invite_code = p_code and char_length(p_code) = 32 returning id into v_id;
  if v_id is null then raise exception 'invalid invite'; end if;
  insert into public.student_links (student_id, user_id) values (v_id, (select auth.uid())) on conflict do nothing;
  return v_id;
end $$;

create or replace function public.submit_video(p_student uuid, p_title text, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_mine(p_student) then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.students s where s.id = p_student and s.cls = '온라인 코칭') then raise exception 'not online'; end if;
  insert into public.videos (student_id, title, note, created_by)
  values (p_student, btrim(p_title), btrim(coalesce(p_note, '')), (select auth.uid())) returning id into v_id;
  return v_id;
end $$;

drop function if exists public.consent_issue(uuid, text, text);
drop function if exists public.consent_verify(text);
drop function if exists public.minor_start();
drop function if exists public.needs_consent();
drop table if exists public.guardian_consents;
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('consent_issue','consent_verify','minor_start','needs_consent')) as left_functions,
       to_regclass('public.guardian_consents') is null as table_gone;
