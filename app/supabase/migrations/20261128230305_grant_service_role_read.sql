-- 앱 서버(비밀 키 = service_role 역할)에게 가게, 서비스, 영업시간 표의 읽기 권한만 준다.
--
-- 왜: 비밀 키는 RLS는 건너뛰지만 표 권한(GRANT)은 건너뛰지 못한다.
-- 이 프로젝트는 새로 만든 표에 권한을 저절로 주지 않아서, 앱이 "permission denied for table shops"로 거절당했다.
--
-- 주지 않는 것:
-- - anon(공개 키), authenticated(로그인한 사람)에게는 아무 권한도 주지 않는다. 브라우저에서는 계속 아무것도 못 읽는다.
-- - 쓰기(insert/update/delete)와 사장님, 손님, 예약 표 권한은 그 화면을 만들 때(9장, 10장) 준다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 다시 실행해도 오류 없이 그대로다.

grant select on shops, services, business_hours to service_role;
