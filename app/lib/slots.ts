// 날짜 계산과 빈 30분 칸 계산.
// 날짜는 "YYYY-MM-DD" 글자로 다루고, 오늘 날짜와 지금 시각은 늘 Asia/Seoul 기준으로 구한다.
//
// 시각을 비교할 때는 "한국 시간 1970-01-01 0시부터 몇 분"(절대 분)으로 바꿔 쓴다.
// 예약은 이 절대 분의 [시작, 끝) 구간(Range)으로 다룬다. 끝 시각은 포함하지 않는다.

import type { DayHours, Weekday } from "./mock-data";

/** 빈 칸 계산에 필요한 가게 정보 (Supabase에서 읽은 가게도, 가짜 가게도 이 모양이면 된다) */
type ShopHours = { name: string; hours: Record<Weekday, DayHours> };

/** 예약이 차지하는 [시작, 끝) 절대 분 */
export type Range = [number, number];

export const SLOT_MINUTES = 30;
/** 오늘부터 며칠 뒤까지 날짜를 보여 주고 예약을 받을지 (예약 받는 기간은 아직 미정이라 임시로 14일) */
export const BOOKING_DAYS = 14;
const DAY = 24 * 60;
/** 한국 시간은 UTC보다 9시간 빠르다 (서머타임 없음). 저장소의 timestamptz와 절대 분을 바꿀 때 쓴다. */
const SEOUL_OFFSET_MINUTES = 9 * 60;
const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** "2026-11-28" → 1970-01-01부터 며칠째인지 (달력 계산용, 시간대와 무관) */
function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function fromDayNumber(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

export function isValidDate(date: string | undefined): date is string {
  return !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && fromDayNumber(dayNumber(date)) === date;
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days);
}

export function weekdayOf(date: string): Weekday {
  return new Date(dayNumber(date) * 86_400_000).getUTCDay() as Weekday;
}

/** 지금 한국 날짜와 그날 0시부터 지난 분 */
export function nowInSeoul(now: Date): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** "2026-11-28" → "11월 28일(토)" */
export function formatDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일(${WEEKDAY_NAMES[weekdayOf(date)]})`;
}

/**
 * "2026-11-28" → "28일(토)".
 * withMonth가 true면 "11월 28일(토)"처럼 달도 붙인다 (날짜 목록의 첫 날, 달이 바뀌는 날에 쓴다).
 */
export function formatShortDate(date: string, { withMonth = false } = {}): string {
  if (withMonth) return formatDate(date);
  const d = Number(date.slice(8, 10));
  return `${d}일(${WEEKDAY_NAMES[weekdayOf(date)]})`;
}

/** 0시부터 분 → "HH:MM" (자정을 넘은 값은 다음 날 시각으로) */
export function formatClock(minutes: number): string {
  const m = ((minutes % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * 영업일과 시작 분으로 칸 이름을 만든다.
 * 자정 전: "21:30", 자정 넘은 칸: "28일(토) 00:30"처럼 실제 날짜를 붙인다.
 * 자정을 넘으며 달이 바뀌면 "12월 1일(화) 00:30"처럼 달도 붙인다.
 */
export function formatSlot(date: string, minutes: number): string {
  if (minutes < DAY) return formatClock(minutes);
  const actual = addDays(date, Math.floor(minutes / DAY));
  const withMonth = actual.slice(0, 7) !== date.slice(0, 7);
  return `${formatShortDate(actual, { withMonth })} ${formatClock(minutes)}`;
}

/** 요일 순서(월~일)로 영업시간 안내 글 */
export function describeHours(shop: ShopHours): { day: string; text: string }[] {
  const order: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
  return order.map((wd) => {
    const h = shop.hours[wd];
    if (h.closed) return { day: WEEKDAY_NAMES[wd], text: "쉬는 날" };
    const close = h.close >= DAY ? `다음 날 ${formatClock(h.close)}` : formatClock(h.close);
    return { day: WEEKDAY_NAMES[wd], text: `${formatClock(h.open)}~${close}` };
  });
}

/** 영업일과 그날 0시부터 분 → 절대 분 */
export function toAbsolute(date: string, minutes: number): number {
  return dayNumber(date) * DAY + minutes;
}

/** 저장소의 일시("2026-11-29T01:00:00+00:00") → 절대 분 */
export function instantToAbsolute(instant: string): number {
  return Math.round(Date.parse(instant) / 60_000) + SEOUL_OFFSET_MINUTES;
}

/** 절대 분 → 저장소에 넣을 일시 (UTC ISO 글자) */
export function absoluteToInstant(absolute: number): string {
  return new Date((absolute - SEOUL_OFFSET_MINUTES) * 60_000).toISOString();
}

/**
 * 저장된 예약의 시작 절대 분 → 영업일과 그 영업일 0시부터 분.
 * 소리마루처럼 자정을 넘겨 여는 가게에서 새벽 00:30 시작은 전날 영업일의 24:30으로 본다.
 */
export function businessDayOf(shop: ShopHours, absolute: number): { date: string; start: number } {
  const date = fromDayNumber(Math.floor(absolute / DAY));
  const minutes = absolute - dayNumber(date) * DAY;
  const prev = addDays(date, -1);
  const prevHours = shop.hours[weekdayOf(prev)];
  if (!prevHours.closed && prevHours.close > DAY && minutes + DAY < prevHours.close) {
    return { date: prev, start: minutes + DAY };
  }
  return { date, start: minutes };
}

/**
 * 영업시간을 before에서 after로 바꾸면 맞지 않게 되는 예약 (F-03, F-04). 아직 끝나지 않은 예약만 본다.
 * - 예약에 적힌 날짜(영업일)가 달라지는 예약. 날짜가 달라지면 취소 마감과 출입 비밀번호를 보여 주는 때도 달라진다.
 * - 쉬는 날이 되거나, 여는 시각보다 먼저 시작하거나, 닫는 시각보다 늦게 끝나는 예약
 * bookings에는 확정된 예약만 넣는다. now는 지금의 절대 분이다.
 */
export function findHoursConflicts(
  before: ShopHours,
  after: ShopHours,
  bookings: Range[],
  now: number,
): Range[] {
  return bookings.filter(([startsAt, endsAt]) => {
    if (endsAt <= now) return false;
    const { date, start } = businessDayOf(before, startsAt);
    if (businessDayOf(after, startsAt).date !== date) return true;
    const hours = after.hours[weekdayOf(date)];
    return hours.closed || start < hours.open || start + (endsAt - startsAt) > hours.close;
  });
}

/**
 * 출입 비밀번호를 보여 주는 [from, until) 절대 분 (F-12).
 * - 시작: 예약에 적힌 날짜(영업일)의 0시. 바꾸기·취소 마감(이용 전날 자정)과 같은 시각이라, 번호를 본 뒤에는 취소할 수 없다.
 * - 끝: 이용이 끝나는 시각 (끝 시각은 포함하지 않는다).
 * 소리마루의 12월 4일 영업일 새벽 예약(5일 00:30~01:30)은 12월 4일 0시부터 5일 01:30 전까지다.
 */
export function doorCodeWindow(
  shop: ShopHours,
  startsAt: number,
  endsAt: number,
): { from: number; until: number; fromDate: string } {
  const { date } = businessDayOf(shop, startsAt);
  return { from: toAbsolute(date, 0), until: endsAt, fromDate: date };
}

/**
 * 예약 화면에 보여 줄 날짜들 (예약을 받는 날짜).
 * 자정을 넘겨 여는 가게는, 새벽(예: 00:30)에 아직 전날 영업 중이므로 전날부터 보여 준다.
 */
export function bookingDays(shop: ShopHours, now: { date: string; minutes: number }): string[] {
  const yesterday = addDays(now.date, -1);
  const yesterdayHours = shop.hours[weekdayOf(yesterday)];
  const stillYesterday = !yesterdayHours.closed && yesterdayHours.close > DAY + now.minutes;
  const firstDay = stillYesterday ? yesterday : now.date;
  return Array.from({ length: BOOKING_DAYS }, (_, i) => addDays(firstDay, i));
}

export function isClosed(shop: ShopHours, date: string): boolean {
  return shop.hours[weekdayOf(date)].closed;
}

export type Slot = {
  /** 영업일 0시부터 분 */
  start: number;
  label: string;
  /** 자정을 넘은 칸인지 */
  nextDay: boolean;
};

/**
 * 고른 날짜(영업일)에 예약할 수 있는 30분 칸.
 * - 쉬는 날이면 빈 목록
 * - 닫는 시각 안에 끝나는 칸만
 * - taken(확정된 다른 예약 구간)과 겹치는 칸은 뺀다. 취소된 예약은 taken에 넣지 않는다.
 * - 이미 지난 칸은 뺀다
 *
 * taken은 부르는 쪽이 넘긴다: 저장된 확정 예약(lib/bookings.ts의 getTakenRanges).
 */
export function getAvailableSlots(
  shop: ShopHours,
  minutes: number,
  date: string,
  now: { date: string; minutes: number },
  taken: Range[],
): Slot[] {
  const hours = shop.hours[weekdayOf(date)];
  if (hours.closed) return [];

  const base = toAbsolute(date, 0);
  const nowAbs = toAbsolute(now.date, now.minutes);

  const slots: Slot[] = [];
  for (let start = hours.open; start + minutes <= hours.close; start += SLOT_MINUTES) {
    const s = base + start;
    const e = s + minutes;
    if (s <= nowAbs) continue;
    if (taken.some(([ts, te]) => s < te && ts < e)) continue;
    slots.push({ start, label: formatSlot(date, start), nextDay: start >= DAY });
  }
  return slots;
}

/**
 * 시작 시각 칸을 나눠 보여 줄 시간대와 머리말 (16장). 칸의 시작 시각(영업일 0시부터 분)으로 나눈다.
 * 자정을 넘은 칸(nextDay)은 시각이 작아도 모두 '밤'에 넣는다.
 * 오전·오후는 말로 찾기의 시간대(lib/text-search-rules.ts의 TIME_BANDS)와 범위가 같다.
 * '저녁'은 22시까지라서 말로 찾기의 '저녁'(18~24시)보다 짧다. 22시부터는 '밤'이다.
 */
export const SLOT_PERIODS = [
  { name: "오전", hint: "12시 전", until: 12 * 60 },
  { name: "오후", hint: "12시~18시", until: 18 * 60 },
  { name: "저녁", hint: "18시~22시", until: 22 * 60 },
  { name: "밤", hint: "22시부터, 자정 넘는 칸 포함", until: Infinity },
] as const;

export type SlotPeriod = (typeof SLOT_PERIODS)[number];

/** 칸을 시간대별로 나눈다. 칸이 없는 시간대는 빼고, 칸의 차례는 그대로 둔다. */
export function groupSlotsByPeriod(slots: Slot[]): { period: SlotPeriod; slots: Slot[] }[] {
  const groups = SLOT_PERIODS.map((period) => ({ period, slots: [] as Slot[] }));
  for (const slot of slots) {
    const index = slot.nextDay ? SLOT_PERIODS.length - 1 : SLOT_PERIODS.findIndex((p) => slot.start < p.until);
    groups[index].slots.push(slot);
  }
  return groups.filter((group) => group.slots.length > 0);
}

/**
 * 고른 칸이 끝나는 시각 (고른 시간 줄에 쓴다, 16장).
 * 자정 전에 시작해 자정이나 그 뒤에 끝나면 "다음 날 00:30"처럼 '다음 날'을 붙인다.
 * 자정을 넘어 시작한 칸은 칸 글자("5일(토) 00:30")에 실제 날짜가 있으므로 시각만 쓴다.
 */
export function formatSlotEnd(start: number, minutes: number): string {
  const end = start + minutes;
  return start < DAY && end >= DAY ? `다음 날 ${formatClock(end)}` : formatClock(end);
}

// ---- 말로 예약 찾기 (F-15) ----
// 문장에서 찾은 날짜는 달력 날짜다. 예약 화면의 날짜(영업일)는 아래 함수로 계산한다.

/** 하루 안의 시간대 [from, to) (0시부터 분). lib/text-search-rules.ts의 TIME_BANDS */
type ClockRange = { from: number; to: number };

/** 올해가 아니면 연도도 붙인다: "12월 12일(토)", "2027년 1월 5일(화)" */
export function formatDateWithYear(date: string, today: string): string {
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? formatDate(date) : `${Number(year)}년 ${formatDate(date)}`;
}

/**
 * 달력 날짜의 시간대에 문을 여는 영업일들 (전날, 그날 순서).
 * 소리마루의 12월 5일 새벽은 12월 4일 영업일이다.
 * 05:00~다음 날 02:00에 여는 가게면 새벽이 두 영업일에 걸치므로 둘 다 돌려준다. 열지 않으면 빈 목록.
 */
export function businessDaysIn(shop: ShopHours, date: string, band: ClockRange): string[] {
  const from = toAbsolute(date, band.from);
  const to = toAbsolute(date, band.to);
  return [addDays(date, -1), date].filter((day) => {
    const hours = shop.hours[weekdayOf(day)];
    return !hours.closed && toAbsolute(day, hours.open) < to && from < toAbsolute(day, hours.close);
  });
}

/** 영업일의 칸 가운데, 실제 시작이 달력 날짜(date)의 시간대에 들어가는 칸 */
export function slotsOnDate(slots: Slot[], businessDay: string, date: string, band: ClockRange): Slot[] {
  const from = toAbsolute(date, band.from);
  const to = toAbsolute(date, band.to);
  return slots.filter((slot) => {
    const start = toAbsolute(businessDay, slot.start);
    return from <= start && start < to;
  });
}

/** 영업일의 칸 가운데, 시작 시각이 시간대에 들어가는 칸 (손님이 날짜 버튼으로 고른 영업일에 쓴다) */
export function slotsInBand(slots: Slot[], band: ClockRange): Slot[] {
  return slots.filter((slot) => band.from <= slot.start % DAY && slot.start % DAY < band.to);
}

/** 영업시간만 보고 만든 모든 칸. 예약된 칸과 지난 칸도 들어 있다 (빈 시간이 없는 까닭을 알아볼 때 쓴다) */
export function allSlots(shop: ShopHours, minutes: number, date: string): Slot[] {
  return getAvailableSlots(shop, minutes, date, { date: "1970-01-01", minutes: 0 }, []);
}

/** 문장에서 찾은 날짜를 예약할 수 없는 까닭: 지남 / 예약 받는 기간보다 뒤 / 쉬는 날 / 그 시간대에 열지 않음 */
export type DateProblem = "past" | "tooFar" | "closed" | "notOpen";

/**
 * 문장에서 찾은 달력 날짜(와 시간대)를 예약할 수 있는지 영업일로 확인한다. 할 수 있으면 undefined.
 * 시간대가 없으면 찾은 날짜를 영업일로 본다. days는 예약을 받는 날짜들(bookingDays)이다.
 */
export function findDateProblem(
  shop: ShopHours,
  date: string,
  band: ClockRange | undefined,
  days: string[],
  now: { date: string; minutes: number },
): DateProblem | undefined {
  const open = band ? businessDaysIn(shop, date, band) : [];
  const businessDays = open.length > 0 ? open : [date];

  if (band && toAbsolute(date, band.to) <= toAbsolute(now.date, now.minutes)) return "past";
  if (businessDays.every((day) => day < days[0])) return "past";
  if (businessDays.every((day) => day > days[days.length - 1])) return "tooFar";
  if (open.length === 0 && isClosed(shop, date)) return "closed";
  if (band && open.length === 0) return "notOpen";
  return undefined;
}

/**
 * 이 날짜의 새벽이 전날 영업일에 들어 있고 전날을 예약할 수 있으면 전날을 돌려준다.
 * "5일(토) 새벽은 4일(금) 버튼에 있어요" 안내에 쓴다.
 */
export function dawnButtonDay(shop: ShopHours, date: string, days: string[]): string | undefined {
  const previous = addDays(date, -1);
  const hours = shop.hours[weekdayOf(previous)];
  return !hours.closed && hours.close > DAY && days.includes(previous) ? previous : undefined;
}
