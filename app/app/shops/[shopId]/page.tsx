import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { formatDuration } from "@/lib/mock-data";
import { getShop } from "@/lib/shops";
import { describeHours } from "@/lib/slots";

export async function generateMetadata({
  params,
}: PageProps<"/shops/[shopId]">): Promise<Metadata> {
  const { shopId } = await params;
  const shop = await getShop(shopId);
  return { title: shop ? `${shop.name} - 단골` : "가게를 찾을 수 없어요 - 단골" };
}

/** 일곱 요일의 영업시간 글이 모두 같은지 */
function sameEveryDay(hours: { text: string }[]): boolean {
  return hours.every(({ text }) => text === hours[0].text);
}

// 주소에서 읽는 값(params)과 Supabase에서 읽는 가게 정보는 <Suspense> 안에서 읽는다 (Cache Components 규칙).
export default function ShopPage({ params }: PageProps<"/shops/[shopId]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      {/* 누르는 영역은 44px로 넓히고, 음수 여백으로 보이는 간격은 그대로 둔다 */}
      <Link
        href="/"
        className="-my-3 inline-flex min-h-11 items-center self-start text-sm text-muted"
      >
        ← 처음으로
      </Link>
      <Suspense fallback={<p className="text-muted">가게 정보를 불러오는 중이에요…</p>}>
        <ShopContent params={params} />
      </Suspense>
    </main>
  );
}

async function ShopContent({ params }: Pick<PageProps<"/shops/[shopId]">, "params">) {
  const { shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) notFound();
  const hours = describeHours(shop);

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted">{shop.kind}</p>
        <h1 className="text-3xl font-bold">{shop.name}</h1>
        <p className="text-foreground/80">{shop.intro}</p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          {shop.lengthMode === "service" ? "서비스" : "이용 시간"}
        </h2>
        {shop.options.length === 0 ? (
          <p className="text-muted">지금은 예약을 받는 서비스가 없어요.</p>
        ) : shop.lengthMode === "service" ? (
          <ul className="divide-y divide-foreground/10 rounded-xl border border-line">
            {shop.options.map((option) => (
              <li key={option.id} className="flex justify-between px-4 py-3">
                <span>{option.name}</span>
                <span className="text-muted">{formatDuration(option.minutes)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-foreground/80">
            {formatDuration(shop.options[0].minutes)}부터 30분 단위로 골라 예약합니다 (최대{" "}
            {formatDuration(shop.options[shop.options.length - 1].minutes)}).
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">영업시간</h2>
        {/* 모든 요일이 같으면 "매일" 한 줄로 줄인다(16장). 하루라도 다르면 요일마다 보여 준다. */}
        <dl className="grid grid-cols-[3rem_1fr] gap-y-1">
          {sameEveryDay(hours) ? (
            <>
              <dt className="text-muted">매일</dt>
              <dd className={hours[0].text === "쉬는 날" ? "text-red-600 dark:text-red-400" : undefined}>
                {hours[0].text}
              </dd>
            </>
          ) : (
            hours.map(({ day, text }) => (
              <div key={day} className="contents">
                <dt className="text-muted">{day}</dt>
                <dd className={text === "쉬는 날" ? "text-red-600 dark:text-red-400" : undefined}>
                  {text}
                </dd>
              </div>
            ))
          )}
        </dl>
        {shop.hasDoorCode && (
          <p className="text-sm text-muted">
            직원 없이 운영해서, 예약이 확정된 분께만 이용 당일 0시부터 내 예약 화면에서 출입 비밀번호를 알려 드립니다.
          </p>
        )}
      </section>

      <Link
        href={`/shops/${shop.id}/book`}
        className="rounded-xl bg-brand px-4 py-3 text-center font-semibold text-on-brand"
      >
        예약하기
      </Link>
    </>
  );
}
