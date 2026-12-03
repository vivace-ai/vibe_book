"use client";

// 사장님 로그아웃 버튼 (F-13).
//
// - 서버 액션(action)으로 로그아웃한 뒤, 페이지 전체를 새로 열어 로그인 화면으로 간다.
//   Next.js의 redirect나 router로 옮기면 앞 화면이 숨은 채 남아서, 예약 목록의 손님 이름과 휴대폰 번호가
//   브라우저에 남는다. 페이지를 열 때 함께 온 코드에도 손님 정보가 있어서, 페이지 전체를 새로 열어야 지워진다.
// - 로그아웃 요청이 실패하면 화면을 옮기지 않고 안내를 보여 준다.

import { useActionState } from "react";

// 다른 페이지에 갔다가 뒤로 오면, 브라우저가 저장해 둔 화면을 서버에 묻지 않고 되살릴 때가 있다(bfcache).
// 그사이 로그아웃했을 수 있으므로, 되살린 화면은 새로 열어 로그인을 다시 확인한다.
// 화면이 숨겨지면 useEffect는 정리되므로, 페이지가 열려 있는 동안 계속 듣도록 부품 밖에서 한 번만 등록한다.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) window.location.reload();
  });
}

export function SignOutButton({ action }: { action: () => Promise<void> }) {
  const [failed, formAction, pending] = useActionState(async () => {
    try {
      await action();
    } catch {
      return true;
    }
    // replace: 지금 화면의 방문 기록을 로그인 화면으로 바꾼다.
    window.location.replace("/owner/login");
    return false;
  }, false);

  return (
    <form action={formAction} className="flex flex-col items-start gap-2">
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl border border-line px-4 py-2 font-semibold disabled:opacity-50"
      >
        {pending ? "로그아웃하는 중이에요…" : "로그아웃"}
      </button>
      {failed && !pending && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          로그아웃하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.
        </p>
      )}
    </form>
  );
}
