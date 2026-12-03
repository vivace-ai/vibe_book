-- 예약 취소(F-11)를 위해 앱 서버(service_role)가 예약 표의 두 칸만 바꿀 수 있게 한다.
--
-- - status: '확정' → '취소'
-- - updated_at: 바꾼 때
-- 시작·끝 일시, 가게, 손님 같은 다른 칸은 앱이 바꿀 수 없다(칸 단위 권한).
-- 예약 바꾸기(F-10)를 만들 때 필요한 칸을 그때 더한다.
-- anon(공개 키), authenticated에게는 여전히 아무 권한도 주지 않는다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 다시 실행해도 오류 없이 그대로다.

grant update (status, updated_at) on bookings to service_role;
