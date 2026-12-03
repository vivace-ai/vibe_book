"use server";

// 말로 예약 찾기 서버 액션 (F-15).
//
// 순서: 문장 확인 → 가게와 API 키 확인 → 횟수 더하기 → Claude에 보내기 → 찾은 값 확인.
// - 보내면 안 되는 문장이거나 가게나 키에 문제가 있으면, 횟수를 더하거나 Claude에 보내지 않는다.
// - 횟수는 보내기 직전에 더하고, 실패해도 돌려주지 않는다. 자동으로 다시 보내지도 않는다.
// - 문장은 요청 본문(FormData)으로만 받는다. 주소, 데이터베이스, 기록, 돌려주는 값에 넣지 않는다.
// - 쓸 수 있는 값만 예약 화면의 주소에 담아 돌려준다. 주소는 누구나 고칠 수 있으므로 예약 화면이 값을 다시 확인한다.
// - 빈 시간을 정하거나 예약을 저장하지 않는다.

import { findInSentence, hasClaudeKey } from "@/lib/claude";
import { getOption, getShop } from "@/lib/shops";
import { isValidDate, nowInSeoul } from "@/lib/slots";
import { acceptTimeBand, checkText } from "@/lib/text-search-rules";
import { countTextSearch } from "@/lib/text-search-usage";

export type FindState = {
  /** 찾지 못했을 때 보여 줄 안내 */
  error?: string;
  /** 찾은 값을 담은 예약 화면 주소 (문장은 없다) */
  href?: string;
};

const USE_BUTTONS = "아래 버튼으로 골라 주세요.";
const FAILED: FindState = { error: `지금은 말로 찾을 수 없어요. ${USE_BUTTONS}` };

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function findByText(formData: FormData): Promise<FindState> {
  const sentence = text(formData, "sentence").trim();
  const textError = checkText(sentence);
  if (textError) return { error: textError };

  const shop = await getShop(text(formData, "shopId")).catch(() => undefined);
  if (!shop || shop.options.length === 0) return FAILED;
  if (!hasClaudeKey()) {
    console.error("말로 찾기: .env.local에 ANTHROPIC_API_KEY가 없어요.");
    return FAILED;
  }

  const counted = await countTextSearch();
  if (counted === "usedUp") return { error: `오늘은 말로 찾기를 모두 썼어요. ${USE_BUTTONS}` };
  if (counted === "failed") return FAILED;

  const today = nowInSeoul(new Date()).date;
  const found = await findInSentence({
    sentence,
    today,
    weekday: new Intl.DateTimeFormat("ko-KR", { weekday: "long", timeZone: "Asia/Seoul" }).format(
      new Date(`${today}T00:00:00+09:00`),
    ),
    optionKind: shop.lengthMode === "service" ? "서비스" : "이용 시간",
    options: shop.options.map(({ id, name }) => ({ id, name })),
  });
  if (!found) return FAILED;

  // 클로드가 찾은 값은 그대로 믿지 않는다. 쓸 수 없는 값은 그 값만 비워 둔다.
  const option = getOption(shop, found.option ?? undefined);
  const date = isValidDate(found.date ?? undefined) ? found.date : undefined;
  const band = acceptTimeBand(sentence, found.time);
  if (!option && !date && !band) {
    return { error: `문장에서 날짜, 시간대, ${shop.lengthMode === "service" ? "서비스를" : "이용 시간을"} 찾지 못했어요. ${USE_BUTTONS}` };
  }

  const query = new URLSearchParams();
  if (option) query.set("option", option.id);
  if (band) query.set("time", band.id);
  if (date) query.set("on", date);
  query.set("found", "1");
  return { href: `/shops/${shop.id}/book?${query}#found` };
}
