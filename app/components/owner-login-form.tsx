"use client";

// 사장님 로그인 입력 틀: 이메일, 비밀번호, 로그인 버튼 (F-13).
//
// - 값은 서버 액션(action)으로만 보낸다. 브라우저가 Supabase에 직접 접속하지 않는다.
// - autoComplete를 정해 두어 휴대폰과 비밀번호 관리 앱이 저장된 값을 채울 수 있게 한다.
// - 로그인하지 못하면 이메일은 남기고 비밀번호 칸은 비운다.
//   (이메일은 이 부품이 들고 있고, 비밀번호 칸은 보낸 뒤 React가 비운다.)

import { useActionState, useId, useState } from "react";

/** 서버 액션이 돌려주는 값 (app/owner/actions.ts의 LoginState와 같은 모양) */
type LoginState = { error?: string };

const inputClass = "rounded-lg border border-line bg-transparent px-3 py-2 text-base";

export function OwnerLoginForm({
  action,
}: {
  action: (state: LoginState, formData: FormData) => Promise<LoginState>;
}) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  const [email, setEmail] = useState("");
  const describedBy = state.error ? `${id}-error` : undefined;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-email`} className="text-sm">
          이메일
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={describedBy}
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-password`} className="text-sm">
          비밀번호
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="current-password"
          aria-describedby={describedBy}
          className={inputClass}
        />
      </div>

      {state.error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-50"
      >
        {pending ? "로그인하는 중이에요…" : "로그인"}
      </button>
    </form>
  );
}
