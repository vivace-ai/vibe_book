-- 영업시간과 쉬는 요일 정하기(F-03, F-04)를 위해, 로그인한 사장님이 자기 가게의 영업시간을 바꾸게 한다.
--
-- - 바꾸기(update): 쉬는 날인지, 여는 시각, 닫는 시각, 다음 날에 닫는지만 바꿀 수 있다.
--   가게 번호와 요일은 바꿀 수 없다. 줄을 넣거나 지울 권한도 주지 않는다.
-- - 읽기(select): 가게 번호와 요일만 준다. 바꿀 줄을 찾는 데 쓴다.
-- - 정책 2개: 자기 가게의 영업시간만 보이고, 자기 가게의 영업시간만 바꿀 수 있다.
-- - 값 검사: 하루의 시간은 서버 코드(lib/shop-rules.ts)와 같은 규칙을 저장소에도 둔다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
--   쉬는 날에는 시각을 비운다. 여는 날은 30분 단위로 30분~24시간 열 수 있다.
--   다음 날에 닫으면 닫는 시각은 여는 시각과 같거나 앞이어야 한다(24시간까지).
--   지금 저장된 값이 규칙에 맞지 않으면 오류가 나고 아무것도 바뀌지 않는다. 실행하기 전에 먼저 확인한다.
-- - 요일끼리 겹치는지, 하루 이상 여는지, 이미 받은 예약과 맞는지는 앱 서버(lib/owner-settings.ts)가 확인한다.
-- - 함수 save_business_hours: 일곱 요일을 한꺼번에 바꾼다. 한 줄이라도 틀리면 모두 바뀌지 않는다.
--   부른 사람의 권한으로 실행하므로(security invoker) 위의 권한과 정책이 그대로 적용된다.
--   Supabase는 새 함수를 실행할 권한을 anon 등에도 저절로 줄 수 있으므로, 모두 없앤 뒤 authenticated에게만 준다.
-- - 손님 화면은 service_role로 읽으므로 이 권한과 정책의 영향을 받지 않는다.
--
-- 정책은 owners 표에서 로그인한 사장님의 가게를 찾는다. 앞서 20261130105056_link_owner_login.sql을 실행해야 한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

alter table business_hours
  add constraint business_hours_valid_day check (
    case
      when is_closed then
        opens_at is null and closes_at is null and not closes_next_day
      else
        opens_at is not null
        and closes_at is not null
        and opens_at < time '24:00'
        and closes_at < time '24:00'
        and extract(minute from opens_at) in (0, 30)
        and extract(second from opens_at) = 0
        and extract(minute from closes_at) in (0, 30)
        and extract(second from closes_at) = 0
        and case
          when closes_next_day then closes_at <= opens_at
          else closes_at > opens_at
        end
    end
  );

grant select (shop_id, weekday) on business_hours to authenticated;
grant update (is_closed, opens_at, closes_at, closes_next_day) on business_hours to authenticated;

create policy business_hours_select_own_shop on business_hours
  for select
  to authenticated
  using (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create policy business_hours_update_own_shop on business_hours
  for update
  to authenticated
  using (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  )
  with check (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create function public.save_business_hours(p_shop_id bigint, p_days jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  changed integer;
begin
  -- 0(일요일)부터 6(토요일)까지 한 번씩, 모두 일곱 줄이어야 한다.
  if jsonb_typeof(p_days) is distinct from 'array' then
    raise exception using errcode = '22023', message = '일곱 요일의 영업시간이 필요합니다.';
  end if;
  if jsonb_array_length(p_days) <> 7
    or (
      select count(distinct d.weekday)
      from jsonb_to_recordset(p_days) as d (weekday smallint)
      where d.weekday between 0 and 6
    ) <> 7
  then
    raise exception using errcode = '22023', message = '일곱 요일의 영업시간이 필요합니다.';
  end if;

  update public.business_hours as h
  set is_closed       = d.is_closed,
      opens_at        = d.opens_at,
      closes_at       = d.closes_at,
      closes_next_day = d.closes_next_day
  from jsonb_to_recordset(p_days) as d (
    weekday         smallint,
    is_closed       boolean,
    opens_at        time,
    closes_at       time,
    closes_next_day boolean
  )
  where h.shop_id = p_shop_id
    and h.weekday = d.weekday;

  -- 다른 가게면 정책이 막아 0줄이 바뀐다. 일곱 줄이 아니면 오류를 내서 모두 되돌린다.
  get diagnostics changed = row_count;
  if changed <> 7 then
    raise exception using errcode = 'P0002', message = '바꿀 영업시간을 찾지 못했습니다.';
  end if;
end
$$;

comment on function public.save_business_hours(bigint, jsonb) is
  '가게의 일곱 요일 영업시간을 한꺼번에 바꾼다. 부른 사람의 권한으로 실행한다 (F-03, F-04)';

revoke all on function public.save_business_hours(bigint, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_business_hours(bigint, jsonb) to authenticated;

commit;
