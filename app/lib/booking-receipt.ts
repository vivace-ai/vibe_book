// 예약 완료 화면에 보여 줄 내용을 예약한 브라우저의 쿠키에 10분 동안 저장한다 (F-08). 서버에서만 쓴다.
//
// - 손님 이름, 휴대폰 번호, 출입 비밀번호는 넣지 않는다.
// - 쿠키는 그 가게의 예약 완료 화면(과 그 아래 주소)으로만 보낸다. 같은 가게를 또 예약하면 마지막 예약만 남는다.
// - 쿠키는 사용자가 바꿀 수 있다. 아래에서 모양과 범위를 확인해도 진짜 예약이라는 증명은 아니다.
//   그래서 쿠키의 값으로 예약이나 출입 비밀번호를 찾지 않고, 예약했다는 증거로 쓰지 않는다.
//   다른 사람의 예약 번호를 넣어도 그 사람의 예약 내용은 보이지 않는다.
// - 10분은 브라우저가 쿠키를 저장하는 시간이다. 이미 열려 있는 화면은 저절로 사라지지 않는다.

import "server-only";
import { cookies } from "next/headers";
import { normalizeBookingNumber } from "./bookings";
import { SERVICE_MINUTES, SERVICE_NAME_MAX } from "./shop-rules";
import type { Shop } from "./shops";
import { addDays, BOOKING_DAYS, isValidDate, nowInSeoul, SLOT_MINUTES } from "./slots";

const COOKIE_NAME = "dangol-booking-receipt";
const MAX_AGE_SECONDS = 10 * 60;
/** 이보다 긴 값은 읽지 않는다 */
const VALUE_MAX = 1000;
const DAY = 24 * 60;

/** 예약할 때의 내용. 나중에 예약을 바꾸거나 취소해도 바뀌지 않는다. */
export type BookingReceipt = {
  shopId: string;
  number: string;
  /** 예약에 적힌 날짜(영업일) */
  date: string;
  /** 영업일 0시부터 분 */
  start: number;
  /** 길이(분) */
  minutes: number;
  /** 예약할 때의 서비스 이름. 연습실은 null */
  service: string | null;
};

const FIELDS = ["shopId", "number", "date", "start", "minutes", "service"];

/**
 * 예약에 성공한 뒤 완료 내용을 쿠키에 담는다. 서버 액션에서만 부른다.
 * 쿠키를 쓸 준비(cookies())는 예약을 저장하기 전에 해 둔다.
 */
export function saveReceipt(cookieStore: Awaited<ReturnType<typeof cookies>>, receipt: BookingReceipt): void {
  cookieStore.set(COOKIE_NAME, JSON.stringify(receipt), {
    httpOnly: true,
    sameSite: "lax",
    // 인터넷에 올린 앱에서는 https로만 쿠키를 보낸다 (개발 서버는 http라서 끈다).
    secure: process.env.NODE_ENV === "production",
    path: `/shops/${receipt.shopId}/book/done`,
    maxAge: MAX_AGE_SECONDS,
  });
}

/** 쿠키에 담긴 이 가게의 완료 내용. 쿠키가 없거나 값이 틀리면 undefined */
export async function readReceipt(shop: Shop): Promise<BookingReceipt | undefined> {
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  return value ? parseReceipt(value, shop, nowInSeoul(new Date()).date) : undefined;
}

function parseReceipt(value: string, shop: Shop, today: string): BookingReceipt | undefined {
  if (value.length > VALUE_MAX) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const keys = Object.keys(parsed);
  if (keys.length !== FIELDS.length || !FIELDS.every((field) => keys.includes(field))) return undefined;

  const { shopId, number, date, start, minutes, service } = parsed as Record<string, unknown>;
  if (shopId !== shop.id) return undefined;
  if (typeof number !== "string" || normalizeBookingNumber(number) !== number) return undefined;

  // 새벽 예약의 영업일은 어제일 수 있고, 10분 사이에 0시가 지날 수도 있어서 그저께부터 받는다.
  if (typeof date !== "string" || !isValidDate(date)) return undefined;
  if (date < addDays(today, -2) || date > addDays(today, BOOKING_DAYS)) return undefined;

  // 다음 날까지 여는 가게가 있어서 시작 시각은 이틀(48시간) 안이면 받는다.
  if (typeof start !== "number" || start % SLOT_MINUTES !== 0 || start < 0 || start >= 2 * DAY) return undefined;
  if (typeof minutes !== "number" || !SERVICE_MINUTES.includes(minutes)) return undefined;

  if (shop.lengthMode === "customer") {
    return service === null ? { shopId, number, date, start, minutes, service } : undefined;
  }
  if (typeof service !== "string" || service.trim() === "" || [...service].length > SERVICE_NAME_MAX) {
    return undefined;
  }
  return { shopId, number, date, start, minutes, service };
}
