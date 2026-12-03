"use client";

// 말로 예약 찾기 입력 틀 (F-15).
//
// - 문장을 서버 액션(action)의 요청 본문으로만 보낸다. 주소나 브라우저 저장소에 넣지 않는다.
// - 보내기 전에 빈 문장, 100자를 넘은 문장, 휴대폰 번호처럼 보이는 숫자를 확인한다. 서버도 같은 규칙으로 다시 확인한다.
//   긴 문장이 잘린 채 보내지지 않게 입력 칸에 maxLength를 두지 않는다.
// - 서버가 찾은 값을 담은 예약 화면 주소를 돌려주면 그 주소로 옮긴다. 이해한 내용과 빈 시간은 예약 화면이 보여 준다.
//   찾은 내용과 비교할 수 있게, 예약 화면에 있는 동안에는 쓴 문장을 남겨 둔다.
// - 새로 찾지 못하면(보내기 전에 막음, 찾은 값이 없음, 오류) 이전에 말로 찾은 결과를 지운다.
//   남겨 두면 손님이 이전 결과를 새 문장의 결과로 알고 다른 날을 예약할 수 있다 (2026-12-01 확인).
//   버튼으로만 고른 조건(주소에 found=1이 없음)은 지우지 않는다.
// - Next.js는 다른 화면으로 가도 입력한 내용을 남겨 두므로, 화면을 떠날 때 문장과 안내를 지운다.
//   답을 기다리다 다른 화면으로 갔으면, 답이 와도 예약 화면으로 되돌아가지 않는다.
// - 화면이 준비되기 전이나 찾는 동안에는 '찾기'를 누를 수 없다. 한 번 쓴 문장을 두 번 보내 횟수가 두 번 줄지 않게 한다.
// - 브라우저가 쓴 문장을 기억했다가 다시 보여 주지 않게 autoComplete를 끈다.

import { useRouter } from "next/navigation";
import {
  useActionState,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import { checkText, TEXT_MAX } from "@/lib/text-search-rules";

/** 서버 액션이 돌려주는 값 (app/shops/[shopId]/book/find-actions.ts의 FindState와 같은 모양) */
type FindState = { error?: string; href?: string };

const subscribeToNothing = () => () => {};

/** 화면이 준비됐는지. 서버가 만든 화면에서는 false이고, 브라우저에서 React가 동작하기 시작하면 true가 된다. */
function useReady(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

export function TextSearchForm({
  action,
  shopId,
  lengthMode,
}: {
  action: (formData: FormData) => Promise<FindState>;
  shopId: string;
  lengthMode: "service" | "customer";
}) {
  const id = useId();
  const router = useRouter();
  const ready = useReady();
  const inputRef = useRef<HTMLInputElement>(null);
  const visible = useRef(false);

  const [sentence, setSentence] = useState("");
  const [wrong, setWrong] = useState<string>();
  // 문장을 고치거나 화면을 떠나면 지난 결과의 안내를 숨긴다.
  const [showResult, setShowResult] = useState(false);
  const [moving, startMoving] = useTransition();

  /** 이전에 말로 찾은 결과를 지운다. 문장과 안내는 남기고, 화면 위치도 그대로 둔다. */
  function clearOldResult() {
    if (new URLSearchParams(window.location.search).get("found") !== "1") return;
    // 뒤로 가기를 눌렀을 때 방금 지운 결과가 나오지 않게, 지금 주소를 바꿔 넣는다.
    startMoving(() => router.replace(`/shops/${shopId}/book`, { scroll: false }));
  }

  const [result, formAction, pending] = useActionState<FindState, FormData>(async (_previous, formData) => {
    let next: FindState;
    try {
      next = await action(formData);
    } catch {
      next = { error: "지금은 말로 찾을 수 없어요. 아래 버튼으로 골라 주세요." };
    }
    if (visible.current) {
      const { href } = next;
      if (href) startMoving(() => router.push(href));
      else clearOldResult();
    }
    return next;
  }, {});

  useLayoutEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      setSentence("");
      setWrong(undefined);
      setShowResult(false);
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const found = checkText(sentence);
    setWrong(found);
    setShowResult(!found);
    if (!found) return;

    event.preventDefault(); // 서버로 보내지 않는다
    clearOldResult();
    // 마우스로 눌렀을 때도 커서 테두리가 보이게 focusVisible을 켠다.
    inputRef.current?.focus({ focusVisible: true } as FocusOptions);
  }

  const busy = pending || moving;
  const error = wrong ?? (showResult && !busy ? result.error : undefined);
  const found = showResult && !busy && !!result.href;
  const length = [...sentence.trim()].length;
  const isService = lengthMode === "service";

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="shopId" value={shopId} />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-sentence`} className="text-lg font-semibold">
          말로 예약 찾기
        </label>
        <p id={`${id}-notice`} className="text-sm text-muted">
          AI(Claude)가 날짜와 {isService ? "서비스를" : "이용 시간을"} 찾아요. 이름과 휴대폰 번호는 쓰지 마세요.
          쓴 문장은 Anthropic에 보내요
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <input
          id={`${id}-sentence`}
          name="sentence"
          ref={inputRef}
          value={sentence}
          onChange={(event) => {
            setSentence(event.target.value);
            setWrong(undefined);
            setShowResult(false);
          }}
          readOnly={busy}
          autoComplete="off"
          placeholder={isService ? "예: 다음 주 토요일 오후에 커트" : "예: 이번 주 토요일 새벽에 2시간"}
          aria-invalid={wrong ? true : undefined}
          aria-describedby={`${id}-notice ${id}-count${error ? ` ${id}-error` : ""}`}
          className={`min-h-11 rounded-lg border bg-transparent px-3 py-2 text-base ${
            wrong ? "border-red-600 dark:border-red-400" : "border-line"
          }`}
        />
        <p
          id={`${id}-count`}
          className={`self-end text-xs ${length > TEXT_MAX ? "text-red-600 dark:text-red-400" : "text-muted"}`}
        >
          {length}/{TEXT_MAX}자
        </p>
        {error && (
          <p id={`${id}-error`} role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <p role="status" className="text-sm text-muted">
          {found ? "찾은 내용을 아래에 보여 드려요. 맞는지 확인해 주세요." : ""}
        </p>
      </div>

      <button
        type="submit"
        disabled={!ready || busy}
        className="min-h-11 rounded-xl border-2 border-brand px-4 py-3 font-semibold text-brand disabled:opacity-50"
      >
        {busy ? "찾는 중이에요…" : "찾기"}
      </button>
    </form>
  );
}
