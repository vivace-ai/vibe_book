// 사장님 예약 목록(F-05)을 읽는다. 서버에서만 쓴다.
//
// - 먼저 로그인한 사장님과 맡은 가게를 확인하고(getOwnerState), 그 가게의 예약만 읽는다.
//   가게 번호는 주소나 입력값에서 받지 않는다. 날짜는 볼 수 있는 기간 안일 때만 받는다.
// - 로그인한 사장님의 권한(공개 키 + 로그인 쿠키)으로 읽어서 RLS가 한 번 더 막는다. 비밀 키로 읽지 않는다.
//   예약 번호는 읽을 권한이 없으므로 select에 넣지 않는다.
// - 취소한 예약은 시간과 서비스만 돌려준다. 손님 이름과 휴대폰 번호는 돌려주지 않는다.
// - 손님 정보를 캐시하거나 로그에 찍지 않는다.

import "server-only";
import { formatDuration } from "./mock-data";
import { getOwnerState } from "./owner";
import { findService, type Shop } from "./shops";
import {
  absoluteToInstant,
  addDays,
  bookingDays,
  businessDayOf,
  formatSlot,
  instantToAbsolute,
  nowInSeoul,
  toAbsolute,
} from "./slots";
import { getAuthSupabase } from "./supabase-auth";

const DAY = 24 * 60;
/** 지난 예약을 며칠 전까지 보여 줄지 */
const PAST_DAYS = 7;

type BookingLine = {
  /** "10:00 ~ 10:30" */
  time: string;
  /** "커트 (30분)" 또는 "1시간" */
  what: string;
};

export type OwnerBookings =
  /** 로그인한 사장님을 확인하지 못했거나 예약을 읽지 못했다. '예약 없음'과 구별한다 */
  | { kind: "error" }
  | {
      kind: "ok";
      /** 확정된 예약. 손님을 읽지 못하면 customer가 없다 */
      confirmed: (BookingLine & { customer?: { name: string; phone: string } })[];
      /** 취소한 예약. 손님 정보는 넣지 않는다 */
      cancelled: BookingLine[];
    };

type Row = {
  starts_at: string;
  ends_at: string;
  status: "확정" | "취소";
  service_id: number | null;
  customers: { name: string; phone: string } | null;
};

/** 볼 수 있는 날짜(영업일): 오늘부터 손님이 예약할 수 있는 날까지, 그리고 지난 7일(가까운 날부터). */
export function getOwnerDays(shop: Shop): { today: string; upcoming: string[]; past: string[] } {
  const upcoming = bookingDays(shop, nowInSeoul(new Date()));
  const today = upcoming[0];
  const past = Array.from({ length: PAST_DAYS }, (_, i) => addDays(today, -(i + 1)));
  return { today, upcoming, past };
}

/** 로그인한 사장님 가게의 그날(영업일) 예약을 시간 순서로 읽는다. */
export async function getOwnerBookings(date: string): Promise<OwnerBookings> {
  const state = await getOwnerState();
  if (state.kind !== "owner") return { kind: "error" };
  const { shop } = state;

  const { upcoming, past } = getOwnerDays(shop);
  if (!upcoming.includes(date) && !past.includes(date)) return { kind: "error" };

  // 자정을 넘긴 예약은 다음 날짜로 저장되므로 이틀치를 읽은 뒤, 영업일이 이 날짜인 것만 남긴다.
  const supabase = await getAuthSupabase();
  const { data, error } = await supabase
    .from("bookings")
    .select("starts_at, ends_at, status, service_id, customers(name, phone)")
    .eq("shop_id", Number(shop.id))
    .gte("starts_at", absoluteToInstant(toAbsolute(date, 0)))
    .lt("starts_at", absoluteToInstant(toAbsolute(date, 2 * DAY)))
    .order("starts_at")
    .overrideTypes<Row[], { merge: false }>();
  if (error) {
    console.error("사장님 예약 목록을 읽지 못했어요:", error.code);
    return { kind: "error" };
  }

  const result: Extract<OwnerBookings, { kind: "ok" }> = { kind: "ok", confirmed: [], cancelled: [] };
  for (const row of data) {
    const startsAt = instantToAbsolute(row.starts_at);
    const day = businessDayOf(shop, startsAt);
    if (day.date !== date) continue;

    const minutes = instantToAbsolute(row.ends_at) - startsAt;
    const service = findService(shop, row.service_id);
    const line: BookingLine = {
      time: `${formatSlot(date, day.start)} ~ ${formatSlot(date, day.start + minutes)}`,
      what: service ? `${service.name} (${formatDuration(minutes)})` : formatDuration(minutes),
    };
    if (row.status === "확정") {
      const customer = row.customers
        ? { name: row.customers.name, phone: row.customers.phone }
        : undefined;
      result.confirmed.push({ ...line, customer });
    } else {
      result.cancelled.push(line);
    }
  }
  return result;
}
