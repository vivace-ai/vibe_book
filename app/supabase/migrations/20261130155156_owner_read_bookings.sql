-- 예약 목록(F-05)을 위해, 로그인한 사장님이 자기 가게의 예약과 확정된 예약의 손님만 읽게 한다.
-- 그 전에 표 여섯 개에서 anon과 authenticated의 필요 없는 권한 네 가지를 없앤다.
--
-- - 없애는 권한: truncate(표 비우기), references, trigger, maintain.
--   우리 SQL로 준 적이 없는데 여섯 표에 모두 붙어 있었다(2026-11-30 확인, Supabase의 기본 설정으로 보인다).
--   truncate는 RLS로 막을 수 없다. 사장님 표의 읽기 권한과 service_role의 권한은 그대로 둔다.
-- - 예약(bookings): 자기 가게의 예약만 보인다. 취소한 예약도 시간과 서비스를 보여 주려고 함께 보인다.
--   예약 번호(booking_number)는 읽을 권한을 주지 않는다. 예약 번호와 휴대폰 번호를 둘 다 알면
--   내 예약 화면에서 손님의 예약을 바꾸거나 취소할 수 있기 때문이다.
-- - 손님(customers): 자기 가게에 '확정'된 예약이 있는 손님만 보인다.
--   취소한 예약에만 연결된 손님의 이름과 휴대폰 번호는 보이지 않는다.
-- - 읽기 권한만 준다. 넣기, 바꾸기, 지우기 권한은 주지 않는다.
--   로그인하지 않은 사람(anon)에게는 권한을 주지 않는다.
-- - 손님 화면은 service_role로 접속하므로 이 권한과 정책의 영향을 받지 않는다.
--
-- 정책은 owners 표에서 로그인한 사장님의 가게를 찾는다. 앞서 20261130105056_link_owner_login.sql을 실행해야 한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

revoke truncate, references, trigger, maintain
  on shops, owners, services, business_hours, customers, bookings
  from anon, authenticated;

grant select (shop_id, customer_id, service_id, starts_at, ends_at, status)
  on bookings to authenticated;

grant select (id, name, phone)
  on customers to authenticated;

create policy bookings_select_own_shop on bookings
  for select
  to authenticated
  using (
    shop_id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create policy customers_select_own_confirmed on customers
  for select
  to authenticated
  using (
    exists (
      select 1
      from bookings
      where bookings.customer_id = customers.id
        and bookings.status = '확정'
        and bookings.shop_id in (
          select owners.shop_id from owners where owners.user_id = (select auth.uid())
        )
    )
  );

commit;
