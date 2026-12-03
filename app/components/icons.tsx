// 색에만 기대지 않게 붙이는 작은 표시(16장).
// - 모두 aria-hidden이고 글자가 없다. 화면 읽기 프로그램이 읽는 이름과 글자 내용(textContent)을 바꾸지 않는다.
//   (고른 것은 라디오의 checked, aria-current, aria-pressed로, 상태는 옆의 글자로 이미 알린다.)
// - 색은 글자색(currentColor)을 따른다. 크기는 className으로 정한다.

type IconProps = { className?: string };

const base = {
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
} as const;

/** 고른 것, 확정, 성공 */
export function CheckIcon({ className = "size-4" }: IconProps) {
  return (
    <svg {...base} className={`shrink-0 ${className}`}>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

/** 취소한 예약, 하지 못한 일 */
export function CrossIcon({ className = "size-4" }: IconProps) {
  return (
    <svg {...base} className={`shrink-0 ${className}`}>
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
    </svg>
  );
}

/** 출입 비밀번호 (연습실) */
export function KeyIcon({ className = "size-5" }: IconProps) {
  return (
    <svg {...base} className={`shrink-0 ${className}`}>
      <circle cx="6.5" cy="10" r="3.5" />
      <path d="M10 10h7.5M14.5 10v3M17.5 10v2.5" />
    </svg>
  );
}

/** 눌러서 들어가는 카드 */
export function ChevronIcon({ className = "size-5" }: IconProps) {
  return (
    <svg {...base} className={`shrink-0 ${className}`}>
      <path d="M8 4.5l5.5 5.5L8 15.5" />
    </svg>
  );
}
