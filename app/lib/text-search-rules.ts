// 말로 예약 찾기(F-15)의 문장과 시간대 규칙 (docs/spec.md 4장).
// 브라우저(components/text-search-form.tsx)와 서버가 같은 규칙을 쓴다.
// 브라우저 검사는 안내용이고, Claude에 보낼지는 늘 서버 검사로 정한다.

export const TEXT_MAX = 100;

/** 시작 시각으로 나눈 시간대. from은 들어가고 to는 들어가지 않는다 (0시부터 분). id는 주소에 쓴다. */
export const TIME_BANDS = [
  { id: "dawn", name: "새벽", from: 0, to: 6 * 60 },
  { id: "morning", name: "오전", from: 6 * 60, to: 12 * 60 },
  { id: "afternoon", name: "오후", from: 12 * 60, to: 18 * 60 },
  { id: "evening", name: "저녁", from: 18 * 60, to: 24 * 60 },
] as const;

export type TimeBand = (typeof TIME_BANDS)[number];

/** 주소의 값("afternoon") → 시간대. 없는 값이면 undefined */
export function findTimeBand(id: string | undefined): TimeBand | undefined {
  return TIME_BANDS.find((band) => band.id === id);
}

/**
 * 휴대폰 번호처럼 보이는 숫자가 있는지: 010으로 시작하는 11자리 숫자.
 * 중간에 줄표, 빈칸, 점이 있어도 찾는다. 전각 숫자(０１０)는 보통 숫자로 바꾸고, 보이지 않는 글자는 빼고 본다.
 * 이름이나 한글로 쓴 번호("공일공…")는 찾지 못한다.
 */
export function hasPhoneNumber(text: string): boolean {
  const plain = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  return /0[\s.\p{Pd}−]*1[\s.\p{Pd}−]*0(?:[\s.\p{Pd}−]*\d){8}/u.test(plain);
}

/** Claude에 보내면 안 되는 문장이면 안내 문구, 보내도 되면 undefined. 긴 문장은 자르지 않는다. */
export function checkText(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return "원하는 날짜나 시간대를 문장으로 써 주세요.";
  const length = [...trimmed].length;
  if (length > TEXT_MAX) return `${TEXT_MAX}자까지 쓸 수 있어요. 지금은 ${length}자예요. 문장을 줄여 주세요.`;
  if (hasPhoneNumber(trimmed)) return "휴대폰 번호처럼 보이는 숫자가 있어요. 지우고 다시 써 주세요.";
  return undefined;
}

/** '3시', '세 시', '15:00', '정오'처럼 정확한 시각을 썼는지. '3시간' 같은 길이는 시각이 아니다. */
function hasExactTime(text: string): boolean {
  return (
    /\d\s*시(?![간작])/.test(text) ||
    /\d\s*:\s*\d{2}/.test(text) ||
    /(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?![간작])/.test(text) ||
    /정오|자정/.test(text)
  );
}

/**
 * Claude가 찾은 시간대("오후")가 규칙에 맞으면 돌려준다. 아니면 비워 둔다(undefined).
 * 네 말 가운데 하나를 문장에 그대로 썼고, 정확한 시각이 없을 때만 받는다.
 * '오후 말고'처럼 뜻을 알아야 하는 것은 Claude가 비워 둔다.
 */
export function acceptTimeBand(text: string, name: string | null): TimeBand | undefined {
  const band = TIME_BANDS.find((b) => b.name === name);
  if (!band || !text.includes(band.name) || hasExactTime(text)) return undefined;
  return band;
}
