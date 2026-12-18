-- 피드백 도착 알림을 받을 주소 (2026-12-18). 헤드 코치만, 피드백을 보낸 영상만.
create or replace function public.admin_video_notify(p_video uuid)
returns table (email text, student text, title text) language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query
    select distinct u.email::text, s.name, v.title
    from public.videos v
    join public.students s on s.id = v.student_id
    join public.student_links l on l.student_id = s.id
    join auth.users u on u.id = l.user_id
    where v.id = p_video and v.status = 'done' and u.email is not null;
end $$;
revoke execute on function public.admin_video_notify(uuid) from public, anon;
grant execute on function public.admin_video_notify(uuid) to authenticated;
select 'ok' as result;
