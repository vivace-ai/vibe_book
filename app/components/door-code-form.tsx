"use client";

// 출입 비밀번호 바꾸기 틀: 새 번호를 두 번 받는다 (F-14, 연습실만).
//
// - 지금 쓰는 번호는 이 부품에 오지 않는다. 정해져 있는지(hasDoorCode)만 받는다.
// - 새 번호는 서버 액션(action)의 요청 본문으로만 보낸다. React 상태에 담지 않는다.
//   서버로 보낸 뒤에는 저장했는지와 관계없이 React가 두 칸을 비운다.
// - Next.js는 다른 화면으로 옮겨도 입력한 내용을 남겨 두므로, 화면을 떠날 때 두 칸과 안내를 지운다.
// - 잘못 누른 숫자를 알아볼 수 있게 번호를 보여 준다. 비밀번호 칸(type="password")으로 만들면
//   브라우저가 로그인 비밀번호로 알고 저장하거나 채울 수 있다.
// - 입력 칸에 maxLength를 두지 않는다. 긴 번호를 붙여 넣으면 뒤가 잘린 채 저장되어 도어락과 달라질 수 있다.

import { useActionState, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { checkDoorCode, DOOR_CODE_MAX, DOOR_CODE_MIN } from "@/lib/shop-rules";

/** 서버 액션이 돌려주는 값 (app/owner/settings/actions.ts의 SettingsState와 같은 모양) */
type SettingsState = { saved?: boolean; error?: string };

const FIELDS = [
  { name: "code", label: `새 출입 비밀번호 (숫자 ${DOOR_CODE_MIN}~${DOOR_CODE_MAX}자리)` },
  { name: "again", label: "새 출입 비밀번호 한 번 더" },
] as const;

export function DoorCodeForm({
  action,
  hasDoorCode,
}: {
  action: (state: SettingsState, formData: FormData) => Promise<SettingsState>;
  hasDoorCode: boolean;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {});
  const [wrong, setWrong] = useState<ReturnType<typeof checkDoorCode>>();
  const [showResult, setShowResult] = useState(false);

  useLayoutEffect(() => {
    const form = formRef.current;
    return () => {
      form?.reset();
      setWrong(undefined);
      setShowResult(false);
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const formData = new FormData(form);
    const found = checkDoorCode(String(formData.get("code") ?? ""), String(formData.get("again") ?? ""));
    setWrong(found);
    setShowResult(!found);
    if (!found) return;

    event.preventDefault(); // 서버로 보내지 않는다
    const target = form.elements.namedItem(found.field);
    if (target instanceof HTMLElement) target.focus({ focusVisible: true } as FocusOptions);
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      onChange={() => {
        setWrong(undefined);
        setShowResult(false);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1 rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground/70">
        <p className="font-semibold text-foreground">
          {hasDoorCode ? "출입 비밀번호가 정해져 있어요." : "아직 출입 비밀번호가 없어요."}
        </p>
        <p>안전을 위해 지금 번호는 여기에 보여 주지 않아요.</p>
        <p>도어락 번호를 먼저 바꾸고, 바로 여기에도 같은 번호를 저장해 주세요. 저장한 번호는 바로 쓰여요.</p>
        <p>예전 손님이 번호를 계속 알지 못하도록 가끔 바꿔 주세요.</p>
      </div>

      {FIELDS.map(({ name, label }) => {
        const error = wrong?.field === name ? wrong.message : undefined;
        const errorId = `${id}-${name}-error`;
        return (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${name}`} className="text-sm">
              {label}
            </label>
            <input
              id={`${id}-${name}`}
              name={name}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              readOnly={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={`min-h-11 rounded-lg border bg-transparent px-3 py-2 text-base ${
                error ? "border-red-600 dark:border-red-400" : "border-line"
              }`}
            />
            {error && (
              <p id={errorId} className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </div>
        );
      })}

      {showResult && !pending && state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      {showResult && !pending && state.saved && (
        <p role="status" className="text-sm">
          새 출입 비밀번호를 저장했어요.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-50"
      >
        {pending ? "저장하는 중이에요…" : "출입 비밀번호 저장하기"}
      </button>
    </form>
  );
}
