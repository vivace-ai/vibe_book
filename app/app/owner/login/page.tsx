// 사장님 로그인 화면 (F-13). 가입 화면은 없고, 계정은 만드는 사람이 Supabase에서 미리 만든다.

import type { Metadata } from "next";
import Link from "next/link";
import { OwnerLoginForm } from "@/components/owner-login-form";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "사장님 로그인 - 단골" };

export default function OwnerLoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      {/* 누르는 영역은 44px로 넓히고, 음수 여백으로 보이는 간격은 그대로 둔다 */}
      <Link
        href="/"
        className="-my-3 inline-flex min-h-11 items-center self-start text-sm text-muted"
      >
        ← 처음으로
      </Link>
      <h1 className="text-3xl font-bold">사장님 로그인</h1>
      <OwnerLoginForm action={signIn} />
      <p className="text-sm text-muted">
        비밀번호를 잊으셨다면 앱을 만든 사람에게 연락해 주세요.
      </p>
    </main>
  );
}
