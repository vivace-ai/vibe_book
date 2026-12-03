// Supabase의 예약(bookings)과 손님(customers)을 읽고 쓴다. 서버에서만 쓴다.
//
// - 예약 번호: 헷갈리는 글자(0, O, 1, I, L)를 뺀 31글자 중 8글자를 무작위로 뽑아 "K7QX-3P9M"처럼 만든다.
//   다음 번호를 짐작할 수 없게 하려는 것이다(내 예약은 예약 번호 + 휴대폰 번호로 찾고, 연습실은 출입 비밀번호도 보여 준다).
//   예약 번호는 bookings의 기본 키라서, 드물게 겹치면 저장소가 거절하고 새 번호로 다시 시도한다.
// - 같은 칸 두 예약은 두 겹으로 막는다. 서버가 저장 직전에 빈 칸인지 확인하고,
//   저장소 규칙(bookings_no_overlap)이 확정 예약끼리 겹치면 저장을 거절한다(오류 코드 23P01).
// - 예약 내용은 예약 번호와 휴대폰 번호가 둘 다 맞을 때만 찾는다. 예약 번호만으로 찾는 함수를 만들지 않는다.
//   예약 완료 화면은 예약을 읽지 않고 쿠키에 담긴 내용을 보여 준다(lib/booking-receipt.ts).
// - 두 번호는 loadVerified에서만 확인한다. 예약을 찾기 전에 횟수를 세므로(lib/lookup-limit.ts),
//   다른 곳에서 두 번호를 확인하면 횟수 제한을 피하게 된다.
// - 휴대폰 번호는 이 파일과 서버 액션 안에서만 다루고, 화면이나 주소로 돌려보내지 않는다.
//   이름은 내 예약 화면(번호 두 개가 다 맞았을 때)에만 돌려준다.

import "server-only";
import { randomInt } from "node:crypto";
import { connection } from "next/server";
import { checkPhone, phoneDigits } from "./booking-rules";
import { finishLookup, startLookup } from "./lookup-limit";
import { formatDuration, type BookingOption } from "./mock-data";
import { findService, getShop, optionSeen, type Shop } from "./shops";
import {
  absoluteToInstant,
  addDays,
  bookingDays,
  businessDayOf,
  doorCodeWindow,
  formatDate,
  formatShortDate,
  formatSlot,
  getAvailableSlots,
  instantToAbsolute,
  isClosed,
  isValidDate,
  nowInSeoul,
  toAbsolute,
  type Range,
  type Slot,
} from "./slots";
import { getSupabase } from "./supabase-server";

const NUMBER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** 저장소의 lookup_attempts_number_format 규칙과 같다. 한쪽을 바꾸면 다른 쪽도 바꾼다. */
const NUMBER_PATTERN = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;
/** 예약 번호가 겹쳤을 때 다시 해 볼 횟수 */
const NUMBER_TRIES = 5;
const DAY = 24 * 60;

function newBookingNumber(): string {
  const pick = () =>
    Array.from({ length: 4 }, () => NUMBER_ALPHABET[randomInt(NUMBER_ALPHABET.length)]).join("");
  return `${pick()}-${pick()}`;
}

/** 입력값이나 쿠키에서 받은 예약 번호를 대문자로 바꾸고 모양을 검사한다. 모양이 틀리면 undefined */
export function normalizeBookingNumber(value: string | undefined): string | undefined {
  const upper = value?.trim().toUpperCase();
  return upper && NUMBER_PATTERN.test(upper) ? upper : undefined;
}

/**
 * 이 가게에서 date 영업일의 빈 칸 계산에 필요한 확정 예약 구간 (저장된 예약).
 * 자정을 넘는 칸과 긴 예약을 놓치지 않게 앞뒤 하루씩 넉넉히 읽는다.
 * excludeNumber를 주면 그 예약은 빼고 계산한다 (예약 바꾸기: 지금 내 예약 칸은 비어 있는 것으로 본다).
 */
export async function getTakenRanges(shop: Shop, date: string, excludeNumber?: string): Promise<Range[]> {
  await connection();
  const from = toAbsolute(date, -DAY);
  const to = toAbsolute(date, 3 * DAY);
  let query = getSupabase()
    .from("bookings")
    .select("starts_at, ends_at")
    .eq("shop_id", shop.id)
    .eq("status", "확정")
    .lt("starts_at", absoluteToInstant(to))
    .gt("ends_at", absoluteToInstant(from));
  if (excludeNumber) query = query.neq("booking_number", excludeNumber);
  const { data, error } = await query.overrideTypes<{ starts_at: string; ends_at: string }[], { merge: false }>();
  if (error) throw new Error(`예약된 시간을 읽지 못했어요: ${error.message}`);

  return data.map((b) => [instantToAbsolute(b.starts_at), instantToAbsolute(b.ends_at)]);
}

export type SaveResult = { ok: true; bookingNumber: string } | { ok: false; reason: "taken" };

/**
 * 손님 한 줄과 예약 한 줄(상태 '확정')을 저장하고 예약 번호를 돌려준다.
 * 빈 칸인지는 부르는 쪽(서버 액션)이 바로 앞에서 확인한다. 그사이 다른 분이 같은 칸을 저장해
 * 저장소 규칙이 거절하면 { ok: false, reason: "taken" }을 돌려준다.
 */
export async function saveBooking(input: {
  shop: Shop;
  /** 미용실은 서비스 번호, 연습실은 undefined */
  serviceId: string | undefined;
  date: string;
  start: number;
  minutes: number;
  name: string;
  phone: string;
}): Promise<SaveResult> {
  const supabase = getSupabase();

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .insert({ name: input.name, phone: input.phone })
    .select("id")
    .single<{ id: number }>();
  if (customerError) throw new Error(`손님 정보를 저장하지 못했어요: ${customerError.message}`);

  const startsAt = toAbsolute(input.date, input.start);
  for (let i = 0; i < NUMBER_TRIES; i++) {
    const bookingNumber = newBookingNumber();
    const { error } = await supabase.from("bookings").insert({
      booking_number: bookingNumber,
      shop_id: Number(input.shop.id),
      customer_id: customer.id,
      service_id: input.serviceId ? Number(input.serviceId) : null,
      starts_at: absoluteToInstant(startsAt),
      ends_at: absoluteToInstant(startsAt + input.minutes),
      status: "확정",
    });
    if (!error) return { ok: true, bookingNumber };
    // 23505 = 기본 키(예약 번호)가 겹침 → 새 번호로 다시
    if (error.code === "23505") continue;

    // 예약을 못 넣었으면 방금 넣은 손님 줄도 지운다 (예약 없는 손님 정보를 남기지 않는다).
    await supabase.from("customers").delete().eq("id", customer.id);
    // 23P01 = 확정 예약끼리 시간이 겹침 (저장소 규칙 bookings_no_overlap) → 이미 찬 시간
    if (error.code === "23P01") return { ok: false, reason: "taken" };
    throw new Error(`예약을 저장하지 못했어요: ${error.message}`);
  }
  await supabase.from("customers").delete().eq("id", customer.id);
  throw new Error("예약 번호를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
}

/** 내 예약 화면에 보여 줄 예약 하나 (화면에 그대로 찍을 글자로 만들어 둔다) */
export type MyBooking = {
  number: string;
  shopName: string;
  customerName: string;
  /** "11월 29일(일)" (영업일) */
  date: string;
  /** "10:00 ~ 10:30" */
  time: string;
  /** "서비스" 또는 "이용 시간" */
  whatLabel: string;
  /** "커트 (30분)" 또는 "1시간" */
  what: string;
  status: "확정" | "취소";
  /** 확정된 연습실 예약이고, 지금이 이용 당일 0시부터 이용이 끝나기 전 사이일 때만 */
  doorCode?: string;
  /** 확정된 연습실 예약인데 아직(또는 이제) 번호를 보여 주지 않는 때의 안내 */
  doorCodeNotice?: string;
  /** 바꾸기·취소 마감 안내용: "11월 28일(토) 자정" */
  cancelDeadline: string;
  /** 지금 취소할 수 있는지 (확정이고 마감 전) */
  canCancel: boolean;
  /** 지금 바꿀 수 있는지 (취소와 같은 마감) */
  canChange: boolean;
};

type MyBookingRow = {
  booking_number: string;
  shop_id: number;
  service_id: number | null;
  starts_at: string;
  ends_at: string;
  status: "확정" | "취소";
  customers: { name: string; phone: string } | null;
};

type Verified =
  | { kind: "verified"; row: MyBookingRow & { customers: { name: string; phone: string } }; shop: Shop }
  | { kind: "notFound" }
  /** 이 예약 번호로 너무 많이 시도해서 찾지 않았다. 두 번호가 맞는지, 예약이 있는지 모른다 */
  | { kind: "blocked" };

/**
 * 예약 번호와 휴대폰 번호가 둘 다 맞는 예약 줄과 그 가게. 하나라도 틀리면 notFound.
 * 어느 쪽이 틀렸는지는 알려 주지 않는다.
 *
 * 찾기, 바꾸기 선택지, 바꾸기, 취소가 모두 이 함수를 쓰므로 횟수도 합쳐서 센다.
 * 1. 모양이 맞으면 예약을 찾기 전에 시도를 먼저 저장한다. 없는 예약 번호도 똑같이 센다.
 * 2. 막혔으면 두 번호가 맞아도 찾지 않는다. 횟수를 확인하지 못하면 오류를 내고 찾지 않는다.
 * 3. 두 번호가 맞으면 이번 시도만 지운다. 틀렸거나 예약을 읽지 못했으면 시도를 남긴다.
 */
async function loadVerified(numberInput: string, phoneInput: string): Promise<Verified> {
  const number = normalizeBookingNumber(numberInput);
  if (!number || checkPhone(phoneInput)) return { kind: "notFound" };

  const lookup = await startLookup(number);
  if (lookup.kind === "blocked") return { kind: "blocked" };
  if (lookup.kind !== "started") throw new Error("횟수를 확인하지 못해 예약을 찾지 않았어요.");

  const { data, error } = await getSupabase()
    .from("bookings")
    .select("booking_number, shop_id, service_id, starts_at, ends_at, status, customers(name, phone)")
    .eq("booking_number", number)
    .overrideTypes<MyBookingRow[], { merge: false }>();
  if (error) throw new Error(`예약을 읽지 못했어요: ${error.message}`);
  const row = data[0];
  if (!row?.customers || phoneDigits(row.customers.phone) !== phoneDigits(phoneInput)) return { kind: "notFound" };
  // 두 번호가 맞았으므로, 마감이 지났는지 확인하거나 가게를 읽기 전에 지운다.
  await finishLookup(lookup.id);

  const shop = await getShop(String(row.shop_id));
  if (!shop) return { kind: "notFound" };
  return { kind: "verified", row: { ...row, customers: row.customers }, shop };
}

/**
 * 취소 마감(절대 분): 이용 전날 자정 = 화면에 보이는 '날짜'(영업일)의 0시.
 * 소리마루의 자정 넘은 칸(12월 4일 영업일의 5일 00:30)은 12월 3일 자정이 마감이다.
 */
function cancelDeadlineOf(shop: Shop, row: MyBookingRow): { absolute: number; label: string } {
  const { date } = businessDayOf(shop, instantToAbsolute(row.starts_at));
  return { absolute: toAbsolute(date, 0), label: `${formatDate(addDays(date, -1))} 자정` };
}

function nowAbsolute(): number {
  const now = nowInSeoul(new Date());
  return toAbsolute(now.date, now.minutes);
}

/**
 * 화면에 보여 줄 모양으로 바꾼다.
 * 출입 비밀번호는 확정된 연습실 예약이고 지금이 보여 주는 때(이용 당일 0시 ~ 이용 끝, F-12)일 때만
 * 저장소에서 읽는다. 그 전과 후에는 읽지도 돌려주지도 않고 안내 문구만 돌려준다.
 */
async function toMyBooking(row: MyBookingRow & { customers: { name: string } }, shop: Shop): Promise<MyBooking> {
  const startsAt = instantToAbsolute(row.starts_at);
  const minutes = instantToAbsolute(row.ends_at) - startsAt;
  const { date, start } = businessDayOf(shop, startsAt);
  const service = findService(shop, row.service_id);
  const deadline = cancelDeadlineOf(shop, row);

  let doorCode: string | undefined;
  let doorCodeNotice: string | undefined;
  if (row.status === "확정" && shop.lengthMode === "customer" && shop.hasDoorCode) {
    const shown = doorCodeWindow(shop, startsAt, startsAt + minutes);
    const now = nowAbsolute();
    if (now < shown.from) {
      doorCodeNotice = `출입 비밀번호는 ${formatDate(shown.fromDate)} 0시부터 여기에서 볼 수 있어요.`;
    } else if (now >= shown.until) {
      doorCodeNotice = "이용 시간이 끝나 출입 비밀번호는 더 보여 드리지 않아요.";
    } else {
      const { data: door, error: doorError } = await getSupabase()
        .from("shops")
        .select("door_code")
        .eq("id", row.shop_id)
        .single<{ door_code: string | null }>();
      if (doorError) throw new Error(`출입 비밀번호를 읽지 못했어요: ${doorError.message}`);
      doorCode = door.door_code ?? undefined;
    }
  }

  return {
    number: row.booking_number,
    shopName: shop.name,
    customerName: row.customers.name,
    date: formatDate(date),
    time: `${formatSlot(date, start)} ~ ${formatSlot(date, start + minutes)}`,
    whatLabel: shop.lengthMode === "service" ? "서비스" : "이용 시간",
    what: service ? `${service.name} (${formatDuration(minutes)})` : formatDuration(minutes),
    status: row.status,
    doorCode,
    doorCodeNotice,
    cancelDeadline: deadline.label,
    canCancel: beforeDeadline(shop, row),
    canChange: beforeDeadline(shop, row),
  };
}

/** 확정이고 마감(이용 전날 자정) 전인지. 바꾸기와 취소가 같은 마감을 쓴다. */
function beforeDeadline(shop: Shop, row: MyBookingRow): boolean {
  return row.status === "확정" && nowAbsolute() < cancelDeadlineOf(shop, row).absolute;
}

export type FindResult = { kind: "found"; booking: MyBooking } | { kind: "notFound" } | { kind: "blocked" };

/**
 * 예약 번호와 휴대폰 번호가 둘 다 맞는 예약 하나 (내 예약 보기, F-09).
 * - 둘 중 하나라도 틀리면 notFound. 어느 쪽이 틀렸는지는 알려 주지 않는다.
 * - 횟수를 다 썼으면 blocked. 예약이 있는지 확인하지 않는다.
 * - 돌려주는 값에 휴대폰 번호는 넣지 않는다.
 */
export async function findMyBooking(numberInput: string, phoneInput: string): Promise<FindResult> {
  const found = await loadVerified(numberInput, phoneInput);
  if (found.kind !== "verified") return found;
  return { kind: "found", booking: await toMyBooking(found.row, found.shop) };
}

export type CancelResult =
  | { kind: "cancelled"; booking: MyBooking }
  /** 이미 취소됐거나 마감이 지나 취소하지 않았다 (지금 상태를 함께 돌려준다) */
  | { kind: "notAllowed"; booking: MyBooking }
  | { kind: "notFound" }
  | { kind: "blocked" };

/**
 * 예약 취소 (F-11). 번호 두 개를 다시 확인하고, '확정'이고 마감(이용 전날 자정) 전일 때만
 * 상태를 '취소'로 바꾼다. 줄은 지우지 않는다. 취소된 예약은 빈 칸 계산과 겹침 규칙에서 빈 칸으로 본다.
 */
export async function cancelMyBooking(numberInput: string, phoneInput: string): Promise<CancelResult> {
  const found = await loadVerified(numberInput, phoneInput);
  if (found.kind !== "verified") return found;
  const { row, shop } = found;

  if (!beforeDeadline(shop, row)) {
    return { kind: "notAllowed", booking: await toMyBooking(row, shop) };
  }

  // status = '확정'인 줄만 바꾼다: 거의 동시에 두 번 눌러도 한 번만 바뀐다.
  const { data, error } = await getSupabase()
    .from("bookings")
    .update({ status: "취소", updated_at: new Date().toISOString() })
    .eq("booking_number", row.booking_number)
    .eq("status", "확정")
    .select("booking_number");
  if (error) throw new Error(`예약을 취소하지 못했어요: ${error.message}`);

  const updated = { ...row, status: "취소" as const };
  return data.length > 0
    ? { kind: "cancelled", booking: await toMyBooking(updated, shop) }
    : { kind: "notAllowed", booking: await toMyBooking(updated, shop) };
}

/** 지금 예약의 서비스(미용실) 또는 이용 시간(연습실) 선택지 번호 */
function currentOptionId(shop: Shop, row: MyBookingRow): string {
  if (shop.lengthMode === "service") return String(row.service_id);
  return String(instantToAbsolute(row.ends_at) - instantToAbsolute(row.starts_at));
}

/**
 * 예약 바꾸기에서 고를 수 있는 서비스(또는 이용 시간).
 * 지금 예약한 서비스는 사장님이 숨겼어도 넣는다. 그래야 같은 서비스로 시간을 바꿀 수 있고, 다른 서비스가 저절로 골라지지 않는다.
 */
function changeOptions(shop: Shop, row: MyBookingRow): BookingOption[] {
  const current = findService(shop, row.service_id);
  return current && !current.active ? [...shop.options, current] : shop.options;
}

/** 예약 바꾸기 칸에 보여 줄 선택지. 화면에 그대로 찍을 글자로 만들어 둔다. */
export type ChangeChoices = {
  /** "서비스" 또는 "이용 시간" */
  optionHeading: string;
  options: { id: string; label: string }[];
  optionId: string;
  /** 고른 것의 이름과 걸리는 시간. 저장할 때 함께 보내 그사이 바뀌었는지 확인한다 (optionSeen) */
  seen: string;
  days: { date: string; label: string; closed: boolean }[];
  date: string;
  /** 고른 서비스·날짜의 빈 칸 (지금 내 예약 칸은 비어 있는 것으로 본다) */
  slots: Slot[];
  /** 지금 예약과 같은 서비스·날짜면 지금 시작 칸 (처음부터 골라 둔다) */
  currentStart?: number;
};

export type ChoicesResult =
  | { kind: "ok"; choices: ChangeChoices }
  /** 두 번호가 틀렸거나, 바꿀 수 없는 예약이거나, 고를 날짜가 없다 */
  | { kind: "unavailable" }
  | { kind: "blocked" };

/**
 * 예약 바꾸기 선택지 (F-10). 두 번호가 맞고 바꿀 수 있는 예약(확정, 마감 전)일 때만 돌려준다.
 * optionId·date가 없거나 맞지 않으면 지금 예약의 서비스·날짜를 쓴다.
 */
export async function getChangeChoices(
  numberInput: string,
  phoneInput: string,
  optionId?: string,
  dateInput?: string,
): Promise<ChoicesResult> {
  const found = await loadVerified(numberInput, phoneInput);
  if (found.kind === "blocked") return found;
  if (found.kind !== "verified" || !beforeDeadline(found.shop, found.row)) return { kind: "unavailable" };
  const { row, shop } = found;

  const now = nowInSeoul(new Date());
  const current = businessDayOf(shop, instantToAbsolute(row.starts_at));
  const currentOption = currentOptionId(shop, row);
  const options = changeOptions(shop, row);
  const option =
    options.find((o) => o.id === optionId) ?? options.find((o) => o.id === currentOption) ?? options[0];

  const days = bookingDays(shop, now);
  const openDays = days.filter((d) => !isClosed(shop, d));
  const date =
    dateInput && openDays.includes(dateInput)
      ? dateInput
      : openDays.includes(current.date)
        ? current.date
        : openDays[0];
  if (!date) return { kind: "unavailable" }; // 예약 받는 기간 내내 쉬는 날이면 고를 날짜가 없다

  const taken = await getTakenRanges(shop, date, row.booking_number);
  const choices: ChangeChoices = {
    optionHeading: shop.lengthMode === "service" ? "서비스" : "이용 시간",
    options: options.map((o) => ({
      id: o.id,
      label: shop.lengthMode === "service" ? `${o.name} · ${formatDuration(o.minutes)}` : o.name,
    })),
    optionId: option.id,
    seen: optionSeen(option),
    days: days.map((d, i) => ({
      date: d,
      // 첫 날과 매달 1일에는 달을 붙인다 (예약 화면과 같다)
      label: formatShortDate(d, { withMonth: i === 0 || d.endsWith("-01") }),
      closed: isClosed(shop, d),
    })),
    date,
    slots: getAvailableSlots(shop, option.minutes, date, now, taken),
    currentStart: option.id === currentOption && date === current.date ? current.start : undefined,
  };
  return { kind: "ok", choices };
}

export type ChangeResult =
  | { kind: "changed" | "unchanged" | "taken" | "optionChanged" | "invalid" | "notAllowed"; booking: MyBooking }
  | { kind: "notFound" }
  | { kind: "blocked" };

/**
 * 예약 바꾸기 저장 (F-10). 두 번호, 확정·마감 전(바꾸기 전 예약 기준), 새 날짜가 예약 받는 기간 안인지,
 * 새 칸이 비었는지(지금 내 예약 칸은 비어 있는 것으로 본다)를 다시 확인하고 시간·서비스를 바꾼다.
 * seen(손님이 본 이름과 걸리는 시간)이 지금 값과 다르면 저장하지 않는다(optionChanged).
 * 예약 번호는 그대로다. 그사이 다른 분이 그 칸을 저장했으면 저장소 규칙이 거절한다(23P01 → taken).
 */
export async function changeMyBooking(
  numberInput: string,
  phoneInput: string,
  optionId: string,
  seen: string,
  date: string,
  start: number,
): Promise<ChangeResult> {
  const found = await loadVerified(numberInput, phoneInput);
  if (found.kind !== "verified") return found;
  const { row, shop } = found;
  const view = () => toMyBooking(row, shop);

  if (!beforeDeadline(shop, row)) return { kind: "notAllowed", booking: await view() };

  const now = nowInSeoul(new Date());
  const option = changeOptions(shop, row).find((o) => o.id === optionId);
  if (!option || !isValidDate(date) || !bookingDays(shop, now).includes(date) || !Number.isInteger(start)) {
    return { kind: "invalid", booking: await view() };
  }
  if (seen !== optionSeen(option)) return { kind: "optionChanged", booking: await view() };

  const current = businessDayOf(shop, instantToAbsolute(row.starts_at));
  if (option.id === currentOptionId(shop, row) && date === current.date && start === current.start) {
    return { kind: "unchanged", booking: await view() };
  }

  const taken = await getTakenRanges(shop, date, row.booking_number);
  if (!getAvailableSlots(shop, option.minutes, date, now, taken).some((s) => s.start === start)) {
    return { kind: "taken", booking: await view() };
  }

  const startsAt = toAbsolute(date, start);
  const changes = {
    starts_at: absoluteToInstant(startsAt),
    ends_at: absoluteToInstant(startsAt + option.minutes),
    service_id: shop.lengthMode === "service" ? Number(option.id) : null,
  };
  // status = '확정'인 줄만 바꾼다: 그사이 취소됐으면 아무 줄도 바뀌지 않는다.
  const { data, error } = await getSupabase()
    .from("bookings")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("booking_number", row.booking_number)
    .eq("status", "확정")
    .select("booking_number");
  // 23P01 = 바꾼 시간이 다른 확정 예약과 겹침 (저장소 규칙 bookings_no_overlap)
  if (error?.code === "23P01") return { kind: "taken", booking: await view() };
  if (error) throw new Error(`예약을 바꾸지 못했어요: ${error.message}`);
  if (data.length === 0) return { kind: "notAllowed", booking: await view() };

  return { kind: "changed", booking: await toMyBooking({ ...row, ...changes }, shop) };
}
