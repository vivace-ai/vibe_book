"use server";

// 내 예약 서버 액션: 찾기(F-09), 바꾸기(F-10), 취소(F-11).
// 예약 번호와 휴대폰 번호는 요청 본문(POST)으로만 오고, 주소에 실리지 않는다.
// 바꾸기·취소할 때도 두 번호를 다시 받아 서버에서 다시 확인한다 (화면이 들고 있던 값을 믿지 않는다).
// 둘 다 맞는 예약 하나만 돌려준다. 틀리면 어느 쪽이 틀렸는지 말하지 않고 "찾지 못했어요"만 돌려준다.
// 틀린 시도는 네 기능(찾기, 바꾸기 선택지, 바꾸기, 취소)을 합쳐서 세고(lib/bookings.ts의 loadVerified),
// 막혔으면 예약을 찾지 않고 막혔다는 것만 돌려준다.

import {
  cancelMyBooking,
  changeMyBooking,
  findMyBooking,
  getChangeChoices,
  type ChoicesResult,
  type MyBooking,
} from "@/lib/bookings";

/**
 * 안내의 종류 (16장). 화면이 성공과 실패를 색과 표시로 나눠 보여 줄 때 쓴다. 안내 문장은 바꾸지 않는다.
 * - done: 바라던 대로 바꾸거나 취소했어요
 * - info: 바뀐 것이 없지만 문제도 아니에요 (같은 시간을 골랐을 때)
 * - notDone: 바꾸거나 취소하지 못했어요
 */
export type NoticeTone = "done" | "info" | "notDone";

export type MyBookingState =
  | { kind: "idle" }
  | { kind: "found"; booking: MyBooking; notice?: string; noticeTone?: NoticeTone }
  | { kind: "notFound" }
  /** unchanged: 바꾸기나 취소가 막혀서, 예약이 바뀌지 않았다고 알려야 하는지 */
  | { kind: "blocked"; unchanged: boolean }
  | { kind: "error" };

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function myBookingAction(_prev: MyBookingState, formData: FormData): Promise<MyBookingState> {
  const number = text(formData, "number");
  const phone = text(formData, "phone");
  const intent = text(formData, "intent");

  try {
    if (intent === "cancel") {
      const result = await cancelMyBooking(number, phone);
      if (result.kind === "notFound") return { kind: "notFound" };
      if (result.kind === "blocked") return { kind: "blocked", unchanged: true };
      return {
        kind: "found",
        booking: result.booking,
        notice:
          result.kind === "cancelled"
            ? "예약을 취소했어요."
            : `취소할 수 없어요. 이미 취소된 예약이거나 마감(${result.booking.cancelDeadline})이 지났어요.`,
        noticeTone: result.kind === "cancelled" ? "done" : "notDone",
      };
    }

    if (intent === "change") {
      const result = await changeMyBooking(
        number,
        phone,
        text(formData, "option"),
        text(formData, "seen"),
        text(formData, "date"),
        text(formData, "start") === "" ? Number.NaN : Number(text(formData, "start")),
      );
      if (result.kind === "notFound") return { kind: "notFound" };
      if (result.kind === "blocked") return { kind: "blocked", unchanged: true };
      const notices = {
        changed: "예약을 바꿨어요.",
        unchanged: "지금 예약과 같은 시간이라 바뀐 것이 없어요.",
        taken: "그사이 예약할 수 없게 된 시간이에요. 예약 바꾸기를 다시 눌러 다른 시간을 골라 주세요.",
        optionChanged:
          "그사이 서비스 이름이나 걸리는 시간이 바뀌어 저장하지 않았어요. 예약 바꾸기를 다시 눌러 확인해 주세요.",
        invalid: "고르신 내용을 확인할 수 없어요. 예약 바꾸기를 다시 눌러 골라 주세요.",
        notAllowed: `바꿀 수 없어요. 이미 취소된 예약이거나 마감(${result.booking.cancelDeadline})이 지났어요.`,
      };
      const noticeTone: NoticeTone =
        result.kind === "changed" ? "done" : result.kind === "unchanged" ? "info" : "notDone";
      return { kind: "found", booking: result.booking, notice: notices[result.kind], noticeTone };
    }

    const result = await findMyBooking(number, phone);
    return result.kind === "blocked" ? { kind: "blocked", unchanged: false } : result;
  } catch (error) {
    // 서버 로그에는 원인을 남긴다 (예약 번호·휴대폰 번호는 들어 있지 않다).
    console.error(error);
    return { kind: "error" };
  }
}

/**
 * 예약 바꾸기 칸의 선택지 (서비스·날짜를 고를 때마다 부른다).
 * 두 번호가 맞고 바꿀 수 있는 예약일 때만 선택지를 돌려준다.
 * 바꿀 수 없을 때(unavailable), 막혔을 때(blocked), 오류(error)를 구별해 틀린 안내를 하지 않게 한다.
 * 두 번호를 글자 인자로 받지 않고 FormData로 받는다. 글자 인자는 개발 서버 기록에 그대로 남을 수 있다.
 */
export async function loadChangeChoices(formData: FormData): Promise<ChoicesResult | { kind: "error" }> {
  try {
    return await getChangeChoices(
      text(formData, "number"),
      text(formData, "phone"),
      text(formData, "option") || undefined,
      text(formData, "date") || undefined,
    );
  } catch (error) {
    console.error(error);
    return { kind: "error" };
  }
}
