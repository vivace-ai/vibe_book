// 가게 설정의 글자 수, 서비스, 영업시간, 출입 비밀번호 규칙 (F-01~F-04, F-14).
// 브라우저(components/shop-info-form.tsx, service-forms.tsx, business-hours-form.tsx, door-code-form.tsx)와 서버(lib/owner-settings.ts)가 같은 규칙을 쓴다.
// 브라우저 검사는 안내용이고, 저장할지는 늘 서버 검사로 정한다.
// 저장소에도 글자 수, 시간, 번호 모양, 같은 이름, 하루의 영업시간 규칙이 있다
// (20261130225000_owner_edit_shop.sql, 20261130235500_owner_edit_services.sql, 20261201003500_owner_edit_hours.sql).
// 한쪽을 바꾸면 다른 쪽도 바꾼다. 요일끼리 겹치는지와 하루 이상 여는지는 저장소가 검사하지 않는다.

import type { DayHours, Weekday } from "./mock-data";
import { formatClock } from "./slots";

export const SHOP_NAME_MAX = 30;
export const SHOP_KIND_MAX = 20;
export const SHOP_INTRO_MAX = 200;
export const DOOR_CODE_MIN = 4;
export const DOOR_CODE_MAX = 8;

export type ShopInfo = { name: string; kind: string; intro: string };

/** 앞뒤 빈칸을 없애고, 이어진 빈칸과 줄바꿈은 빈칸 하나로 바꾼다. */
function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function cleanShopInfo(info: ShopInfo): ShopInfo {
  return { name: cleanText(info.name), kind: cleanText(info.kind), intro: cleanText(info.intro) };
}

const lengthOf = (value: string) => [...value].length;

/** 틀린 칸의 안내 문구. 모두 맞으면 빈 객체. 소개 글은 비워 둘 수 있다. */
export function checkShopInfo(info: ShopInfo): Partial<Record<keyof ShopInfo, string>> {
  const { name, kind, intro } = cleanShopInfo(info);
  const errors: Partial<Record<keyof ShopInfo, string>> = {};

  if (name === "") errors.name = "가게 이름을 적어 주세요.";
  else if (lengthOf(name) > SHOP_NAME_MAX) errors.name = `가게 이름은 ${SHOP_NAME_MAX}자까지 적을 수 있어요.`;

  if (kind === "") errors.kind = "가게 종류를 적어 주세요.";
  else if (lengthOf(kind) > SHOP_KIND_MAX) errors.kind = `가게 종류는 ${SHOP_KIND_MAX}자까지 적을 수 있어요.`;

  if (lengthOf(intro) > SHOP_INTRO_MAX) errors.intro = `소개 글은 ${SHOP_INTRO_MAX}자까지 적을 수 있어요.`;

  return errors;
}

/** 틀렸으면 어느 칸이 왜 틀렸는지, 맞으면 undefined. 안내 문구에 번호를 넣지 않는다. */
export function checkDoorCode(
  code: string,
  again: string,
): { field: "code" | "again"; message: string } | undefined {
  if (code === "") return { field: "code", message: "새 출입 비밀번호를 적어 주세요." };
  if (!/^[0-9]+$/.test(code) || code.length < DOOR_CODE_MIN || code.length > DOOR_CODE_MAX) {
    return {
      field: "code",
      message: `출입 비밀번호는 숫자 ${DOOR_CODE_MIN}~${DOOR_CODE_MAX}자리로 적어 주세요.`,
    };
  }
  if (code !== again) return { field: "again", message: "두 번호가 달라요. 같은 번호를 한 번 더 적어 주세요." };
  return undefined;
}

export const SERVICE_NAME_MAX = 20;
const SERVICE_MINUTES_STEP = 30;
const SERVICE_MINUTES_MAX = 480;

/** 고를 수 있는 걸리는 시간: 30분부터 8시간까지 30분 단위 */
export const SERVICE_MINUTES = Array.from(
  { length: SERVICE_MINUTES_MAX / SERVICE_MINUTES_STEP },
  (_, i) => (i + 1) * SERVICE_MINUTES_STEP,
);

export type ServiceInput = { name: string; minutes: number };
/** 규칙을 확인할 때 쓰는, 가게에 있는 서비스 (숨긴 서비스 포함) */
type ExistingService = { id: string; name: string; active: boolean };

export function cleanServiceName(name: string): string {
  return cleanText(name);
}

/**
 * 틀린 칸의 안내 문구. 모두 맞으면 빈 객체.
 * services는 이 가게의 서비스 전부(숨긴 서비스 포함), editingId는 고치는 서비스의 번호(새로 더할 때는 없음).
 */
export function checkService(
  input: ServiceInput,
  services: ExistingService[],
  editingId?: string,
): Partial<Record<keyof ServiceInput, string>> {
  const errors: Partial<Record<keyof ServiceInput, string>> = {};
  const name = cleanServiceName(input.name);
  const same = services.find((service) => service.id !== editingId && service.name === name);

  if (name === "") errors.name = "서비스 이름을 적어 주세요.";
  else if (lengthOf(name) > SERVICE_NAME_MAX) {
    errors.name = `서비스 이름은 ${SERVICE_NAME_MAX}자까지 적을 수 있어요.`;
  } else if (same) errors.name = sameNameMessage(same.active);

  if (!SERVICE_MINUTES.includes(input.minutes)) errors.minutes = "걸리는 시간을 목록에서 골라 주세요.";

  return errors;
}

function sameNameMessage(active: boolean): string {
  return active
    ? "같은 이름의 서비스가 있어요. 다른 이름을 적어 주세요."
    : "예약을 그만 받는 서비스에 같은 이름이 있어요. 그 서비스의 '다시 받기'를 누르거나 다른 이름을 적어 주세요.";
}

/** 이 서비스가 예약을 받는 마지막 서비스인지. 마지막 서비스는 예약을 그만 받을 수 없다. */
export function isLastActiveService(services: ExistingService[], id: string): boolean {
  const active = services.filter((service) => service.active);
  return active.length === 1 && active[0].id === id;
}

const DAY = 24 * 60;
const HOURS_STEP = 30;

export type WeekHours = Record<Weekday, DayHours>;

/** 화면에 보여 줄 차례 (월요일부터) */
export const WEEKDAYS: { weekday: Weekday; name: string }[] = [
  { weekday: 1, name: "월요일" },
  { weekday: 2, name: "화요일" },
  { weekday: 3, name: "수요일" },
  { weekday: 4, name: "목요일" },
  { weekday: 5, name: "금요일" },
  { weekday: 6, name: "토요일" },
  { weekday: 0, name: "일요일" },
];

const weekdayName = (weekday: Weekday) => WEEKDAYS.find((day) => day.weekday === weekday)!.name;

/** 고를 수 있는 여는 시각 (0시부터 분): 00:00~23:30 */
export const OPEN_TIMES = Array.from({ length: DAY / HOURS_STEP }, (_, i) => i * HOURS_STEP);

/** 이 시각에 열 때 고를 수 있는 닫는 시각: 30분 뒤부터 24시간 뒤까지. 1440(24:00)부터는 다음 날이다. */
export function closeTimesFor(open: number): number[] {
  return Array.from({ length: DAY / HOURS_STEP }, (_, i) => open + (i + 1) * HOURS_STEP);
}

export function formatCloseTime(close: number): string {
  return close >= DAY ? `다음 날 ${formatClock(close)}` : formatClock(close);
}

/**
 * 일곱 요일의 영업시간을 검사한다.
 * days: 고쳐야 하는 요일과 안내 문구, week: 일주일 전체의 안내 문구. 모두 맞으면 undefined.
 */
export function checkWeekHours(
  hours: WeekHours,
): { days: Partial<Record<Weekday, string>>; week?: string } | undefined {
  const days: Partial<Record<Weekday, string>> = {};

  for (const { weekday } of WEEKDAYS) {
    const day = hours[weekday];
    if (day.closed) continue;
    if (!OPEN_TIMES.includes(day.open)) days[weekday] = "여는 시각을 골라 주세요.";
    else if (!closeTimesFor(day.open).includes(day.close)) days[weekday] = "닫는 시각을 골라 주세요.";
  }

  // 앞 요일이 다음 날까지 열면, 그 영업이 끝난 뒤에 다음 요일을 시작해야 한다.
  // 겹치면 같은 시각이 두 날짜에 나온다. 일요일 다음은 월요일, 토요일 다음은 일요일이다.
  if (Object.keys(days).length === 0) {
    for (const { weekday, name } of WEEKDAYS) {
      const day = hours[weekday];
      const nextWeekday = ((weekday + 1) % 7) as Weekday;
      const next = hours[nextWeekday];
      if (day.closed || next.closed || day.close - DAY <= next.open) continue;
      days[nextWeekday] =
        `${name} 영업이 ${weekdayName(nextWeekday)} ${formatClock(day.close)}에 끝나서 시간이 겹쳐요. ` +
        `${name} 닫는 시각이나 ${weekdayName(nextWeekday)} 여는 시각을 바꿔 주세요.`;
    }
  }

  const week = WEEKDAYS.every(({ weekday }) => hours[weekday].closed)
    ? "일주일에 하루 이상은 열어야 해요."
    : undefined;

  return week || Object.keys(days).length > 0 ? { days, week } : undefined;
}

/**
 * 사장님이 고치기 시작할 때 본 영업시간. 화면이 함께 보내고, 서버가 저장하기 전에 지금 값과 비교한다.
 * 그사이 다른 탭에서 바꿨으면, 먼저 바꾼 내용을 덮어쓰지 않는다.
 */
export function hoursSeen(hours: WeekHours): string {
  return WEEKDAYS.map(({ weekday }) => {
    const day = hours[weekday];
    return `${weekday}:${day.closed ? "closed" : `${day.open}-${day.close}`}`;
  }).join(",");
}
