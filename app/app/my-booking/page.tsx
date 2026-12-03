// 내 예약 화면 (F-09 보기, F-11 취소).
// 이 화면은 서버 부품이다. 예약 찾기와 취소는 서버 액션(myBookingAction)이 Supabase에서 하고,
// 브라우저에는 입력 틀과, 번호 두 개가 다 맞았을 때 돌려받은 예약 하나만 간다.

import type { Metadata } from "next";
import Link from "next/link";
import { MyBookingForm } from "@/components/my-booking-form";
import { myBookingAction } from "./actions";

export const metadata: Metadata = { title: "내 예약 - 단골" };

export default function MyBookingPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      {/* 누르는 영역은 44px로 넓히고, 음수 여백으로 보이는 간격은 그대로 둔다 */}
      <Link
        href="/"
        className="-my-3 inline-flex min-h-11 items-center self-start text-sm text-muted"
      >
        ← 처음으로
      </Link>
      <h1 className="text-3xl font-bold">내 예약</h1>
      <MyBookingForm action={myBookingAction} />
    </main>
  );
}
