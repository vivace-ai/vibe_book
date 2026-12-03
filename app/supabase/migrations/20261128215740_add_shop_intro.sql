-- 가게 표에 소개 글 칸을 더한다 (명세서 5장 가게 화면의 '가게 소개').
-- 가게 화면 맨 위, 가게 이름 아래에 보이는 한두 문장이다.
-- 실행할 곳: Supabase 프로젝트 dangol의 SQL 편집기. 이 파일 전체를 붙여 한 번 실행한다.

alter table shops add column intro text not null default '';

comment on column shops.intro is '가게 소개 글 (가게 화면 맨 위에 보이는 한두 문장)';

-- 이미 넣어 둔 시범 가게 두 곳에 소개 글을 채운다 (lib/mock-data.ts의 글과 같다).
-- 새 데이터베이스에서는 이 파일 다음에 seed.sql이 소개 글과 함께 가게를 넣으므로, 아래 두 줄은 아무 줄도 바꾸지 않는다.
update shops set intro = '동네 골목의 작은 미용실입니다. 한 번에 한 분씩, 천천히 모십니다.'
where name = '한결 헤어';

update shops set intro = '직원 없이 운영하는 음악 연습실입니다. 방이 하나라 예약한 분만 쓰실 수 있습니다.'
where name = '소리마루 연습실';
