// 말로 예약 찾기(F-15)의 하루 횟수를 센다. 서버에서만 쓴다.
//
// - Claude에 요청을 보내기 직전에 한 번 부른다. "counted"를 받은 때만 보낸다.
// - 횟수 확인과 더하기는 저장소 함수 use_text_search가 한 번에 한다. 그래서 동시에 써도 하루 50번을 넘지 않는다.
// - 보낸 뒤 실패해도 횟수를 돌려주지 않는다.
// - 문장, 가게, 손님 정보는 보내거나 저장하지 않는다.

import "server-only";
import { getSupabase } from "./supabase-server";

/** counted: 한 번 더함 / usedUp: 오늘 50번을 다 씀 / failed: 확인하거나 저장하지 못함 */
export type CountResult = "counted" | "usedUp" | "failed";

export async function countTextSearch(): Promise<CountResult> {
  try {
    const { data, error } = await getSupabase().rpc("use_text_search");
    if (error) {
      console.error(`말로 찾기 횟수를 더하지 못했어요. 오류 코드: ${error.code || "없음"}`);
      return "failed";
    }
    if (data === true) return "counted";
    if (data === false) return "usedUp";
  } catch {
    // 아래에서 짧게 기록한다.
  }
  console.error("말로 찾기 횟수를 확인하지 못했어요.");
  return "failed";
}
