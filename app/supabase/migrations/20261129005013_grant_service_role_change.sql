-- 예약 바꾸기(F-10)를 위해 앱 서버(service_role)가 예약 표에서 시간과 서비스 칸도 바꿀 수 있게 한다.
--
-- - starts_at, ends_at: 새 시작·끝 일시
-- - service_id: 새 서비스 (미용실)
-- 앞서 준 status, updated_at(취소용)과 합쳐, 앱이 바꿀 수 있는 칸은 이 다섯 개뿐이다.
-- 가게(shop_id), 손님(customer_id), 예약 번호는 바꿀 수 없다(칸 단위 권한).
-- 바꾼 시간이 다른 확정 예약과 겹치면 bookings_no_overlap 규칙이 거절한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 다시 실행해도 오류 없이 그대로다.

grant update (starts_at, ends_at, service_id) on bookings to service_role;
