// 여러 곳이 함께 쓰는 타입과 작은 도우미.
// 예전에는 시범 가게와 가짜 예약 데이터도 여기 있었지만, 지금은 모두 Supabase에서 읽는다(lib/shops.ts, lib/bookings.ts).
// 손님 정보나 출입 비밀번호 같은 값은 이 파일에 두지 않는다. 브라우저 부품이 이 파일을 불러오면 그대로 브라우저로 가기 때문이다.
//
// 시각은 모두 한국 시간(Asia/Seoul) 기준이고, "그날 0시부터 몇 분"으로 적는다.
// 예: 10:00 → 600, 다음 날 02:00 → 1560 (자정을 넘으면 1440보다 커진다)

/** 0 = 일요일, 1 = 월요일 … 6 = 토요일 (JavaScript Date와 같은 순서) */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type DayHours =
  | { closed: true }
  | {
      closed: false;
      /** 여는 시각 (0시부터 분) */
      open: number;
      /** 닫는 시각 (0시부터 분). 1440보다 크면 다음 날까지 연다. */
      close: number;
    };

/** 손님이 고르는 것: 미용실은 서비스, 연습실은 이용 시간 */
export type BookingOption = {
  id: string;
  name: string;
  /** 걸리는 시간(분), 30분 단위 */
  minutes: number;
};

/** 90 → "1시간 30분" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}
