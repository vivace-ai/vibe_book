// 시작 시각(30분 칸) 버튼 묶음.
// 예약 화면과, 나중에 만들 예약 바꾸기 화면이 함께 쓰는 화면 부품이다.
//
// - 하는 일: 받은 빈 칸 목록을 버튼으로 그린다. 자정을 넘는 칸은 날짜가 붙어 글자가 길어서 넓게 보여 준다.
// - 하지 않는 일: 빈 칸 계산(lib/slots.ts가 맡는다), 예약 저장.
// - 칸 높이는 휴대폰에서 누르기 쉽게 44px(min-h-11) 이상이다.
// - 진짜 라디오 버튼은 숨겨 두었으므로, 키보드 커서가 들어오면 겉의 칸(label)에 테두리를 그린다.
// - <form> 안에 넣어 쓴다. 고른 칸은 name(기본 "start")으로 "영업일 0시부터 몇 분"이 보내진다.
// - 버튼을 누르면 골라지는 것은 브라우저의 라디오 버튼 기능이라, 서버 컴포넌트로도 그대로 쓸 수 있다.
// - 고른 칸은 누르는 버튼(청록)과 다르게 호박색 바탕·두 겹 테두리·굵은 글자·체크 표시로 보여 준다(16장).
//   체크 표시는 글자가 없는 그림이라 칸의 글자("16:30")는 그대로다. 화면 테스트가 칸의 글자를 정확히 비교한다.
// - 칸은 오전·오후·저녁·밤으로 나누고 작은 머리말을 단다(16장, lib/slots.ts의 groupSlotsByPeriod). 자정을 넘는 칸은 밤에 들어간다.
//   라디오 묶음(radiogroup "시작 시각")은 하나 그대로이고, 시간대는 그 안의 group이다. 머리말은 label이 아니라서
//   화면 테스트가 radiogroup 안의 label 글자로 칸을 찾는 데 섞이지 않는다. 칸의 차례도 그대로다.

import { CheckIcon } from "@/components/icons";
import { groupSlotsByPeriod, type Slot } from "@/lib/slots";

type TimeSlotPickerProps = {
  /** 보여 줄 빈 칸 (getAvailableSlots의 결과) */
  slots: Slot[];
  /** form으로 보낼 때 쓸 이름 */
  name?: string;
  /** 처음부터 골라 둘 칸의 시작 분 (예: 예약 바꾸기 화면에서 지금 예약한 칸) */
  defaultStart?: number;
};

export function TimeSlotPicker({ slots, name = "start", defaultStart }: TimeSlotPickerProps) {
  return (
    <div role="radiogroup" aria-label="시작 시각" className="flex flex-col gap-4">
      {groupSlotsByPeriod(slots).map(({ period, slots: inPeriod }) => (
        // 화면 읽기 프로그램은 group의 이름(예: "밤, 22시부터, 자정 넘는 칸 포함")으로 읽으므로, 보이는 머리말은 두 번 읽지 않게 숨긴다.
        <div key={period.name} role="group" aria-label={`${period.name}, ${period.hint}`} className="flex flex-col gap-2">
          <p aria-hidden="true" className="flex items-baseline gap-2 border-b border-line/40 pb-1">
            <span className="text-sm font-semibold">{period.name}</span>
            <span className="text-xs text-muted">{period.hint}</span>
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {inPeriod.map((slot) => (
              <label
                key={slot.start}
                className={`group flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-line px-2 py-2 text-center text-sm hover:border-foreground has-checked:border-point has-checked:bg-point-soft has-checked:font-semibold has-checked:ring-1 has-checked:ring-point has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground ${
                  slot.nextDay ? "col-span-3 sm:col-span-2" : ""
                }`}
              >
                <input
                  type="radio"
                  name={name}
                  value={slot.start}
                  defaultChecked={slot.start === defaultStart}
                  required
                  className="sr-only"
                />
                {slot.label}
                <CheckIcon className="hidden size-4 text-point group-has-checked:block" />
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
