-- 가게 설정(F-01, F-14)을 위해, 로그인한 사장님이 자기 가게의 이름, 종류, 소개 글, 출입 비밀번호만 바꾸게 한다.
--
-- - 바꾸기(update): 네 칸(name, kind, intro, door_code)에만 권한을 준다.
--   가게 번호(id)와 예약 길이 방식(length_mode)은 바꿀 수 없다.
--   예약 길이 방식을 바꾸면 이미 받은 예약과 맞지 않게 된다.
-- - 읽기(select): 가게 번호(id) 칸만 준다. 바꿀 가게를 찾고, 실제로 바뀌었는지 확인하는 데 쓴다.
--   출입 비밀번호는 읽을 권한을 주지 않는다. 사장님도 새 번호로 바꾸기만 한다.
-- - 정책 2개: 자기 가게만 보이고, 자기 가게만 바꿀 수 있다.
-- - 넣기와 지우기 권한은 주지 않는다. 로그인하지 않은 사람(anon)에게는 아무 권한도 주지 않는다.
-- - 값 검사: 서버 코드(lib/shop-rules.ts)와 같은 규칙을 저장소에도 둔다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
--   지금 저장된 값이 규칙에 맞지 않으면 오류가 나고 아무것도 바뀌지 않는다. 실행하기 전에 먼저 확인한다.
-- - 손님 화면은 service_role로 읽으므로 이 권한과 정책의 영향을 받지 않는다.
--
-- 정책은 owners 표에서 로그인한 사장님의 가게를 찾는다. 앞서 20261130105056_link_owner_login.sql을 실행해야 한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

alter table shops
  add constraint shops_name_length
    check (name = btrim(name) and char_length(name) between 1 and 30),
  add constraint shops_kind_length
    check (kind = btrim(kind) and char_length(kind) between 1 and 20),
  add constraint shops_intro_length
    check (char_length(intro) <= 200),
  -- 출입 비밀번호는 연습실(손님이 이용 시간을 고르는 가게)에만 두고, 숫자 4~8자리로 정한다.
  add constraint shops_door_code_format
    check (door_code is null or (length_mode = 'customer' and door_code ~ '^[0-9]{4,8}$'));

grant select (id) on shops to authenticated;
grant update (name, kind, intro, door_code) on shops to authenticated;

create policy shops_select_own on shops
  for select
  to authenticated
  using (
    id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

create policy shops_update_own on shops
  for update
  to authenticated
  using (
    id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  )
  with check (
    id in (
      select owners.shop_id from owners where owners.user_id = (select auth.uid())
    )
  );

commit;
