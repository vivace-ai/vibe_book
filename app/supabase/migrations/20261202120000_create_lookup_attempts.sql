-- 예약 번호 하나에 휴대폰 번호를 계속 바꿔 넣어 보지 못하게, 틀린 시도를 세는 표와 함수를 만든다 (F-09~F-11).
--
-- - 표 lookup_attempts: 시도 한 번이 한 줄이고, 시도 번호, 예약 번호, 시각만 저장한다.
--   휴대폰 번호, IP, 손님 정보를 저장할 칸은 만들지 않는다.
--   없는 예약 번호도 똑같이 세야 하므로 예약 표와 연결하지 않는다(외래 키 없음).
-- - 함수 start_lookup: 앱 서버가 예약을 찾기 직전에 부른다.
--   최근 15분의 시도가 5번보다 적으면 시도를 먼저 저장하고 시도 번호를, 5번이면 저장하지 않고 null을 돌려준다.
--   앱은 시도 번호를 받은 때만 예약을 찾는다.
-- - 함수 finish_lookup: 두 번호가 맞을 때만 부른다. 이번 시도만 지우고, 앞서 틀린 시도는 남긴다.
-- - 같은 예약 번호의 요청은 잠금으로 한 번에 하나씩 처리한다. 그래서 동시에 와도 5번을 넘지 않는다.
--   확인하고 있는 시도도 센다. 잠금은 트랜잭션이 끝나면 저절로 풀린다.
--   잠금을 기다린 뒤에 저장된 시도를 새로 읽어야 하므로 volatile로 두고, READ COMMITTED에서 실행한다.
-- - 15분이 지난 시도는 다음에 어떤 예약 번호든 확인할 때 지운다. 다음 확인이 없으면 남는다.
-- - 횟수(5번)와 시간(15분)은 start_lookup 함수에만 적혀 있다. 시간은 두 곳(지우기, 세기)을 함께 바꾼다.
-- - 예약 번호의 모양은 lib/bookings.ts의 NUMBER_PATTERN과 같다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
--
-- 권한
-- - RLS를 켜고 정책은 넣지 않는다. service_role은 RLS를 건너뛰지만 표 권한은 필요하다.
-- - Supabase가 새 표와 함수에 권한을 저절로 줄 수 있으므로, 모두 없앤 뒤 service_role에게 필요한 것만 준다.
--   표: 읽기(select), 넣기(insert), 지우기(delete). 바꿀 수는 없다.
--   함수: 실행(execute). 부른 사람의 권한으로 실행하므로(security invoker) 위의 표 권한이 그대로 적용된다.
-- - anon(공개 키)과 authenticated(로그인한 사장님)는 이 표와 함수를 쓸 수 없다.
--
-- 지금 있는 표와 저장된 내용은 바꾸지 않는다.
--
-- 순서: 이 파일을 먼저 실행하고 권한과 결과를 확인한 뒤, 두 함수를 쓰는 앱 코드를 쓴다.
-- 함수가 없으면 앱은 횟수를 확인할 수 없어서 내 예약을 찾지 않는다.
-- 실행할 곳: Supabase SQL 편집기. 이 파일 전체를 붙여 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

create table public.lookup_attempts (
  id             uuid        primary key default gen_random_uuid(),
  booking_number text        not null,
  started_at     timestamptz not null,
  -- 헷갈리는 글자(0, O, 1, I, L)를 뺀 앱의 예약 번호 모양. 정렬 설정의 영향을 받지 않게 글자를 모두 적는다.
  constraint lookup_attempts_number_format check (
    booking_number ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$'
  )
);

comment on table  public.lookup_attempts                is '두 번호 확인 시도: 한 번이 한 줄. 휴대폰 번호와 IP는 저장하지 않는다 (F-09~F-11)';
comment on column public.lookup_attempts.id             is '시도 번호 (무작위). 두 번호가 맞으면 이 시도만 지운다';
comment on column public.lookup_attempts.booking_number is '손님이 넣은 예약 번호. 예약 표에 없는 번호도 있다';
comment on column public.lookup_attempts.started_at     is '시도를 저장한 시각';

-- 같은 예약 번호의 최근 시도를 셀 때와 오래된 시도를 지울 때 쓴다.
create index lookup_attempts_number_time on public.lookup_attempts (booking_number, started_at);
create index lookup_attempts_time        on public.lookup_attempts (started_at);

alter table public.lookup_attempts enable row level security;

revoke all on table public.lookup_attempts
  from public, anon, authenticated, service_role;

grant select, insert, delete on table public.lookup_attempts to service_role;

create function public.start_lookup(p_booking_number text)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
set lock_timeout = '2s'
as $$
declare
  checked_at timestamptz;
  attempt_id uuid;
begin
  -- null이면 잠금이 걸리지 않으므로 먼저 거절한다.
  if p_booking_number is null then
    raise exception using errcode = '22004', message = '예약 번호가 필요합니다.';
  end if;

  -- 같은 예약 번호의 앞선 요청이 끝날 때까지 기다린다. 오래 기다리면 오류가 나고, 앱은 예약을 찾지 않는다.
  perform pg_advisory_xact_lock(hashtextextended('lookup_attempts:' || p_booking_number, 0));

  -- 잠금을 기다린 뒤의 시각을 쓴다. now()는 기다리기 전, 트랜잭션을 시작한 시각이다.
  checked_at := clock_timestamp();

  -- 15분이 지난 시도는 한 번에 한 요청만 지운다. 다른 요청이 지우고 있으면 기다리지 않고 넘어간다.
  -- 숫자 두 개로 만든 이 잠금은 위의 잠금(숫자 하나)과 겹치지 않는다.
  if pg_try_advisory_xact_lock(14, 1) then
    delete from public.lookup_attempts
    where started_at <= checked_at - interval '15 minutes';
  end if;

  if (
    select count(*)
    from public.lookup_attempts
    where booking_number = p_booking_number
      and started_at > checked_at - interval '15 minutes'
  ) >= 5 then
    return null;
  end if;

  -- 저장할 때의 시각을 다시 읽는다. 세는 사이 다른 요청이 15분 지난 줄을 지워도
  -- 이 시도는 그보다 늦은 시각으로 저장되어, 15분 안의 시도가 5번을 넘지 않는다.
  insert into public.lookup_attempts (booking_number, started_at)
  values (p_booking_number, clock_timestamp())
  returning id into attempt_id;

  return attempt_id;
end
$$;

comment on function public.start_lookup(text) is
  '두 번호를 확인하기 전에 시도를 저장하고 시도 번호를, 15분에 5번을 다 썼으면 null을 돌려준다. 앱 서버만 부른다 (F-09~F-11)';

create function public.finish_lookup(p_id uuid)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  delete from public.lookup_attempts where id = p_id;
  -- 지웠으면 true, 이미 없으면 false
  return found;
end
$$;

comment on function public.finish_lookup(uuid) is
  '두 번호가 맞을 때 이번 시도만 지운다. 지웠으면 true, 이미 없으면 false. 앱 서버만 부른다 (F-09~F-11)';

revoke all on function public.start_lookup(text)
  from public, anon, authenticated, service_role;
revoke all on function public.finish_lookup(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.start_lookup(text)  to service_role;
grant execute on function public.finish_lookup(uuid) to service_role;

commit;
