-- 「단골」 시범 가게 두 곳의 예시 데이터 (lib/mock-data.ts에서 옮김).
-- 넣는 것: 가게 2곳, 한결 헤어의 서비스 3개, 두 가게의 요일별 영업시간 14줄.
-- 넣지 않는 것: 사장님, 손님, 예약 (가짜 예약은 넣지 않는다).
-- 마이그레이션(표 만들기, RLS 켜기, 가게 소개 칸 더하기)을 모두 실행한 뒤, 빈 표에 한 번만 실행한다.
-- 가게 이름이 겹쳐도 막는 규칙이 없으므로, 두 번 실행하면 가게가 두 벌 생긴다.


-- 1. 가게 ------------------------------------------------------------
-- 가게 번호(id)는 데이터베이스가 저절로 매긴다.
-- 출입 비밀번호는 git에 남기지 않으려고 비워 둔다(null).
-- 필요하면 Supabase 표 편집기에서 직접 넣는다.

insert into shops (name, kind, intro, length_mode, door_code)
values
  ('한결 헤어',       '미용실',
   '동네 골목의 작은 미용실입니다. 한 번에 한 분씩, 천천히 모십니다.',
   'service',  null),
  ('소리마루 연습실', '무인 음악 연습실',
   '직원 없이 운영하는 음악 연습실입니다. 방이 하나라 예약한 분만 쓰실 수 있습니다.',
   'customer', null);


-- 2. 서비스 (한결 헤어만) ---------------------------------------------
-- 가게 번호는 이름으로 찾아서 붙인다.
-- 소리마루는 손님이 이용 시간을 고르므로 서비스를 넣지 않는다.

insert into services (shop_id, name, minutes)
select shops.id, s.name, s.minutes
from shops
cross join (values
  ('커트', 30),
  ('염색', 90),
  ('펌',  120)
) as s (name, minutes)
where shops.name = '한결 헤어';


-- 3. 영업시간 --------------------------------------------------------
-- 요일: 0 = 일요일, 1 = 월요일 … 6 = 토요일. 시각은 한국 시간 기준.

-- 한결 헤어: 화~일 10:00~19:00, 월요일은 쉼
insert into business_hours (shop_id, weekday, is_closed, opens_at, closes_at, closes_next_day)
select shops.id, h.weekday, h.is_closed, h.opens_at::time, h.closes_at::time, false
from shops
cross join (values
  (0, false, '10:00', '19:00'),
  (1, true,  null,    null   ),
  (2, false, '10:00', '19:00'),
  (3, false, '10:00', '19:00'),
  (4, false, '10:00', '19:00'),
  (5, false, '10:00', '19:00'),
  (6, false, '10:00', '19:00')
) as h (weekday, is_closed, opens_at, closes_at)
where shops.name = '한결 헤어';

-- 소리마루 연습실: 매일 09:00~다음 날 02:00 (자정 넘은 00:00~02:00은 전날 영업)
insert into business_hours (shop_id, weekday, is_closed, opens_at, closes_at, closes_next_day)
select shops.id, d.weekday, false, '09:00'::time, '02:00'::time, true
from shops
cross join generate_series(0, 6) as d (weekday)
where shops.name = '소리마루 연습실';
