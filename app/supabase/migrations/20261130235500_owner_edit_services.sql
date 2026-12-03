-- 서비스 정하기(F-02)를 위해, 로그인한 사장님이 자기 가게의 서비스를 더하고 고치고 숨기게 한다.
--
-- - 새 칸 is_active: 새 예약을 받는지. 지금 있는 서비스와 새로 더하는 서비스는 모두 true(예약 받는 중)로 시작한다.
--   서비스는 지우지 않고 false로 바꿔 숨긴다. 지우면 그 서비스로 받은 예약의 내용을 알 수 없기 때문이다.
-- - 넣기(insert): 가게 번호, 이름, 걸리는 시간만 넣을 수 있다.
-- - 바꾸기(update): 이름, 걸리는 시간, 새 예약을 받는지만 바꿀 수 있다. 서비스를 다른 가게로 옮길 수 없다.
-- - 읽기(select): 서비스 번호와 가게 번호만 준다. 바꿀 서비스를 찾고, 실제로 바뀌었는지 확인하는 데 쓴다.
-- - 정책 3개: 자기 가게의 서비스만 보이고, 자기 가게에만 넣고, 자기 가게의 서비스만 바꿀 수 있다.
--   미용실(length_mode = 'service')인지는 앱 서버가 확인한다. 연습실의 손님 화면은 서비스를 쓰지 않는다.
-- - 지우기 권한은 주지 않는다. 로그인하지 않은 사람(anon)에게는 아무 권한도 주지 않는다.
-- - 값 검사: 서버 코드(lib/shop-rules.ts)와 같은 규칙을 저장소에도 둔다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
--   걸리는 시간이 30분 단위인지는 표를 만들 때 넣은 규칙이 검사한다.
--   지금 저장된 값이 규칙에 맞지 않으면 오류가 나고 아무것도 바뀌지 않는다. 실행하기 전에 먼저 확인한다.
-- - 손님 화면은 service_role로 읽는다. service_role은 서비스 표 전체를 읽을 수 있어서 새 칸도 읽을 수 있다.
--
-- 순서: 이 파일을 먼저 실행한 뒤 is_active를 읽는 앱 코드를 쓴다.
-- 새 칸이 없으면 가게를 읽는 손님 화면까지 멈춘다. 새 칸이 생겨도 예전 앱 코드는 그대로 작동한다.
--
-- 정책은 owners 표에서 로그인한 사장님의 가게를 찾는다. 앞서 20261130105056_link_owner_login.sql을 실행해야 한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

alter table services
  add column is_active boolean not null default true,
  add constraint services_name_length
    check (name = btrim(name) and char_length(name) between 1 and 20),
  add constraint services_minutes_range
    check (minutes between 30 and 480),
  -- 숨긴 서비스를 포함해, 한 가게에서 같은 이름은 한 번만 쓴다.
  add constraint services_shop_name_unique
    unique (shop_id, name);

comment on column services.is_active is
  '새 예약을 받는지 (false면 손님이 새로 고를 수 없고, 이미 받은 예약은 그대로 둠)';

grant select (id, shop_id) on services to authenticated;
grant insert (shop_id, name, minutes) on services to authenticated;
grant update (name, minutes, is_active) on services to authenticated;

create policy services_select_own_shop on services
  for select
  to authenticated
  using (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create policy services_insert_own_shop on services
  for insert
  to authenticated
  with check (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create policy services_update_own_shop on services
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

commit;
