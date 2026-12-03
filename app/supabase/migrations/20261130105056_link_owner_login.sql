-- 사장님 로그인(F-13)을 위해 사장님 표를 로그인 계정과 잇고, 로그인한 사장님이 자기 줄만 읽게 한다.
--
-- - user_id: Supabase 로그인 계정 번호. 이메일과 비밀번호는 Supabase 로그인 기능(auth.users)이 따로 보관한다.
--   계정 하나에는 사장님 한 명만 연결된다(unique).
--   로그인 계정을 지워도 사장님 줄은 남고 이 칸만 비워진다(on delete set null).
-- - 읽기 권한은 로그인한 사람(authenticated)에게만 준다. 로그인하지 않은 사람(anon)에게는 주지 않는다.
-- - 정책: 로그인 계정 번호가 user_id와 같은 줄만 보인다. 넣기, 바꾸기, 지우기 권한은 주지 않는다.
--
-- 계정과 사장님을 잇는 SQL에는 이메일이 들어가므로 이 파일에 적지 않는다.
--
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 한 번만 실행한다.
-- 중간에 오류가 나면 아무것도 바뀌지 않도록 begin ~ commit으로 묶었다.

begin;

alter table owners
  add column user_id uuid unique references auth.users (id) on delete set null;

comment on column owners.user_id is '로그인 계정 번호 (Supabase 로그인 계정, 아직 연결하지 않았으면 비어 있음)';

grant select (id, name, shop_id, user_id) on owners to authenticated;

create policy owners_select_own on owners
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

commit;
