-- 영상 파일 위치 기록 (2026-12-18). 파일 이름은 서버가 정한 꼴(강습생/영상/orig.확장자)만 받는다.
create or replace function public.set_video_file(p_video uuid, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.videos;
begin
  select * into v from public.videos where id = p_video for update;
  if not found or not public.is_mine(v.student_id) then raise exception 'not allowed'; end if;
  if v.file_key is not null then raise exception 'already set'; end if;
  if p_key !~ ('^' || v.student_id::text || '/' || v.id::text || '/orig\.(mp4|mov|webm)$') then raise exception 'bad key'; end if;
  update public.videos set file_key = p_key where id = p_video;
end $$;

create or replace function public.admin_send_feedback(p_video uuid, p_first text, p_how text, p_next text, p_file_key text)
returns int language plpgsql security definer set search_path = '' as $$
declare v public.videos; s public.students; d date := (now() at time zone 'Asia/Seoul')::date; del date;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into v from public.videos where id = p_video for update;
  if not found then raise exception 'no video'; end if;
  if p_file_key is not null and p_file_key !~ ('^' || v.student_id::text || '/' || v.id::text || '/fb\.(mp4|mov|webm)$') then raise exception 'bad key'; end if;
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

revoke execute on function public.set_video_file(uuid, text) from public, anon;
grant execute on function public.set_video_file(uuid, text) to authenticated;
select 'ok' as result;
