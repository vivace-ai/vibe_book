// 사장님 첫 화면: 로그인한 사장님의 가게 이름, 가게 설정 링크, 날짜별 예약 목록(F-05), 로그아웃 버튼(F-13).
// 로그인 확인과 예약 읽기는 쿠키를 읽으므로 <Suspense> 안에서 한다 (Cache Components 규칙).
// 로그인한 사람의 내용과 손님 정보는 캐시하지 않는다. 주소에는 날짜만 싣는다(/owner?date=2026-12-02).

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { formatPhone, phoneDigits } from "@/lib/booking-rules";
import { getOwnerState } from "@/lib/owner";
import { getOwnerBookings, getOwnerDays } from "@/lib/owner-bookings";
import type { Shop } from "@/lib/shops";
import { formatDate, formatShortDate, isClosed } from "@/lib/slots";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "사장님 화면 - 단골" };

type SearchParams = PageProps<"/owner">["searchParams"];

export default function OwnerPage({ searchParams }: PageProps<"/owner">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-muted">로그인을 확인하는 중이에요…</p>}>
        <OwnerHome searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function OwnerHome({ searchParams }: { searchParams: SearchParams }) {
  const state = await getOwnerState();

  if (state.kind === "signedOut") redirect("/owner/login");

  if (state.kind === "error") {
    return (
      <>
        <h1 className="text-2xl font-bold">로그인을 확인하지 못했어요</h1>
        <p className="text-foreground/70">잠시 뒤 이 화면을 다시 열어 주세요.</p>
      </>
    );
  }

  if (state.kind === "unlinked") {
    return (
      <>
        <h1 className="text-2xl font-bold">연결된 가게가 없어요</h1>
        <p className="text-foreground/70">앱을 만든 사람에게 연락해 가게를 연결해 주세요.</p>
        <SignOutButton action={signOut} />
      </>
    );
  }

  // 날짜가 틀렸거나 볼 수 있는 기간이 아니면 오늘을 보여 준다.
  const { date: query } = await searchParams;
  const { today, upcoming, past } = getOwnerDays(state.shop);
  const date =
    typeof query === "string" && (upcoming.includes(query) || past.includes(query)) ? query : today;

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted">{state.name} 사장님</p>
        <h1 className="text-3xl font-bold">{state.shop.name}</h1>
        <Link
          href="/owner/settings"
          className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-4"
        >
          가게 설정
        </Link>
      </header>

      <nav aria-label="예약 날짜" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">날짜 고르기</h2>
        <DateLinks shop={state.shop} days={upcoming} selected={date} today={today} />
        <details open={past.includes(date)}>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-foreground/70">
            지난 예약 보기 (지난 {past.length}일)
          </summary>
          <DateLinks shop={state.shop} days={past} selected={date} today={today} />
        </details>
      </nav>

      <BookingList date={date} closed={isClosed(state.shop, date)} />

      <SignOutButton action={signOut} />
    </>
  );
}

function DateLinks({
  shop,
  days,
  selected,
  today,
}: {
  shop: Shop;
  days: string[];
  selected: string;
  today: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {days.map((day, i) => {
        // 첫 날짜와 달이 바뀌는 날짜에는 달을 붙인다.
        const withMonth = i === 0 || day.slice(0, 7) !== days[i - 1].slice(0, 7);
        return (
          // prefetch를 꺼서, 누르지 않은 날짜의 손님 정보를 미리 불러오지 않게 한다.
          <Link
            key={day}
            href={`/owner?date=${day}`}
            prefetch={false}
            scroll={false}
            aria-current={day === selected ? "true" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-sm ${
              day === selected
                ? "border-point bg-point-soft ring-1 ring-point"
                : "border-line hover:border-foreground"
            }`}
          >
            {day === today && "오늘 · "}
            {formatShortDate(day, { withMonth })}
            {isClosed(shop, day) && " · 쉬는 날"}
          </Link>
        );
      })}
    </div>
  );
}

async function BookingList({ date, closed }: { date: string; closed: boolean }) {
  const bookings = await getOwnerBookings(date);
  const title = `${formatDate(date)}${closed ? " · 쉬는 날" : ""}`;

  if (bookings.kind === "error") {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p role="alert" className="text-red-600 dark:text-red-400">
          예약을 불러오지 못했어요. 잠시 뒤 이 화면을 새로 고쳐 주세요.
        </p>
      </section>
    );
  }

  const { confirmed, cancelled } = bookings;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">
        {title} 예약 {confirmed.length}건
      </h2>

      {confirmed.length === 0 ? (
        <p className="text-foreground/70">
          {cancelled.length === 0 ? "이 날짜에는 예약이 없어요." : "이 날짜에는 확정된 예약이 없어요."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {confirmed.map((booking, i) => (
            <li key={i} className="flex flex-col gap-1 rounded-xl border border-foreground/15 p-4">
              <p className="font-semibold">{booking.time}</p>
              <p className="text-sm text-foreground/70">{booking.what}</p>
              {booking.customer ? (
                <p className="flex flex-wrap items-center gap-x-3">
                  <span className="break-all">{booking.customer.name}</span>
                  <a
                    href={`tel:${phoneDigits(booking.customer.phone)}`}
                    className="inline-flex min-h-11 items-center underline underline-offset-4"
                  >
                    {formatPhone(booking.customer.phone)}
                  </a>
                </p>
              ) : (
                <p className="text-sm text-red-600 dark:text-red-400">손님 정보를 불러오지 못했어요.</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {cancelled.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-foreground/70">취소된 예약 {cancelled.length}건</h3>
          <ul className="flex flex-col gap-2">
            {cancelled.map((booking, i) => (
              <li key={i} className="rounded-xl bg-foreground/5 px-4 py-3 text-sm text-foreground/70">
                취소 · {booking.time} · {booking.what}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
