"use server";

// 예약하기 서버 액션 (F-08).
//
// 1. 받은 값(가게, 서비스·이용 시간, 날짜, 시작 칸, 이름, 휴대폰 번호, 동의)을 서버에서 다시 검사한다.
//    브라우저 검사는 안내용일 뿐이고, 누구나 서버로 아무 값이나 보낼 수 있기 때문이다.
// 2. 저장 직전에 그 칸이 지금도 비어 있는지 다시 계산한다 (저장된 확정 예약).
//    그래도 거의 동시에 누른 두 사람이 함께 통과할 수 있으므로, 저장소 규칙(bookings_no_overlap)이 마지막으로 막는다.
// 3. 손님과 예약을 저장하면 완료 화면에 필요한 내용을 쿠키에 담고(lib/booking-receipt.ts),
//    예약 번호가 없는 주소의 예약 완료 화면으로 보낸다.
//    이름과 휴대폰 번호는 이 요청의 본문으로만 오고, 주소, 쿠키, 화면으로 돌려보내지 않는다.

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { saveReceipt } from "@/lib/booking-receipt";
import { checkName, checkPhone, formatPhone } from "@/lib/booking-rules";
import { getTakenRanges, saveBooking, type SaveResult } from "@/lib/bookings";
import { getOption, getShop, optionSeen } from "@/lib/shops";
import { bookingDays, getAvailableSlots, isValidDate, nowInSeoul } from "@/lib/slots";

export type BookingState = {
  /** 화면에 보여 줄 안내 (저장하지 못했을 때) */
  error?: string;
};

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function createBooking(_prev: BookingState, formData: FormData): Promise<BookingState> {
  const shop = await getShop(text(formData, "shopId"));
  if (!shop) return { error: "가게를 찾을 수 없어요. 처음부터 다시 예약해 주세요." };

  const option = getOption(shop, text(formData, "option"));
  const date = text(formData, "date");
  const start = Number(text(formData, "start"));
  const now = nowInSeoul(new Date());
  if (!option || !isValidDate(date) || !bookingDays(shop, now).includes(date) || !Number.isInteger(start)) {
    return { error: "고르신 내용을 확인할 수 없어요. 서비스와 날짜를 다시 골라 주세요." };
  }
  // 손님이 고르는 사이 사장님이 이름이나 걸리는 시간을 바꿨으면, 손님이 모르는 내용으로 저장하지 않는다.
  if (text(formData, "seen") !== optionSeen(option)) {
    refresh();
    return {
      error: "그사이 서비스 이름이나 걸리는 시간이 바뀌었어요. 바뀐 내용을 확인하고 다시 예약해 주세요.",
    };
  }

  const name = text(formData, "name").trim();
  const phone = text(formData, "phone");
  const personError = checkName(name) ?? checkPhone(phone);
  if (personError) return { error: personError };
  if (formData.get("consent") !== "on") {
    return { error: "개인정보 수집·이용에 동의해야 예약할 수 있어요." };
  }

  // 저장 직전에 다시 확인: 그사이 다른 분이 예약했거나 시간이 지났으면 받지 않는다.
  const taken = await getTakenRanges(shop, date);
  const stillFree = getAvailableSlots(shop, option.minutes, date, now, taken).some(
    (slot) => slot.start === start,
  );
  if (!stillFree) return slotTaken();

  // 쿠키를 쓸 준비는 저장하기 전에 한다. 여기서 문제가 생기면 예약을 저장하지 않는다.
  const cookieStore = await cookies();
  const service = shop.lengthMode === "service" ? option : undefined;

  let saved: SaveResult;
  try {
    saved = await saveBooking({
      shop,
      serviceId: service?.id,
      date,
      start,
      minutes: option.minutes,
      name,
      phone: formatPhone(phone),
    });
  } catch (error) {
    // 서버 로그에는 원인을 남기고(이름·번호는 들어 있지 않다), 화면에는 짧게 안내한다.
    console.error(error);
    return { error: "예약을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }

  // 미리 확인은 통과했지만 그사이 다른 분이 저장해 저장소 규칙이 거절한 경우
  if (!saved.ok) return slotTaken();

  // 저장에 성공한 때만 완료 내용을 쿠키에 담는다.
  saveReceipt(cookieStore, {
    shopId: shop.id,
    number: saved.bookingNumber,
    date,
    start,
    minutes: option.minutes,
    service: service?.name ?? null,
  });

  // redirect는 try 밖에서 부른다 (안에서 부르면 catch가 이동을 가로챈다). 주소에 예약 번호를 넣지 않는다.
  redirect(`/shops/${shop.id}/book/done`);
}

/** 이미 찼거나, 지났거나, 영업시간이 바뀌어 예약할 수 없는 시간: 안내를 돌려주고 예약 화면의 빈 칸 목록을 새로 그린다 */
function slotTaken(): BookingState {
  refresh();
  return { error: "그사이 예약할 수 없게 된 시간이에요. 다른 시간을 골라 주세요." };
}
