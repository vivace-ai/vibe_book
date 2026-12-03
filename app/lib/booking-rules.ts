// 예약하는 분의 이름·휴대폰 번호 규칙.
// 브라우저(components/booking-form.tsx)와 서버(app/shops/[shopId]/book/actions.ts)가 같은 규칙을 쓴다.
// 브라우저 검사는 안내용이고, 저장할지는 늘 서버 검사로 정한다.

export const NAME_MAX = 20;

/** 틀렸으면 안내 문구, 맞으면 undefined */
export function checkName(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return "이름을 적어 주세요.";
  if ([...trimmed].length > NAME_MAX) return `이름은 ${NAME_MAX}자까지 적을 수 있어요.`;
  return undefined;
}

/** 틀렸으면 안내 문구, 맞으면 undefined */
export function checkPhone(phone: string): string | undefined {
  const digits = phoneDigits(phone);
  if (digits === "") return "휴대폰 번호를 적어 주세요.";
  if (!/^010\d{8}$/.test(digits)) return "010으로 시작하는 휴대폰 번호 11자리를 모두 적어 주세요.";
  return undefined;
}

export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/** 숫자만 남겨 11자리까지 자르고 010-1234-5678 모양으로 바꾼다. */
export function formatPhone(value: string): string {
  const digits = phoneDigits(value).slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}
