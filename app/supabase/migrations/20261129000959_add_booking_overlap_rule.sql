-- 한 칸에는 예약 하나만 (명세서 F-08, 6장): 같은 가게에서 '확정'인 예약끼리 시간이 조금이라도 겹치면 저장을 거절한다.
--
-- - 앱 서버도 저장 직전에 빈 칸인지 확인하지만, 두 사람이 거의 동시에 누르면 둘 다 "비었다"를 보고 저장할 수 있다.
--   이 규칙은 그 틈을 저장소에서 막는다. 거절되면 오류 코드 23P01이 나오고, 앱은 "이미 찬 시간"으로 안내한다.
-- - 취소된 예약은 빈 칸으로 본다 (where status = '확정').
-- - tstzrange는 끝 시각을 포함하지 않는다. 그래서 10:00~10:30 다음 10:30~11:00은 들어간다.
-- - shop_id(bigint)를 같은 규칙 안에서 '='로 비교하려면 btree_gist 확장 기능이 필요하다.
--   Supabase 관례대로 extensions 스키마에 둔다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 이미 겹치는 확정 예약이 있으면 규칙을 붙이지 못하고 오류가 난다(2026-11-29 기준 저장된 예약 2건은 겹치지 않는다).

create extension if not exists btree_gist with schema extensions;

alter table bookings
  add constraint bookings_no_overlap exclude using gist (
    shop_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = '확정');
