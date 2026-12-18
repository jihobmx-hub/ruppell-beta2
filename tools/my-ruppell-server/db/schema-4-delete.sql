-- 지우기 (2026-12-18): 기간 지난 영상, 강습생 삭제·이름 고치기, 탈퇴. 파일은 서버 함수(manage)가 R2 에서 지운다.
create or replace function public.admin_purge_list()
returns table (id uuid, file_key text, fb_file_key text) language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query select v.id, v.file_key, v.fb_file_key from public.videos v
    where v.delete_on <= (now() at time zone 'Asia/Seoul')::date and (v.file_key is not null or v.fb_file_key is not null);
end $$;

create or replace function public.admin_purge_done(p_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.videos set file_key = null, fb_file_key = null
    where id = any(p_ids) and delete_on <= (now() at time zone 'Asia/Seoul')::date;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_student_files(p_id uuid)
returns table (file_key text, fb_file_key text) language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query select v.file_key, v.fb_file_key from public.videos v where v.student_id = p_id;
end $$;

create or replace function public.admin_delete_student(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.students where id = p_id;  -- 연결·출석·영상 기록도 같이 지워진다
end $$;

create or replace function public.admin_rename_student(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 20 then raise exception 'bad name'; end if;
  update public.students set name = btrim(p_name) where id = p_id;
end $$;

-- 탈퇴: 내가 올린 영상과 내 연결만 지운다. 강습생 명단(출석·횟수)은 헤드 코치 기록이라 남는다.
create or replace function public.my_files()
returns table (file_key text, fb_file_key text) language sql security definer set search_path = '' as $$
  select v.file_key, v.fb_file_key from public.videos v where v.created_by = (select auth.uid());
$$;

create or replace function public.leave_delete()
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (select auth.uid());
begin
  if u is null or public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.videos where created_by = u;
  delete from public.student_links where user_id = u;
end $$;

revoke execute on function public.admin_purge_list(), public.admin_purge_done(uuid[]), public.admin_student_files(uuid),
  public.admin_delete_student(uuid), public.admin_rename_student(uuid, text), public.my_files(), public.leave_delete() from public, anon;
grant execute on function public.admin_purge_list(), public.admin_purge_done(uuid[]), public.admin_student_files(uuid),
  public.admin_delete_student(uuid), public.admin_rename_student(uuid, text), public.my_files(), public.leave_delete() to authenticated;
select 'ok' as result;
