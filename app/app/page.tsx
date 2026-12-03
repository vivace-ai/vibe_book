import Link from "next/link";
import { Suspense } from "react";
import { ChevronIcon } from "@/components/icons";
import { getShops } from "@/lib/shops";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-4xl font-bold tracking-tight">단골</h1>
        <p className="text-muted">동네 가게의 빈 시간을 골라 바로 예약하세요.</p>
      </header>

      {/* 가게 목록과 '내 예약 보기'를 한 묶음으로 두어, 목록 바로 아래에 버튼이 오게 한다 */}
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">시범 가게</h2>
          {/* 가게 목록은 Supabase에서 매번 새로 읽으므로 <Suspense> 안에 둔다 (Cache Components 규칙). */}
          <Suspense fallback={<p className="text-muted">가게 목록을 불러오는 중이에요…</p>}>
            <ShopList />
          </Suspense>
        </section>

        {/* 손님이 찾기 쉽게 테두리 버튼으로 둔다. 말로 찾기의 버튼과 같은 모양이고, 높이는 44px 이상이다 */}
        <Link
          href="/my-booking"
          className="flex min-h-11 items-center justify-center rounded-xl border-2 border-brand px-4 py-3 font-semibold text-brand hover:bg-brand-soft"
        >
          내 예약 보기
        </Link>
      </div>

      {/* 사장님 로그인은 손님 눈에 덜 띄게 화면 맨 아래에 얇은 선으로 나누어 작은 글자로 둔다.
          mt-auto: 남는 높이를 위에 두어 화면 맨 아래로 내린다. 누르는 영역은 그대로 44px이다.
          이미 로그인했으면 사장님 화면이 바로 열리고, 아니면 로그인 화면으로 간다. */}
      <footer className="mt-auto border-t border-line pt-2">
        <Link href="/owner" className="inline-flex min-h-11 items-center text-sm text-muted">
          사장님 로그인
        </Link>
      </footer>
    </main>
  );
}

async function ShopList() {
  const shops = await getShops();
  return (
    <ul className="flex flex-col gap-3">
      {shops.map((shop) => (
        <li key={shop.id}>
          {/* 오른쪽 '›' 표시로 눌러서 들어가는 카드인 것을 알린다 (그림이라 링크 이름은 그대로다) */}
          <Link
            href={`/shops/${shop.id}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-line p-4 hover:border-brand"
          >
            <span className="flex flex-col gap-1">
              <span className="text-xl font-semibold">{shop.name}</span>
              <span className="text-sm text-muted">{shop.kind}</span>
            </span>
            <ChevronIcon className="size-5 text-brand" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
