"use client";

// 영업시간 입력 틀: 요일마다 쉬는 날인지, 여는 시각과 닫는 시각을 정하고 일곱 요일을 한꺼번에 저장한다 (F-03, F-04).
//
// - 저장하기를 누르면 먼저 검사하고, 틀린 요일 아래에 안내를 보여 준 뒤 첫 번째 틀린 칸으로 커서를 옮긴다.
// - 맞으면 서버 액션(action)으로 보낸다. 서버가 로그인, 가게, 값, 이미 받은 예약을 다시 확인하고 저장한다.
//   가게 번호는 보내지 않는다.
// - 처음 본 영업시간(seen)을 함께 보낸다. 그사이 다른 탭에서 바꿨으면 서버가 저장하지 않는다.
//   seen은 고치는 값과 함께 state에 두고, 저장에 성공했을 때만 바꾼다. 서버가 새로 보낸 값(hours)으로 바로 바꾸면,
//   고치던 예전 값으로 다른 탭의 변경을 덮어쓸 수 있다.
// - form의 action에 서버 액션을 바로 넣지 않는다. 넣으면 React가 저장에 실패했을 때도 칸을 되돌릴 수 있다.
// - 저장하는 동안 버튼을 disabled로 끄지 않는다. 키보드 커서를 잃기 때문이다. 다시 누른 것은 ref로 막는다.
// - 다시 고치거나 다른 화면에 다녀오면 저장 결과를 지운다.

import { useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { Weekday } from "@/lib/mock-data";
import {
  checkWeekHours,
  closeTimesFor,
  formatCloseTime,
  hoursSeen,
  OPEN_TIMES,
  WEEKDAYS,
  type WeekHours,
} from "@/lib/shop-rules";
import { formatClock } from "@/lib/slots";

/** 서버 액션이 돌려주는 값 (app/owner/settings/actions.ts의 SettingsState와 같은 모양) */
type SettingsState = { saved?: boolean; error?: string; warning?: string; bookings?: string[] };

/** 쉬는 날로 바꿨다가 되돌려도 고른 시각이 남게, 쉬는 날에도 시각을 들고 있는다. close가 null이면 아직 고르지 않았다. */
type DayDraft = { closed: boolean; open: number; close: number | null };
type Draft = Record<Weekday, DayDraft>;

/** 쉬던 요일을 열 때 처음 보여 줄 시각: 10:00~19:00 */
const DEFAULT_DAY = { open: 600, close: 1140 };

function toDraft(hours: WeekHours): Draft {
  const draft = {} as Draft;
  for (const { weekday } of WEEKDAYS) {
    const day = hours[weekday];
    draft[weekday] = day.closed ? { closed: true, ...DEFAULT_DAY } : { ...day };
  }
  return draft;
}

function toWeek(draft: Draft): WeekHours {
  const week = {} as WeekHours;
  for (const { weekday } of WEEKDAYS) {
    const { closed, open, close } = draft[weekday];
    week[weekday] = closed ? { closed: true } : { closed: false, open, close: close ?? Number.NaN };
  }
  return week;
}

export function BusinessHoursForm({
  action,
  hours,
}: {
  action: (formData: FormData) => Promise<SettingsState>;
  hours: WeekHours;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => toDraft(hours));
  const [seen, setSeen] = useState(() => hoursSeen(hours));
  const [wrong, setWrong] = useState<ReturnType<typeof checkWeekHours>>();
  const [result, setResult] = useState<SettingsState>();
  const [pending, startTransition] = useTransition();
  const saving = useRef(false);

  // 다른 화면으로 옮길 때 저장 결과를 지운다. 고치던 내용은 남긴다.
  useLayoutEffect(() => () => setResult(undefined), []);

  function change(weekday: Weekday, changes: Partial<DayDraft>) {
    if (saving.current) return;
    setDraft((prev) => {
      const day = { ...prev[weekday], ...changes };
      // 여는 시각을 바꿔 닫는 시각이 고를 수 없는 값이 되면, 저절로 고치지 않고 다시 고르게 한다.
      if (day.close !== null && !closeTimesFor(day.open).includes(day.close)) day.close = null;
      return { ...prev, [weekday]: day };
    });
    setWrong(undefined);
    setResult(undefined);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;

    const week = toWeek(draft);
    const found = checkWeekHours(week);
    setWrong(found);
    setResult(undefined);
    if (found) {
      const first = WEEKDAYS.find(({ weekday }) => found.days[weekday])?.weekday;
      const name =
        first === undefined
          ? `closed-${WEEKDAYS[0].weekday}`
          : draft[first].close === null
            ? `close-${first}`
            : `open-${first}`;
      const target = event.currentTarget.elements.namedItem(name);
      if (target instanceof HTMLElement) target.focus({ focusVisible: true } as FocusOptions);
      return;
    }

    const formData = new FormData();
    formData.set("seen", seen);
    for (const { weekday } of WEEKDAYS) {
      const day = week[weekday];
      formData.set(`day-${weekday}`, day.closed ? "closed" : `${day.open}-${day.close}`);
    }

    saving.current = true;
    startTransition(async () => {
      let state: SettingsState;
      try {
        state = await action(formData);
      } catch {
        state = { error: "저장됐는지 확인하지 못했어요. 화면을 새로 고쳐 확인해 주세요." };
      } finally {
        saving.current = false;
      }
      startTransition(() => {
        setResult(state);
        if (state.saved) setSeen(hoursSeen(week));
      });
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground/70">
        <p>일곱 요일을 한꺼번에 저장해요. 자정을 넘겨 열면 닫는 시각을 &lsquo;다음 날&rsquo;에서 골라 주세요.</p>
        <p>이미 받은 예약과 맞지 않으면 저장하지 않고, 그 예약의 날짜와 시간을 알려 드려요.</p>
      </div>

      <div className="divide-y divide-foreground/10 rounded-xl border border-foreground/15 px-4">
        {WEEKDAYS.map(({ weekday, name }) => {
          const day = draft[weekday];
          const error = wrong?.days[weekday];
          const errorId = `${id}-${weekday}-error`;
          const selectProps = {
            "aria-invalid": error ? true : undefined,
            "aria-describedby": error ? errorId : undefined,
            className: `min-h-11 w-full rounded-lg border bg-background px-2 py-2 text-base ${
              error ? "border-red-600 dark:border-red-400" : "border-line"
            }`,
          };
          return (
            <fieldset key={weekday} className="flex min-w-0 flex-col gap-2 py-3">
              <legend className="sr-only">{name}</legend>
              <div className="flex items-center justify-between">
                <span aria-hidden="true" className="font-semibold">
                  {name}
                </span>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`closed-${weekday}`}
                    checked={day.closed}
                    onChange={(e) => change(weekday, { closed: e.target.checked })}
                    aria-describedby={wrong?.week ? `${id}-week-error` : undefined}
                    className="size-5 shrink-0 accent-brand"
                  />
                  쉬는 날
                </label>
              </div>

              {!day.closed && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex min-w-0 flex-col gap-1 text-sm">
                    여는 시각
                    <select
                      {...selectProps}
                      name={`open-${weekday}`}
                      value={day.open}
                      onChange={(e) => change(weekday, { open: Number(e.target.value) })}
                    >
                      {OPEN_TIMES.map((time) => (
                        <option key={time} value={time}>
                          {formatClock(time)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-sm">
                    닫는 시각
                    <select
                      {...selectProps}
                      name={`close-${weekday}`}
                      value={day.close ?? ""}
                      onChange={(e) =>
                        change(weekday, { close: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    >
                      {day.close === null && <option value="">골라 주세요</option>}
                      {closeTimesFor(day.open).map((time) => (
                        <option key={time} value={time}>
                          {formatCloseTime(time)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {error && (
                <p id={errorId} className="text-sm text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </fieldset>
          );
        })}
      </div>

      {wrong?.week && (
        <p id={`${id}-week-error`} role="alert" className="text-sm text-red-600 dark:text-red-400">
          {wrong.week}
        </p>
      )}
      {result && !pending && (
        <>
          {result.saved && (
            <p role="status" className="text-sm">
              저장했어요. 손님 화면에도 바로 보여요.
            </p>
          )}
          {(result.error || result.warning) && (
            <div role="alert" className="flex flex-col gap-2 text-sm text-red-600 dark:text-red-400">
              <p>{result.error ?? result.warning}</p>
              {result.bookings && result.bookings.length > 0 && (
                <ul className="list-disc pl-5">
                  {result.bookings.map((booking) => (
                    <li key={booking}>{booking}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      <button
        type="submit"
        aria-disabled={pending}
        className="min-h-11 rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand aria-disabled:opacity-50"
      >
        {pending ? "저장하는 중이에요…" : "영업시간 저장하기"}
      </button>
    </form>
  );
}
