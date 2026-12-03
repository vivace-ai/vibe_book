"use server";

// 가게 설정 저장 서버 액션 (F-01~F-04, F-14).
// 누구나 서버 액션으로 아무 값이나 보낼 수 있으므로, 로그인, 가게, 값은 lib/owner-settings.ts가 매번 다시 확인한다.
// 출입 비밀번호는 요청 본문(POST)으로만 오고, 주소에 싣거나 로그에 찍거나 화면으로 돌려보내지 않는다.

import { refresh } from "next/cache";
import {
  addService,
  editService,
  setServiceActive,
  updateBusinessHours,
  updateDoorCode,
  updateShopInfo,
  type SaveSettingsResult,
} from "@/lib/owner-settings";
import type { Weekday } from "@/lib/mock-data";
import { WEEKDAYS, type WeekHours } from "@/lib/shop-rules";

export type SettingsState = {
  saved?: boolean;
  error?: string;
  /** 저장은 했지만 사장님이 확인해야 할 일 (영업시간) */
  warning?: string;
  /** 새 영업시간과 맞지 않는 예약의 날짜와 시간 (손님 정보는 넣지 않는다) */
  bookings?: string[];
};

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

function toState(result: SaveSettingsResult): SettingsState {
  if (!result.ok) return { error: result.error, bookings: result.bookings };
  refresh(); // 바뀐 내용으로 화면을 새로 그린다
  return { saved: true, warning: result.warning, bookings: result.bookings };
}

export async function saveShopInfo(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  return toState(
    await updateShopInfo({
      name: text(formData, "name"),
      kind: text(formData, "kind"),
      intro: text(formData, "intro"),
    }),
  );
}

export async function saveDoorCode(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  return toState(await updateDoorCode(text(formData, "code"), text(formData, "again")));
}

const serviceInput = (formData: FormData) => {
  const minutes = text(formData, "minutes");
  return { name: text(formData, "name"), minutes: /^\d+$/.test(minutes) ? Number(minutes) : Number.NaN };
};

export async function saveNewService(formData: FormData): Promise<SettingsState> {
  return toState(await addService(serviceInput(formData)));
}

export async function saveService(formData: FormData): Promise<SettingsState> {
  return toState(await editService(text(formData, "serviceId"), serviceInput(formData)));
}

export async function saveServiceActive(formData: FormData): Promise<SettingsState> {
  const active = text(formData, "active");
  if (active !== "true" && active !== "false") return { error: "저장하지 못했어요. 화면을 새로 고쳐 주세요." };
  return toState(await setServiceActive(text(formData, "serviceId"), active === "true"));
}

/** 요일마다 "closed" 또는 "여는 분-닫는 분"(예: "600-1140")으로 받는다. 모양이 틀리면 검사에서 걸리도록 NaN을 넣는다. */
function weekHours(formData: FormData): WeekHours {
  const week = {} as Record<Weekday, WeekHours[Weekday]>;
  for (const { weekday } of WEEKDAYS) {
    const value = text(formData, `day-${weekday}`);
    const match = /^(\d{1,4})-(\d{1,4})$/.exec(value);
    week[weekday] =
      value === "closed"
        ? { closed: true }
        : { closed: false, open: match ? Number(match[1]) : Number.NaN, close: match ? Number(match[2]) : Number.NaN };
  }
  return week;
}

export async function saveBusinessHours(formData: FormData): Promise<SettingsState> {
  return toState(await updateBusinessHours(weekHours(formData), text(formData, "seen")));
}
