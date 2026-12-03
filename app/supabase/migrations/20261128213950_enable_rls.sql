-- 표 여섯 개의 RLS(행 단위 보안)를 켠다. 정책(policy)은 넣지 않는다 (9장, 10장에서 넣는다).
-- 정책이 없으므로 앱의 공개 키(anon)로는 어느 표도 읽거나 쓸 수 없다.
-- 실제 데이터베이스(Supabase 프로젝트 dangol, 서울)에는 2026-11-28 SQL 편집기에서 표를 만들 때
-- 'Run and enable RLS'로 이미 켜 두었다. 그 데이터베이스에는 이 파일을 다시 실행하지 않아도 된다.
-- 이 파일은 저장소의 SQL을 실제 데이터베이스와 맞추려고 남긴다. 새 데이터베이스에서는 표 만들기 파일 다음에 실행한다.
-- (이미 켜진 표에 다시 실행해도 오류 없이 그대로다.)

alter table shops          enable row level security;
alter table owners         enable row level security;
alter table services       enable row level security;
alter table business_hours enable row level security;
alter table customers      enable row level security;
alter table bookings       enable row level security;
