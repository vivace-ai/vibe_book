"use client";

// 가게 정보 입력 틀: 가게 이름, 종류, 소개 글 (F-01).
//
// - 저장하기를 누르면 먼저 검사하고, 틀린 칸 아래에 안내를 보여 준 뒤 첫 번째 틀린 칸으로 커서를 옮긴다.
// - 맞으면 서버 액션(action)으로 보낸다. 서버가 로그인, 가게, 값을 다시 확인하고 저장한다.
// - 가게 번호는 보내지 않는다. 서버가 로그인한 사장님의 가게를 찾는다.
// - 저장한 뒤 다시 고치거나 다른 화면에 다녀오면 '저장했어요'를 지운다.

import { useActionState, useId, useLayoutEffect, useState, type FormEvent } from "react";
import {
  checkShopInfo,
  SHOP_INTRO_MAX,
  SHOP_KIND_MAX,
  SHOP_NAME_MAX,
  type ShopInfo,
} from "@/lib/shop-rules";

/** 서버 액션이 돌려주는 값 (app/owner/settings/actions.ts의 SettingsState와 같은 모양) */
type SettingsState = { saved?: boolean; error?: string };

/** 화면에 놓인 차례 (첫 번째 틀린 칸을 찾을 때 쓴다) */
const FIELDS = [
  { name: "name", label: "가게 이름", max: SHOP_NAME_MAX },
  { name: "kind", label: "가게 종류", max: SHOP_KIND_MAX },
  { name: "intro", label: "소개 글 (비워 둘 수 있어요)", max: SHOP_INTRO_MAX },
] as const;

export function ShopInfoForm({
  action,
  info,
}: {
  action: (state: SettingsState, formData: FormData) => Promise<SettingsState>;
  info: ShopInfo;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState<ShopInfo>({ name: info.name, kind: info.kind, intro: info.intro });
  // 저장하기를 한 번 누르기 전에는 틀린 칸의 안내를 보여 주지 않는다.
  const [submitted, setSubmitted] = useState(false);
  const [showResult, setShowResult] = useState(false);

  // 다른 화면으로 옮길 때 저장 결과를 숨긴다. 입력하던 내용은 남긴다.
  useLayoutEffect(() => () => setShowResult(false), []);

  const errors = submitted ? checkShopInfo(values) : {};

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const found = checkShopInfo(values);
    const firstWrong = FIELDS.find((field) => found[field.name]);
    setSubmitted(!!firstWrong);
    setShowResult(!firstWrong);
    if (!firstWrong) return;

    event.preventDefault(); // 서버로 보내지 않는다
    const target = event.currentTarget.elements.namedItem(firstWrong.name);
    if (target instanceof HTMLElement) target.focus({ focusVisible: true } as FocusOptions);
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {FIELDS.map(({ name, label, max }) => {
        const error = errors[name];
        const errorId = `${id}-${name}-error`;
        const props = {
          id: `${id}-${name}`,
          name,
          value: values[name],
          maxLength: max,
          readOnly: pending,
          autoComplete: "off",
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error ? errorId : undefined,
          className: `min-h-11 rounded-lg border bg-transparent px-3 py-2 text-base ${
            error ? "border-red-600 dark:border-red-400" : "border-line"
          }`,
        };
        const change = (value: string) => {
          setValues((prev) => ({ ...prev, [name]: value }));
          setShowResult(false);
        };
        return (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={props.id} className="text-sm">
              {label}
            </label>
            {name === "intro" ? (
              <textarea {...props} rows={3} onChange={(e) => change(e.target.value)} />
            ) : (
              <input {...props} onChange={(e) => change(e.target.value)} />
            )}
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
          저장했어요. 손님 화면에도 바로 보여요.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-50"
      >
        {pending ? "저장하는 중이에요…" : "가게 정보 저장하기"}
      </button>
    </form>
  );
}
