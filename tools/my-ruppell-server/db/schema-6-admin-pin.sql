-- 2026-12-18: 관리자 페이지 비밀번호(숫자 6자리).
-- 헤드 코치 계정으로 로그인한 뒤에도 비밀번호를 맞혀야 관리자 자료가 열린다(서버가 확인한다. 화면만 가리는 것이 아니다).
-- 비밀번호 자체는 어디에도 적지 않는다. 헤드 코치가 관리자 화면에서 직접 정하고, 여기에는 풀 수 없게 섞은 값(bcrypt)만 남는다.
-- 5번 틀리면 15분 잠긴다. 맞히면 12시간 열려 있고, 로그아웃하면 바로 잠긴다.

create table if not exists public.admin_pin (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  ok_until timestamptz
);
alter table public.admin_pin enable row level security;
revoke all on public.admin_pin from anon, authenticated;

-- 헤드 코치 계정인지(비밀번호와 상관없이). 화면이 "비밀번호를 물어볼지" 정할 때만 쓴다.
create or replace function public.am_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

-- 관리자 자료를 열어도 되는지: 헤드 코치 계정이고, 비밀번호를 맞힌 지 12시간이 안 지났을 때만.
-- 모든 관리자 함수와 잠금 규칙이 이 함수를 쓰므로, 여기 한 곳만 바꾸면 전부 같이 잠긴다.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a join public.admin_pin p on p.user_id = a.user_id
    where a.user_id = (select auth.uid()) and p.ok_until > now());
$$;

-- 지금 상태: no(헤드 코치 아님) / none(비밀번호 아직 없음) / locked(잠김) / need(입력 필요) / ok(열림)
create or replace function public.admin_pin_state() returns text
language plpgsql stable security definer set search_path = '' as $$
declare p public.admin_pin;
begin
  if not public.am_admin() then return 'no'; end if;
  select * into p from public.admin_pin where user_id = (select auth.uid());
  if not found then return 'none'; end if;
  if p.locked_until is not null and p.locked_until > now() then return 'locked'; end if;
  if p.ok_until is not null and p.ok_until > now() then return 'ok'; end if;
  return 'need';
end $$;

-- 비밀번호 정하기·바꾸기. 처음에는 그냥 정하고, 이미 있으면 지금 비밀번호를 맞혀야 바꾼다.
create or replace function public.admin_pin_set(p_pin text, p_old text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare p public.admin_pin; u uuid := (select auth.uid());
begin
  if not public.am_admin() then raise exception 'not allowed'; end if;
  if p_pin !~ '^[0-9]{6}$' then raise exception 'six digits'; end if;
  select * into p from public.admin_pin where user_id = u;
  if found then
    if p.locked_until is not null and p.locked_until > now() then raise exception 'locked'; end if;
    if p_old is null or p.hash <> extensions.crypt(p_old, p.hash) then
      update public.admin_pin set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
        locked_until = case when fails + 1 >= 5 then now() + interval '15 minutes' else locked_until end where user_id = u;
      return false;
    end if;
    update public.admin_pin set hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), fails = 0, locked_until = null,
      ok_until = now() + interval '12 hours' where user_id = u;
  else
    insert into public.admin_pin (user_id, hash, ok_until) values (u, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), now() + interval '12 hours');
  end if;
  return true;
end $$;

-- 비밀번호 확인. 맞으면 12시간 연다. 5번 틀리면 15분 잠근다.
create or replace function public.admin_pin_check(p_pin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare p public.admin_pin; u uuid := (select auth.uid());
begin
  if not public.am_admin() then raise exception 'not allowed'; end if;
  select * into p from public.admin_pin where user_id = u;
  if not found then raise exception 'no pin'; end if;
  if p.locked_until is not null and p.locked_until > now() then raise exception 'locked'; end if;
  if p_pin ~ '^[0-9]{6}$' and p.hash = extensions.crypt(p_pin, p.hash) then
    update public.admin_pin set fails = 0, locked_until = null, ok_until = now() + interval '12 hours' where user_id = u;
    return true;
  end if;
  update public.admin_pin set fails = case when fails + 1 >= 5 then 0 else fails + 1 end,
    locked_until = case when fails + 1 >= 5 then now() + interval '15 minutes' else locked_until end where user_id = u;
  return false;
end $$;

-- 잠그기(로그아웃할 때).
create or replace function public.admin_pin_lock() returns void
language sql security definer set search_path = '' as $$
  update public.admin_pin set ok_until = null where user_id = (select auth.uid());
$$;

revoke all on function public.am_admin(), public.admin_pin_state(), public.admin_pin_set(text, text), public.admin_pin_check(text), public.admin_pin_lock() from public, anon;
grant execute on function public.am_admin(), public.admin_pin_state(), public.admin_pin_set(text, text), public.admin_pin_check(text), public.admin_pin_lock() to authenticated;

-- 탈퇴는 헤드 코치 계정이면 막는다(비밀번호를 안 넣은 상태에서도). 예전에는 is_admin() 으로 봤다.
do $$
declare src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'leave_delete';
  if src is null then raise exception 'leave_delete not found'; end if;
  if position('public.is_admin()' in src) > 0 then execute replace(src, 'public.is_admin()', 'public.am_admin()'); end if;
end $$;

select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('am_admin','admin_pin_state','admin_pin_set','admin_pin_check','admin_pin_lock')) as new_functions,
       (select count(*) from public.admin_pin) as pins,
       (select position('am_admin' in pg_get_functiondef(p.oid)) > 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'leave_delete') as leave_fixed,
       exists (select 1 from pg_extension where extname = 'pgcrypto') as has_pgcrypto;
