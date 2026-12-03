// Supabase에서 가게, 서비스, 영업시간을 읽어 화면이 쓰는 모양으로 바꾼다. 서버에서만 쓴다.
//
// - 매 요청마다 새로 읽는다 (connection()). 그래서 Supabase 표 편집기에서 값을 바꾸면 화면에 바로 나온다.
//   이 함수를 부르는 화면 부품은 <Suspense> 안에 둔다 (Cache Components 규칙).
// - 시각은 지금 화면처럼 "그날 0시부터 몇 분"으로 바꾼다. 다음 날 닫으면 1440을 더한다 (02:00 → 1560).
// - 출입 비밀번호는 있는지(hasDoorCode)만 넘기고, 번호 자체는 화면 쪽으로 넘기지 않는다.

import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { formatDuration, type BookingOption, type DayHours, type Weekday } from "./mock-data";
import { getSupabase } from "./supabase-server";

export type Shop = {
  /** 가게 번호 (Supabase shops.id). 주소에 그대로 쓴다: /shops/1 */
  id: string;
  name: string;
  kind: string;
  intro: string;
  /** service: 서비스가 예약 길이를 정함(미용실) / customer: 손님이 이용 시간을 고름(연습실) */
  lengthMode: "service" | "customer";
  /** 손님이 새로 고를 수 있는 것: 미용실은 예약을 받는 서비스, 연습실은 이용 시간 */
  options: BookingOption[];
  /** 숨긴 서비스까지 모두 (미용실만). 이미 받은 예약의 서비스 이름을 찾거나 가게 설정에 보여 줄 때 쓴다 */
  services: Service[];
  hours: Record<Weekday, DayHours>;
  /** 출입 비밀번호가 정해져 있는지 (연습실) */
  hasDoorCode: boolean;
};

/** active: 새 예약을 받는지. false면 숨긴 서비스 */
export type Service = BookingOption & { active: boolean };

/** 연습실 이용 시간: 1시간부터 30분씩, 최대 4시간 (최대 이용 시간은 아직 미정이라 임시로 정함) */
const CUSTOMER_DURATIONS: BookingOption[] = [60, 90, 120, 150, 180, 210, 240].map((minutes) => ({
  id: String(minutes),
  name: formatDuration(minutes),
  minutes,
}));

const DAY = 24 * 60;

type ShopRow = {
  id: number;
  name: string;
  kind: string;
  intro: string;
  length_mode: "service" | "customer";
  door_code: string | null;
  services: { id: number; name: string; minutes: number; is_active: boolean }[];
  business_hours: {
    weekday: number;
    is_closed: boolean;
    /** "10:00:00" 꼴 */
    opens_at: string | null;
    closes_at: string | null;
    closes_next_day: boolean;
  }[];
};

const SHOP_COLUMNS =
  "id, name, kind, intro, length_mode, door_code, services(id, name, minutes, is_active), business_hours(weekday, is_closed, opens_at, closes_at, closes_next_day)";

/** "10:00:00" → 600 */
function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function toShop(row: ShopRow): Shop {
  const hours = {} as Record<Weekday, DayHours>;
  for (let wd = 0; wd <= 6; wd++) {
    const h = row.business_hours.find((b) => b.weekday === wd);
    // 그 요일 줄이 없거나 시각이 비어 있으면 쉬는 날로 본다.
    hours[wd as Weekday] =
      !h || h.is_closed || !h.opens_at || !h.closes_at
        ? { closed: true }
        : {
            closed: false,
            open: toMinutes(h.opens_at),
            close: toMinutes(h.closes_at) + (h.closes_next_day ? DAY : 0),
          };
  }

  const services: Service[] =
    row.length_mode === "service"
      ? [...row.services]
          .sort((a, b) => a.id - b.id)
          .map((s) => ({ id: String(s.id), name: s.name, minutes: s.minutes, active: s.is_active }))
      : [];
  const options = row.length_mode === "service" ? services.filter((s) => s.active) : CUSTOMER_DURATIONS;

  return {
    id: String(row.id),
    name: row.name,
    kind: row.kind,
    intro: row.intro,
    lengthMode: row.length_mode,
    options,
    services,
    hours,
    hasDoorCode: !!row.door_code,
  };
}

/** 가게 목록 (가게 번호 순) */
export async function getShops(): Promise<Shop[]> {
  await connection();
  const { data, error } = await getSupabase()
    .from("shops")
    .select(SHOP_COLUMNS)
    .order("id")
    .overrideTypes<ShopRow[], { merge: false }>();
  if (error) throw new Error(`가게 목록을 읽지 못했어요: ${error.message}`);
  return data.map(toShop);
}

/**
 * 가게 한 곳. 없는 번호면 undefined.
 * 한 요청 안에서 페이지 제목과 본문이 같은 가게를 물어도 Supabase에는 한 번만 묻는다 (cache).
 */
export const getShop = cache(async (id: string): Promise<Shop | undefined> => {
  await connection();
  // 주소에 숫자가 아닌 값이 오면 묻지 않고 '없는 가게'로 본다.
  if (!/^\d+$/.test(id)) return undefined;
  const { data, error } = await getSupabase()
    .from("shops")
    .select(SHOP_COLUMNS)
    .eq("id", id)
    .overrideTypes<ShopRow[], { merge: false }>();
  if (error) throw new Error(`가게 정보를 읽지 못했어요: ${error.message}`);
  return data[0] ? toShop(data[0]) : undefined;
});

/** 손님이 새로 고를 수 있는 서비스나 이용 시간. 숨긴 서비스는 찾지 않는다. */
export function getOption(shop: Shop, optionId: string | undefined): BookingOption | undefined {
  return shop.options.find((option) => option.id === optionId);
}

/** 이미 받은 예약의 서비스. 숨긴 서비스도 찾는다. 새 예약을 받을지 정할 때는 쓰지 않는다. */
export function findService(shop: Shop, serviceId: string | number | null | undefined): Service | undefined {
  return shop.services.find((service) => service.id === String(serviceId));
}

/**
 * 손님이 화면에서 본 이름과 걸리는 시간. 화면이 함께 보내고, 서버가 저장하기 전에 지금 값과 비교한다.
 * 손님이 고르는 사이 사장님이 바꿨으면, 손님이 모르는 내용으로 저장하지 않는다.
 */
export function optionSeen(option: BookingOption): string {
  return `${option.minutes}:${option.name}`;
}
