-- 마이 루펠 저장 칸과 잠금 규칙 (2026-12-18)
-- 원칙: 화면(브라우저)은 "읽기"만 직접 한다. 바꾸는 일은 전부 아래 함수로만 하고, 함수가 권한을 확인한다.

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 20),
  cls text not null check (cls in ('프리스타일 입문·초급반','프리스타일 중급반','프리스타일 엘리트반','레이싱 입문·초급반','레이싱 중급반','레이싱 엘리트반','루펠 원','밸런스 바이크','온라인 코칭')),
  prod text check (prod is null or prod in ('무료 체험','1건 피드백','3건 묶음','5건 묶음','1개월 매일 코칭')),
  left_count int not null default 0 check (left_count between 0 and 999),
  start_date date not null default ((now() at time zone 'Asia/Seoul')::date),
  invite_code text unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  check ((cls = '온라인 코칭') = (prod is not null))
);

create table public.student_links (
  student_id uuid not null references public.students(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (student_id, user_id)
);
create index student_links_user on public.student_links(user_id);

create table public.attendance (
  student_id uuid not null references public.students(id) on delete cascade,
  day date not null,
  status text not null check (status in ('y','n')),
  primary key (student_id, day)
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 40),
  note text not null default '' check (char_length(note) <= 300),
  sent_on date not null default ((now() at time zone 'Asia/Seoul')::date),
  status text not null default 'wait' check (status in ('wait','done')),
  file_key text,
  fb_first text, fb_how text, fb_next text,
  fb_on date, fb_file_key text, delete_on date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index videos_student on public.videos(student_id);

alter table public.admins enable row level security;
alter table public.students enable row level security;
alter table public.student_links enable row level security;
alter table public.attendance enable row level security;
alter table public.videos enable row level security;

-- 헤드 코치인지 확인
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;
-- 내 계정에 연결된 강습생인지 확인
create or replace function public.is_mine(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.student_links l where l.student_id = sid and l.user_id = (select auth.uid()));
$$;

-- 읽기 규칙: 헤드 코치는 전부, 회원은 자기와 연결된 것만. admins 표는 규칙이 없으므로 아무도 직접 읽지 못한다.
create policy students_read on public.students for select to authenticated
  using ((select public.is_admin()) or public.is_mine(id));
create policy links_read on public.student_links for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy attendance_read on public.attendance for select to authenticated
  using ((select public.is_admin()) or public.is_mine(student_id));
create policy videos_read on public.videos for select to authenticated
  using ((select public.is_admin()) or public.is_mine(student_id));

-- 권한: 로그인한 사람은 읽기만. 초대 코드 칸은 읽기 권한에서 뺀다. 로그인 안 한 사람(anon)은 아무것도 못 한다.
revoke all on public.admins, public.students, public.student_links, public.attendance, public.videos from anon, authenticated;
grant usage on schema public to authenticated;
grant select (id, name, cls, prod, left_count, start_date, created_at) on public.students to authenticated;
grant select on public.student_links, public.attendance, public.videos to authenticated;

-- ── 헤드 코치만 쓰는 함수 ──
create or replace function public.admin_students()
returns table (id uuid, name text, cls text, prod text, left_count int, start_date date, invite_code text, linked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query select s.id, s.name, s.cls, s.prod, s.left_count, s.start_date, s.invite_code,
    exists (select 1 from public.student_links l where l.student_id = s.id)
    from public.students s order by s.created_at;
end $$;

create or replace function public.admin_add_student(p_name text, p_cls text, p_prod text, p_left int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  insert into public.students (name, cls, prod, left_count)
  values (btrim(p_name), p_cls, case when p_cls = '온라인 코칭' then p_prod end,
          case when p_cls = '온라인 코칭' and p_prod = '1개월 매일 코칭' then 0 else greatest(0, least(999, coalesce(p_left, 0))) end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_set_left(p_id uuid, p_left int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.students set left_count = greatest(0, least(999, p_left)) where id = p_id;
end $$;

-- 초대 링크를 새로 만든다(이전 링크는 못 쓰게 된다)
create or replace function public.admin_new_invite(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.students set invite_code = v where id = p_id;
  if not found then raise exception 'no student'; end if;
  return v;
end $$;

-- 출석 저장. p_items = [{"id":"…","status":"y"|"n"|null}, …]
-- 새로 출석이면 -1, 출석을 지우거나 결석으로 바꾸면 +1. 같은 날을 다시 저장해도 두 번 줄지 않는다.
create or replace function public.admin_save_attendance(p_day date, p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare it jsonb; v_id uuid; v_now text; v_was text; n int := 0;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_id := (it->>'id')::uuid; v_now := it->>'status';
    if v_now is not null and v_now not in ('y','n') then raise exception 'bad status'; end if;
    select a.status into v_was from public.attendance a where a.student_id = v_id and a.day = p_day for update;
    if v_was is distinct from v_now then
      n := n + 1;
      if v_was is distinct from 'y' and v_now = 'y' then
        update public.students set left_count = greatest(0, left_count - 1) where id = v_id;
      elsif v_was = 'y' and v_now is distinct from 'y' then
        update public.students set left_count = least(999, left_count + 1) where id = v_id;
      end if;
      if v_now is null then delete from public.attendance where student_id = v_id and day = p_day;
      else insert into public.attendance (student_id, day, status) values (v_id, p_day, v_now)
           on conflict (student_id, day) do update set status = excluded.status;
      end if;
    end if;
  end loop;
  return n;
end $$;

-- 피드백 보내기. 처음 보낼 때만 남은 건수를 1 줄인다(매일 코칭은 줄지 않는다). 지워지는 날은 상품별 보관 기간으로 정한다.
create or replace function public.admin_send_feedback(p_video uuid, p_first text, p_how text, p_next text, p_file_key text)
returns int language plpgsql security definer set search_path = '' as $$
declare v public.videos; s public.students; d date := (now() at time zone 'Asia/Seoul')::date; del date;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into v from public.videos where id = p_video for update;
  if not found then raise exception 'no video'; end if;
  select * into s from public.students where id = v.student_id for update;
  if v.status <> 'done' then
    if s.prod is distinct from '1개월 매일 코칭' then
      update public.students set left_count = greatest(0, left_count - 1) where id = s.id returning * into s;
    end if;
    del := case s.prod when '무료 체험' then d + 7 when '1건 피드백' then (d + interval '1 month')::date
      when '3건 묶음' then (d + interval '3 months')::date when '5건 묶음' then (d + interval '5 months')::date
      when '1개월 매일 코칭' then (d + interval '12 months')::date end;
    update public.videos set status = 'done', fb_on = d, delete_on = del where id = p_video;
  end if;
  update public.videos set fb_first = btrim(coalesce(p_first, '')), fb_how = btrim(coalesce(p_how, '')), fb_next = btrim(coalesce(p_next, '')),
    fb_file_key = coalesce(p_file_key, fb_file_key) where id = p_video;
  return s.left_count;
end $$;

-- ── 회원이 쓰는 함수 ──
-- 초대 링크로 강습생을 내 계정에 연결한다. 한 번 쓰면 링크는 사라진다.
create or replace function public.invite_peek(p_code text)
returns table (name text, cls text) language sql stable security definer set search_path = '' as $$
  select s.name, s.cls from public.students s where s.invite_code = p_code and char_length(p_code) = 32;
$$;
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

-- 영상 보내기(기록만. 파일 저장은 R2 연결 뒤에 붙인다). 온라인 코칭이고 내 강습생일 때만.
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

-- 함수 실행 권한: 로그인한 사람만. (함수 안에서 헤드 코치인지 다시 확인한다.)
revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_admin(), public.is_mine(uuid), public.admin_students(), public.admin_add_student(text,text,text,int),
  public.admin_set_left(uuid,int), public.admin_new_invite(uuid), public.admin_save_attendance(date,jsonb),
  public.admin_send_feedback(uuid,text,text,text,text), public.claim_invite(text), public.submit_video(uuid,text,text) to authenticated;
-- 초대 링크 확인은 로그인 전에도 이름과 반을 보여 줘야 하므로 anon 에게도 연다(32자 코드를 알아야만 나온다).
grant execute on function public.invite_peek(text) to anon, authenticated;
