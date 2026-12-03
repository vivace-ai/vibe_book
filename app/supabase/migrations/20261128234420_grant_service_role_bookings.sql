-- 예약하기(F-08)를 저장하려고 앱 서버(비밀 키 = service_role 역할)에게 손님·예약 표 권한을 준다.
--
-- - customers: insert(손님 넣기), select(넣은 손님 번호 돌려받기), delete(예약 저장에 실패하면 방금 넣은 손님 지우기)
-- - bookings:  insert(예약 넣기), select(빈 칸 계산, 예약 완료 화면)
-- - 바꾸기(update)는 예약 바꾸기·취소 화면을 만들 때 준다.
-- - anon(공개 키), authenticated에게는 여전히 아무 권한도 주지 않는다.
-- - 같은 칸에 확정 예약 두 개를 막는 저장소 규칙은 아직 넣지 않는다(10장). 지금은 서버가 저장 직전에 확인한다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 다시 실행해도 오류 없이 그대로다.

grant select, insert, delete on customers to service_role;
grant select, insert         on bookings  to service_role;

comment on column bookings.booking_number is
  '예약 번호: 헷갈리는 글자(0, O, 1, I, L)를 뺀 8글자, 예: K7QX-3P9M. 앱 서버가 무작위로 만들고 겹치면 다시 만든다';
