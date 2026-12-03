// 예약 번호와 휴대폰 번호를 확인하는 횟수를 센다 (F-09~F-11). 서버에서만 쓴다.
//
// - 예약 번호 하나에 틀린 시도는 15분에 5번까지다. 횟수와 시간은 저장소 함수 start_lookup에 적혀 있다.
// - 예약을 찾기 전에 startLookup으로 시도를 먼저 저장하고, "started"를 받은 때만 찾는다.
//   두 번호가 맞으면 finishLookup으로 이번 시도만 지운다. 앞서 틀린 시도는 남는다.
// - 세기와 저장은 저장소 함수가 잠금을 걸고 한 번에 한다. 그래서 동시에 와도 5번을 넘지 않는다.
// - 예약 번호만 보낸다. 휴대폰 번호와 IP는 보내거나 저장하지 않는다.
// - 예약 번호, 시도 번호, 오류 내용은 기록하지 않는다. 짧은 안내와 오류 코드만 기록한다.
// - 표 lookup_attempts를 직접 읽거나 바꾸지 않고, 두 함수만 쓴다.

import "server-only";
import { getSupabase } from "./supabase-server";

/** started: 시도를 저장했으니 찾아도 됨 / blocked: 횟수를 다 씀 / failed: 확인하거나 저장하지 못함 */
export type LookupStart = { kind: "started"; id: string } | { kind: "blocked" } | { kind: "failed" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 모양을 확인하고 대문자로 바꾼 예약 번호만 받는다. 그러지 않으면 같은 번호를 다르게 써서 횟수를 피할 수 있다. */
export async function startLookup(bookingNumber: string): Promise<LookupStart> {
  try {
    const { data, error, status } = await getSupabase().rpc("start_lookup", { p_booking_number: bookingNumber });
    if (error) {
      console.error(`두 번호 확인 횟수를 세지 못했어요. 오류 코드: ${error.code || "없음"}`);
      return { kind: "failed" };
    }
    if (typeof data === "string" && UUID.test(data)) return { kind: "started", id: data };
    // 빈 답(204)도 data가 null이다. 함수가 null을 돌려준 때(200)만 막힌 것으로 본다.
    if (data === null && status === 200) return { kind: "blocked" };
  } catch {
    // 아래에서 짧게 기록한다.
  }
  console.error("두 번호 확인 횟수를 확인하지 못했어요.");
  return { kind: "failed" };
}

/**
 * 두 번호가 맞을 때 이번 시도만 지운다.
 * 지우지 못해도 예약은 보여 준다. 그 시도는 15분 동안 횟수에 들어간다.
 */
export async function finishLookup(id: string): Promise<void> {
  try {
    const { data, error } = await getSupabase().rpc("finish_lookup", { p_id: id });
    if (error) {
      console.error(`맞는 시도를 지우지 못했어요. 오류 코드: ${error.code || "없음"}`);
    } else if (data !== true) {
      console.error("맞는 시도를 지웠는지 확인하지 못했어요.");
    }
  } catch {
    console.error("맞는 시도를 지웠는지 확인하지 못했어요.");
  }
}
