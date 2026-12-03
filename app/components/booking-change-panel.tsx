"use client";

// 예약 바꾸기 칸 (F-10). 내 예약 화면 안에 펼쳐진다.
// - 서비스(또는 이용 시간)와 날짜를 누를 때마다 서버(loadChange)에 두 번호와 함께 물어 새 빈 칸을 받는다.
//   빈 칸 계산은 서버가 한다. 지금 내 예약 칸은 비어 있는 것으로 본다.
// - 시작 시각은 예약 화면과 같은 TimeSlotPicker로 고른다. 지금 예약과 같은 서비스·날짜면 지금 칸이 골라져 있다.
// - '이 시간으로 바꾸기'는 내 예약 화면의 서버 액션(formAction)으로 보낸다. 두 번호는 POST 본문으로만 간다.

import { useState, useTransition, type FormEvent } from "react";
import { CheckIcon } from "@/components/icons";
import { TimeSlotPicker } from "@/components/time-slot-picker";
import type { ChangeChoices, MyBooking } from "@/lib/bookings";

// 고른 것은 예약 화면과 같게 호박색 바탕·두 겹 테두리·굵은 글자에 글자 뒤 체크 표시를 붙인다(16장).
// 체크 표시는 aria-hidden 그림이라 버튼 이름("염색 · 1시간 30분")은 그대로다.
const chip = (selected: boolean) =>
  `inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 py-2 text-sm ${
    selected
      ? "border-point bg-point-soft font-semibold ring-1 ring-point"
      : "border-line hover:border-foreground"
  }`;
const chipMark = (selected: boolean) => selected && <CheckIcon className="size-4 text-point" />;

export function BookingChangePanel({
  booking,
  choices,
  query,
  formAction,
  pending,
  onPick,
  onClose,
}: {
  booking: MyBooking;
  choices: ChangeChoices;
  query: { number: string; phone: string };
  formAction: (formData: FormData) => void;
  pending: boolean;
  /** 서비스나 날짜를 바꿔 골랐을 때 (새 선택지를 불러온다) */
  onPick: (optionId: string, date: string) => Promise<void>;
  onClose: () => void;
}) {
  const [loading, startLoading] = useTransition();
  const [slotError, setSlotError] = useState<string>();
  const pick = (optionId: string, date: string) => {
    setSlotError(undefined);
    startLoading(() => onPick(optionId, date));
  };

  // 시작 시각을 고르지 않았으면 보내지 않는다
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (new FormData(event.currentTarget).get("start") === null) {
      event.preventDefault();
      setSlotError("시작 시각을 골라 주세요.");
    }
  }
  const busy = pending || loading;

  return (
    <div className="flex flex-col gap-5 rounded-lg border border-line p-3">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">예약 바꾸기</p>
        <p className="text-sm text-muted">
          지금: {booking.date} {booking.time} · {booking.what}
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">1. {choices.optionHeading}</h3>
        <div className="flex flex-wrap gap-2">
          {choices.options.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={() => pick(o.id, choices.date)}
              aria-pressed={o.id === choices.optionId}
              className={chip(o.id === choices.optionId)}
            >
              {o.label}
              {chipMark(o.id === choices.optionId)}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">2. 날짜</h3>
        <div className="flex flex-wrap gap-2">
          {choices.days.map((d) =>
            d.closed ? (
              <span
                key={d.date}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-dashed border-foreground/20 px-3 py-2 text-sm text-muted"
              >
                {d.label}
                <span className="text-xs">휴무</span>
              </span>
            ) : (
              <button
                key={d.date}
                type="button"
                disabled={busy}
                onClick={() => pick(choices.optionId, d.date)}
                aria-pressed={d.date === choices.date}
                className={chip(d.date === choices.date)}
              >
                {d.label}
                {chipMark(d.date === choices.date)}
              </button>
            ),
          )}
        </div>
      </section>

      <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input type="hidden" name="intent" value="change" />
        <input type="hidden" name="number" value={query.number} />
        <input type="hidden" name="phone" value={query.phone} />
        <input type="hidden" name="option" value={choices.optionId} />
        <input type="hidden" name="seen" value={choices.seen} />
        <input type="hidden" name="date" value={choices.date} />

        <h3 className="text-sm font-semibold">3. 시작 시각</h3>
        {loading ? (
          <p className="text-sm text-muted">빈 시간을 불러오는 중이에요…</p>
        ) : choices.slots.length === 0 ? (
          <p className="text-sm text-muted">이 날에는 고르신 내용에 맞는 빈 시간이 없어요.</p>
        ) : (
          // 선택지가 바뀌면 라디오 버튼을 새로 그려 '지금 칸' 기본 선택을 다시 맞춘다
          <TimeSlotPicker
            key={`${choices.optionId}-${choices.date}`}
            slots={choices.slots}
            defaultStart={choices.currentStart}
          />
        )}

        {slotError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {slotError}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy || choices.slots.length === 0}
            className="min-h-11 flex-1 rounded-lg bg-brand px-3 py-2 font-semibold text-on-brand disabled:opacity-50"
          >
            {pending ? "바꾸는 중이에요…" : "이 시간으로 바꾸기"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="min-h-11 flex-1 rounded-lg border border-line px-3 py-2"
          >
            그만두기
          </button>
        </div>
      </form>
    </div>
  );
}
