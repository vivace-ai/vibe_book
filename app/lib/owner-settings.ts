// 사장님이 바꾼 가게 설정을 저장한다 (F-01~F-04, F-14). 서버에서만 쓴다.
//
// - 먼저 로그인한 사장님과 맡은 가게를 확인하고(getOwnerState), 그 가게만 바꾼다.
//   가게 번호는 주소나 입력값에서 받지 않는다. 화면에서 받은 서비스 번호는 이 가게의 서비스일 때만 쓴다.
// - 로그인한 사장님의 권한(공개 키 + 로그인 쿠키)으로 저장해서 RLS가 한 번 더 막는다. 비밀 키로 저장하지 않는다.
// - 출입 비밀번호는 읽을 권한이 없다. 저장한 뒤에는 가게 번호만 돌려받아 실제로 바뀌었는지 확인한다.
// - 영업시간을 바꿀 때는 이미 받은 예약을 확인한다. 예약의 날짜와 시간만 읽고, 손님 정보는 읽지 않는다.
// - 출입 비밀번호를 로그에 찍거나 돌려주지 않는다. 오류가 나면 오류 코드만 로그에 남긴다.

import "server-only";
import { getOwnerState } from "./owner";
import {
  checkDoorCode,
  checkService,
  checkShopInfo,
  checkWeekHours,
  cleanServiceName,
  cleanShopInfo,
  hoursSeen,
  isLastActiveService,
  WEEKDAYS,
  type ServiceInput,
  type ShopInfo,
  type WeekHours,
} from "./shop-rules";
import { findService, type Shop } from "./shops";
import {
  businessDayOf,
  findHoursConflicts,
  formatClock,
  formatDate,
  formatSlot,
  instantToAbsolute,
  nowInSeoul,
  toAbsolute,
  type Range,
} from "./slots";
import { getAuthSupabase } from "./supabase-auth";

/** bookings: 새 영업시간과 맞지 않는 예약의 날짜와 시간 (손님 정보는 넣지 않는다) */
export type SaveSettingsResult =
  /** warning: 저장은 했지만 사장님이 확인해야 할 일 */
  | { ok: true; warning?: string; bookings?: string[] }
  | { ok: false; error: string; bookings?: string[] };

const fail = (error: string): SaveSettingsResult => ({ ok: false, error });
const TRY_LATER = "저장하지 못했어요. 잠시 뒤 다시 해 주세요.";

/** 로그인한 사장님의 가게. 확인하지 못했으면 화면에 보여 줄 안내 */
async function requireShop() {
  const state = await getOwnerState();
  switch (state.kind) {
    case "owner":
      return { shop: state.shop };
    case "signedOut":
      return { error: "로그인이 끝났어요. 다시 로그인한 뒤 저장해 주세요." };
    case "unlinked":
      return { error: "연결된 가게가 없어 저장할 수 없어요." };
    case "error":
      return { error: TRY_LATER };
  }
}

async function updateShop(
  shopId: string,
  values: ShopInfo | { door_code: string },
): Promise<SaveSettingsResult> {
  const supabase = await getAuthSupabase();
  const { data, error } = await supabase
    .from("shops")
    .update(values)
    .eq("id", Number(shopId))
    .select("id");
  return toResult(data, error);
}

function toResult(data: unknown[] | null, error: { code: string } | null): SaveSettingsResult {
  if (error) {
    // 23505 = 한 가게에 같은 이름의 서비스 (저장소 규칙 services_shop_name_unique).
    // 서버가 먼저 확인하지만, 거의 동시에 같은 이름을 저장하면 저장소가 막는다.
    if (error.code === "23505") return fail("같은 이름의 서비스가 있어요. 화면을 새로 고쳐 확인해 주세요.");
    console.error("가게 설정을 저장하지 못했어요:", error.code);
    return fail(TRY_LATER);
  }
  // 정책이 막으면 오류 없이 0줄이 바뀐다. 한 줄이 바뀌었을 때만 저장했다고 알린다.
  if (data?.length !== 1) {
    console.error("가게 설정을 저장하지 못했어요: 바뀐 줄", data?.length ?? 0);
    return fail(TRY_LATER);
  }
  return { ok: true };
}

/** 가게 이름, 종류, 소개 글을 바꾼다 (F-01). 예약 길이 방식은 바꾸지 않는다. */
export async function updateShopInfo(input: ShopInfo): Promise<SaveSettingsResult> {
  const owner = await requireShop();
  if (!owner.shop) return fail(owner.error);

  const wrong = Object.values(checkShopInfo(input))[0];
  if (wrong) return fail(wrong);

  // 저장할 칸을 하나씩 적어, 다른 값이 섞여 들어오지 않게 한다.
  const { name, kind, intro } = cleanShopInfo(input);
  return updateShop(owner.shop.id, { name, kind, intro });
}

/** 연습실의 출입 비밀번호를 새 번호로 바꾼다 (F-14). 비워 둘 수는 없다. */
export async function updateDoorCode(code: string, again: string): Promise<SaveSettingsResult> {
  const owner = await requireShop();
  if (!owner.shop) return fail(owner.error);
  if (owner.shop.lengthMode !== "customer") return fail("이 가게는 출입 비밀번호를 쓰지 않아요.");

  const wrong = checkDoorCode(code, again);
  if (wrong) return fail(wrong.message);

  return updateShop(owner.shop.id, { door_code: code });
}

/** 로그인한 사장님의 미용실. 연습실은 손님이 이용 시간을 고르므로 서비스를 쓰지 않는다. */
async function requireServiceShop() {
  const owner = await requireShop();
  if (owner.shop && owner.shop.lengthMode !== "service") {
    return { error: "이 가게는 서비스를 쓰지 않아요." };
  }
  return owner;
}

const NO_SERVICE = "서비스를 찾지 못했어요. 화면을 새로 고쳐 주세요.";

/** 서비스를 더한다 (F-02). 새 서비스는 바로 예약을 받는다. */
export async function addService(input: ServiceInput): Promise<SaveSettingsResult> {
  const owner = await requireServiceShop();
  if (!owner.shop) return fail(owner.error);

  const wrong = Object.values(checkService(input, owner.shop.services))[0];
  if (wrong) return fail(wrong);

  const supabase = await getAuthSupabase();
  const { data, error } = await supabase
    .from("services")
    .insert({
      shop_id: Number(owner.shop.id),
      name: cleanServiceName(input.name),
      minutes: input.minutes,
    })
    .select("id");
  return toResult(data, error);
}

/**
 * 서비스 이름과 걸리는 시간을 고친다 (F-02).
 * 이미 받은 예약은 새 이름으로 보이고, 예약의 길이는 그대로다.
 */
export async function editService(serviceId: string, input: ServiceInput): Promise<SaveSettingsResult> {
  const owner = await requireServiceShop();
  if (!owner.shop) return fail(owner.error);

  const service = findService(owner.shop, serviceId);
  if (!service) return fail(NO_SERVICE);
  const wrong = Object.values(checkService(input, owner.shop.services, service.id))[0];
  if (wrong) return fail(wrong);

  return updateService(owner.shop.id, service.id, {
    name: cleanServiceName(input.name),
    minutes: input.minutes,
  });
}

/**
 * 새 예약을 그만 받거나(숨기기) 다시 받는다 (F-02). 이미 받은 예약은 바꾸지 않는다.
 * 예약을 받는 서비스는 하나 이상 남긴다. 거의 동시에 둘을 숨기면 이 확인을 함께 통과할 수 있어서,
 * 손님 화면은 예약을 받는 서비스가 없을 때도 안내를 보여 준다.
 */
export async function setServiceActive(serviceId: string, active: boolean): Promise<SaveSettingsResult> {
  const owner = await requireServiceShop();
  if (!owner.shop) return fail(owner.error);

  const service = findService(owner.shop, serviceId);
  if (!service) return fail(NO_SERVICE);
  if (!active && isLastActiveService(owner.shop.services, service.id)) {
    return fail("예약을 받는 서비스는 하나 이상 있어야 해요.");
  }

  return updateService(owner.shop.id, service.id, { is_active: active });
}

async function updateService(
  shopId: string,
  serviceId: string,
  values: ServiceInput | { is_active: boolean },
): Promise<SaveSettingsResult> {
  const supabase = await getAuthSupabase();
  const { data, error } = await supabase
    .from("services")
    .update(values)
    .eq("id", Number(serviceId))
    .eq("shop_id", Number(shopId))
    .select("id");
  return toResult(data, error);
}

const DAY = 24 * 60;

/**
 * 일곱 요일의 영업시간과 쉬는 요일을 한꺼번에 바꾼다 (F-03, F-04).
 *
 * 1. 로그인, 가게, 시간 규칙, 그사이 다른 탭에서 바꿨는지(seen)를 확인한다.
 * 2. 확정되었고 아직 끝나지 않은 예약이 새 시간과 맞지 않거나 날짜(영업일)가 달라지면 저장하지 않는다.
 *    예약을 읽지 못해도 저장하지 않는다.
 * 3. 저장소 함수로 일곱 줄을 함께 바꾼다. 하나라도 실패하면 모두 바뀌지 않는다.
 * 4. 2번 뒤에 들어온 예약이 있을 수 있어 다시 확인하고, 맞지 않으면 알린다.
 *    예약하는 중에 4번까지 끝나면, 그 뒤에 저장된 예약은 알리지 못할 수 있다.
 */
export async function updateBusinessHours(week: WeekHours, seen: string): Promise<SaveSettingsResult> {
  const owner = await requireShop();
  if (!owner.shop) return fail(owner.error);
  const { shop } = owner;

  const wrong = checkWeekHours(week);
  if (wrong) return fail(wrong.week ?? Object.values(wrong.days)[0] ?? TRY_LATER);
  if (seen !== hoursSeen(shop.hours)) {
    return fail("다른 화면에서 영업시간을 먼저 바꿔서 저장하지 않았어요. 화면을 새로 고친 뒤 다시 바꿔 주세요.");
  }

  const before = await findConflicts(shop, week);
  if (!before) return fail("이미 받은 예약을 확인하지 못해 저장하지 않았어요. 잠시 뒤 다시 해 주세요.");
  if (before.length > 0) {
    return {
      ok: false,
      error:
        "새 영업시간과 맞지 않는 예약이 있어 저장하지 않았어요. 예약 목록에서 손님에게 연락해 예약을 바꾸거나 취소해 달라고 해 주세요. 마감이 지난 예약은 끝난 뒤에 저장할 수 있어요.",
      bookings: before,
    };
  }

  const supabase = await getAuthSupabase();
  const { error } = await supabase.rpc("save_business_hours", {
    p_shop_id: Number(shop.id),
    p_days: WEEKDAYS.map(({ weekday }) => {
      const day = week[weekday];
      return day.closed
        ? { weekday, is_closed: true, opens_at: null, closes_at: null, closes_next_day: false }
        : {
            weekday,
            is_closed: false,
            opens_at: formatClock(day.open),
            closes_at: formatClock(day.close),
            closes_next_day: day.close >= DAY,
          };
    }),
  });
  if (error) {
    console.error("영업시간을 저장하지 못했어요:", error.code);
    return fail(TRY_LATER);
  }

  const after = await findConflicts(shop, week);
  if (!after) {
    return {
      ok: true,
      warning: "저장하는 사이 들어온 예약이 있는지는 확인하지 못했어요. 예약 목록을 확인해 주세요.",
    };
  }
  if (after.length > 0) {
    return {
      ok: true,
      warning:
        "저장하는 사이 들어온 예약이 새 영업시간과 맞지 않아요. 예약 목록을 확인하고 손님에게 연락해 주세요.",
      bookings: after,
    };
  }
  return { ok: true };
}

/** 새 영업시간과 맞지 않는 예약의 날짜와 시간 (지금 영업시간 기준). 예약을 읽지 못하면 undefined */
async function findConflicts(shop: Shop, week: WeekHours): Promise<string[] | undefined> {
  const now = new Date();
  const supabase = await getAuthSupabase();
  const { data, error } = await supabase
    .from("bookings")
    .select("starts_at, ends_at")
    .eq("shop_id", Number(shop.id))
    .eq("status", "확정")
    .gt("ends_at", now.toISOString())
    .order("starts_at")
    .overrideTypes<{ starts_at: string; ends_at: string }[], { merge: false }>();
  if (error) {
    console.error("영업시간을 바꾸기 전후의 예약을 읽지 못했어요:", error.code);
    return undefined;
  }

  const bookings: Range[] = data.map((b) => [instantToAbsolute(b.starts_at), instantToAbsolute(b.ends_at)]);
  const { date: today, minutes } = nowInSeoul(now);
  return findHoursConflicts(shop, { ...shop, hours: week }, bookings, toAbsolute(today, minutes)).map(
    ([startsAt, endsAt]) => {
      const { date, start } = businessDayOf(shop, startsAt);
      return `${formatDate(date)} ${formatSlot(date, start)} ~ ${formatSlot(date, start + endsAt - startsAt)}`;
    },
  );
}
