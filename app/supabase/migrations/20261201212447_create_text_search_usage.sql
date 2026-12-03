-- 말로 예약 찾기(F-15)를 하루 50번까지만 쓰도록, 하루에 쓴 횟수를 저장하는 표와 함수를 만든다.
--
-- - 표 text_search_usage: 하루가 한 줄이고, 날짜(한국 시간)와 그날 쓴 횟수만 저장한다.
--   손님이 쓴 문장, 가게, 손님 정보를 저장할 칸은 만들지 않는다.
-- - 함수 use_text_search: 앱 서버가 Claude API에 요청을 보내기 직전에 한 번 부른다.
--   오늘 쓴 횟수가 50번보다 적으면 한 번 더하고 true를, 50번을 다 썼으면 더하지 않고 false를 돌려준다.
--   앱은 true를 받은 때만 Claude에 보낸다. 보낸 뒤 실패해도 횟수를 돌려주지 않는다.
-- - 확인과 더하기를 한 문장으로 하므로, 여러 명이 동시에 써도 50번을 넘지 않는다.
-- - 날짜는 저장소가 한국 시간으로 정한다. 0시가 지나면 새 줄에 1부터 센다.
-- - 하루 50번은 이 함수와 표의 값 검사에 함께 적혀 있다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
--
-- 권한
-- - RLS를 켜고 정책은 넣지 않는다. service_role은 RLS를 건너뛰지만 표 권한은 필요하다.
-- - Supabase가 새 표와 함수에 권한을 저절로 줄 수 있으므로, 모두 없앤 뒤 service_role에게 필요한 것만 준다.
--   표: 읽기(select), 넣기(insert), 횟수 칸만 바꾸기(update). 날짜를 바꾸거나 줄을 지울 수는 없다.
--   함수: 실행(execute). 부른 사람의 권한으로 실행하므로(security invoker) 위의 표 권한이 그대로 적용된다.
-- - anon(공개 키)과 authenticated(로그인한 사장님)는 이 표와 함수를 쓸 수 없다.
--
-- 지금 있는 표와 저장된 내용은 바꾸지 않는다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

create table public.text_search_usage (
  used_on    date    primary key,
  used_count integer not null,
  constraint text_search_usage_count_range check (used_count between 1 and 50)
);

comment on table  public.text_search_usage            is '말로 찾기 횟수: 하루가 한 줄. 문장, 가게, 손님 정보는 저장하지 않는다 (F-15)';
comment on column public.text_search_usage.used_on    is '날짜 (한국 시간)';
comment on column public.text_search_usage.used_count is '그날 쓴 횟수 (1~50). Claude API에 요청을 보내기 직전에 더하고, 실패해도 돌려주지 않는다';

alter table public.text_search_usage enable row level security;

revoke all on table public.text_search_usage
  from public, anon, authenticated, service_role;

grant select, insert      on table public.text_search_usage to service_role;
grant update (used_count) on table public.text_search_usage to service_role;

create function public.use_text_search()
returns boolean
language sql
volatile
security invoker
set search_path = ''
as $$
  -- 오늘 줄이 없으면 1로 넣고, 있으면 50보다 작을 때만 1을 더한다.
  -- 50이면 바뀌는 줄이 없어서 false가 된다.
  with added as (
    insert into public.text_search_usage as u (used_on, used_count)
    values ((now() at time zone 'Asia/Seoul')::date, 1)
    on conflict (used_on) do update
      set used_count = u.used_count + 1
      where u.used_count < 50
    returning u.used_on
  )
  select exists (select 1 from added);
$$;

comment on function public.use_text_search() is
  '말로 찾기 횟수를 한 번 더한다. 더했으면 true, 오늘 50번을 다 썼으면 false. 앱 서버만 부른다 (F-15)';

revoke all on function public.use_text_search()
  from public, anon, authenticated, service_role;
grant execute on function public.use_text_search() to service_role;

commit;
