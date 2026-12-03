-- 「단골」 예약 앱의 표 여섯 개를 만든다 (docs/spec.md 6장).
-- 로그인, 권한(RLS), 예약 겹침 막기는 아직 넣지 않았다 (9장, 10장에서 한다).
-- 날짜가 있는 일시는 timestamptz(시간대 포함)로 저장하고, 보여 줄 때 Asia/Seoul로 바꾼다.


-- 1. 가게 ------------------------------------------------------------

create table shops (
  id          bigint generated always as identity primary key,
  name        text not null,
  kind        text not null,
  length_mode text not null check (length_mode in ('service', 'customer')),
  door_code   text
);

comment on table  shops             is '가게: 사장님이 올린 가게 한 곳이 한 줄';
comment on column shops.id          is '가게 번호 (1, 2, 3…으로 저절로 매김)';
comment on column shops.name        is '가게 이름 (예: 한결 헤어)';
comment on column shops.kind        is '가게 종류 (예: 미용실, 무인 음악 연습실)';
comment on column shops.length_mode is '예약 길이 방식: service = 서비스가 정함(미용실), customer = 손님이 고름(연습실)';
comment on column shops.door_code   is '출입 비밀번호 (연습실만, 나머지 가게는 비워 둠)';


-- 2. 사장님 ----------------------------------------------------------

create table owners (
  id      bigint generated always as identity primary key,
  name    text not null,
  shop_id bigint references shops (id)
);

comment on table  owners         is '사장님: 가게를 맡은 사람 한 명이 한 줄';
comment on column owners.id      is '사장님 번호 (1, 2, 3…으로 저절로 매김)';
comment on column owners.name    is '사장님 이름';
comment on column owners.shop_id is '맡은 가게 번호 (가게를 올리기 전에는 비어 있을 수 있음)';


-- 3. 서비스 ----------------------------------------------------------

create table services (
  id      bigint generated always as identity primary key,
  shop_id bigint not null references shops (id),
  name    text not null,
  minutes integer not null check (minutes > 0 and minutes % 30 = 0)
);

comment on table  services         is '서비스: 가게가 하는 일 하나가 한 줄 (예: 커트, 염색, 펌)';
comment on column services.id      is '서비스 번호 (1, 2, 3…으로 저절로 매김)';
comment on column services.shop_id is '이 서비스를 하는 가게 번호';
comment on column services.name    is '서비스 이름 (예: 커트)';
comment on column services.minutes is '걸리는 시간(분), 30분 단위 (예: 커트 30, 염색 90, 펌 120)';


-- 4. 영업시간 --------------------------------------------------------

create table business_hours (
  shop_id         bigint not null references shops (id),
  weekday         smallint not null check (weekday between 0 and 6),
  is_closed       boolean not null,
  opens_at        time,
  closes_at       time,
  closes_next_day boolean not null,
  primary key (shop_id, weekday)
);

comment on table  business_hours                 is '영업시간: 가게 하나의 요일 하나가 한 줄 (가게마다 요일별로 한 줄씩)';
comment on column business_hours.shop_id         is '가게 번호';
comment on column business_hours.weekday         is '요일: 0 = 일요일, 1 = 월요일 … 6 = 토요일';
comment on column business_hours.is_closed       is '쉬는 날인지 (true면 그 요일은 쉼, 예: 한결 헤어의 월요일)';
comment on column business_hours.opens_at        is '여는 시각, 한국 시간 기준 (쉬는 날이면 비워 둠)';
comment on column business_hours.closes_at       is '닫는 시각, 한국 시간 기준 (쉬는 날이면 비워 둠)';
comment on column business_hours.closes_next_day is '닫는 시각이 다음 날인지 (예: 소리마루는 다음 날 02:00에 닫으므로 true)';


-- 5. 손님 ------------------------------------------------------------

create table customers (
  id    bigint generated always as identity primary key,
  name  text not null,
  phone text not null
);

comment on table  customers       is '손님: 예약한 사람 한 명이 한 줄 (가입은 하지 않음)';
comment on column customers.id    is '손님 번호 (1, 2, 3…으로 저절로 매김)';
comment on column customers.name  is '손님 이름';
comment on column customers.phone is '휴대폰 번호 (내 예약을 찾을 때 본인 확인, 가게가 급할 때 연락)';


-- 6. 예약 ------------------------------------------------------------

create table bookings (
  booking_number text primary key,
  shop_id        bigint not null references shops (id),
  customer_id    bigint not null references customers (id),
  service_id     bigint references services (id),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  status         text not null check (status in ('확정', '취소')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- 끝 일시는 시작 일시보다 뒤여야 한다.
  constraint bookings_ends_after_start check (ends_at > starts_at),

  -- 시작 일시는 한국 시간으로 정각이나 30분이어야 한다 (예: 10:00, 10:30).
  constraint bookings_starts_on_half_hour check (
    extract(minute from starts_at at time zone 'Asia/Seoul') in (0, 30)
    and extract(second from starts_at at time zone 'Asia/Seoul') = 0
  )
);

comment on table  bookings                is '예약: 손님이 잡은 예약 하나가 한 줄';
comment on column bookings.booking_number is '예약 번호 (만드는 방식은 아직 정하지 않아 저절로 채우지 않음)';
comment on column bookings.shop_id        is '예약한 가게 번호';
comment on column bookings.customer_id    is '예약한 손님 번호';
comment on column bookings.service_id     is '고른 서비스 번호 (미용실만, 연습실 예약은 비워 둠)';
comment on column bookings.starts_at      is '시작 일시 (날짜와 시각, 시간대 포함)';
comment on column bookings.ends_at        is '끝 일시 (날짜와 시각, 시간대 포함)';
comment on column bookings.status         is '상태: 확정 또는 취소';
comment on column bookings.created_at     is '예약을 만든 때';
comment on column bookings.updated_at     is '예약을 바꾼 때 (처음에는 만든 때와 같고, 저절로 고쳐 적지는 않음)';
