import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckIcon, KeyIcon } from "@/components/icons";
import { readReceipt } from "@/lib/booking-receipt";
import { formatDuration } from "@/lib/mock-data";
import { getShop, type Shop } from "@/lib/shops";
import { doorCodeWindow, formatDate, formatSlot, nowInSeoul, toAbsolute } from "@/lib/slots";

export const metadata: Metadata = { title: "예약 완료 - 단골" };

// 예약 완료 화면: 예약한 브라우저의 쿠키에 담긴 예약할 때의 내용을 보여 준다 (lib/booking-receipt.ts).
// - 주소의 예약 번호(예전 주소의 ?number=)는 읽지 않는다. 예약 번호만 알아도 예약 내용이 보이면 안 된다.
// - 쿠키는 사용자가 바꿀 수 있으므로, 쿠키의 값으로 예약이나 출입 비밀번호를 찾지 않는다. 가게의 공개 정보만 Supabase에서 읽는다.
// - 쿠키가 없어도 이미 예약되었을 수 있으므로 다시 예약하라고 안내하지 않는다.
// 주소(params)와 쿠키, Supabase에서 읽는 값은 모두 <Suspense> 안에서 읽는다 (Cache Components 규칙).
export default function DonePage({ params }: Pick<PageProps<"/shops/[shopId]/book/done">, "params">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-muted">예약 내용을 불러오는 중이에요…</p>}>
        <DoneContent params={params} />
      </Suspense>
    </main>
  );
}

async function DoneContent({ params }: Pick<PageProps<"/shops/[shopId]/book/done">, "params">) {
  const { shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) notFound();
  return <Receipt shop={shop} />;
}

async function Receipt({ shop }: { shop: Shop }) {
  const receipt = await readReceipt(shop);

  if (!receipt) {
    return (
      <>
        <h1 className="text-2xl font-bold">여기에서는 예약 내용을 볼 수 없어요</h1>
        <p className="text-muted">
          예약이 안 됐다는 뜻은 아니에요. 적어 둔 예약 번호와 휴대폰 번호로 내 예약에서 확인해 주세요.
        </p>
        <Link
          href="/my-booking"
          className="rounded-xl bg-brand px-4 py-3 text-center font-semibold text-on-brand"
        >
          내 예약 보기
        </Link>
      </>
    );
  }

  // 날짜는 영업일이고, 시작은 영업일 0시부터 분이다 (소리마루의 새벽 칸은 1440보다 크거나 같다)
  const { date, start, minutes, service } = receipt;
  const end = start + minutes;
  // 미용실은 "펌 (2시간)", 연습실은 "1시간"
  const what = service ? `${service} (${formatDuration(minutes)})` : formatDuration(minutes);

  // 연습실 출입 비밀번호 안내 (F-12). 번호 자체는 이 화면에서 읽지도 보여 주지도 않는다.
  let doorCodeNotice: string | undefined;
  if (shop.lengthMode === "customer" && shop.hasDoorCode) {
    const shown = doorCodeWindow(shop, toAbsolute(date, start), toAbsolute(date, end));
    const now = nowInSeoul(new Date());
    const nowAbsolute = toAbsolute(now.date, now.minutes);
    if (nowAbsolute < shown.from) {
      doorCodeNotice = `출입 비밀번호는 ${formatDate(shown.fromDate)} 0시부터 내 예약 화면에서 볼 수 있어요.`;
    } else if (nowAbsolute < shown.until) {
      doorCodeNotice = "출입 비밀번호는 지금 내 예약 화면에서 볼 수 있어요.";
    }
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted">{shop.name}</p>
        {/* 성공 표시: 청록 원 안의 체크(그림이라 제목 글자는 그대로다) */}
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
            <CheckIcon className="size-6" />
          </span>
          <h1 className="text-3xl font-bold">예약이 확정되었어요</h1>
        </div>
        <p className="text-sm text-muted">
          예약할 때의 내용이에요. 지금 내용은 내 예약에서 확인해 주세요.
        </p>
      </header>

      <section className="flex flex-col gap-1 rounded-xl border border-line p-4">
        <p className="text-sm text-muted">예약 번호</p>
        <p className="font-mono text-2xl font-semibold tracking-wider">{receipt.number}</p>
        <p className="text-sm text-muted">
          내 예약을 볼 때 이 번호와 휴대폰 번호가 필요해요.
        </p>
        <p className="text-sm font-semibold">
          이 화면은 예약 후 최대 10분 동안 다시 볼 수 있어요. 예약 번호를 지금 적어 두세요.
        </p>
      </section>

      <dl className="grid grid-cols-[5rem_1fr] gap-y-2">
        <dt className="text-muted">날짜</dt>
        <dd>{formatDate(date)}</dd>
        <dt className="text-muted">시간</dt>
        <dd>
          {formatSlot(date, start)} ~ {formatSlot(date, end)}
        </dd>
        <dt className="text-muted">
          {shop.lengthMode === "service" ? "서비스" : "이용 시간"}
        </dt>
        <dd>{what}</dd>
      </dl>

      {/* 직원이 없는 가게라 출입 비밀번호 안내는 청록 테두리·바탕에 열쇠 표시로 눈에 띄게 둔다(16장). 글자는 그대로다. */}
      {doorCodeNotice && (
        <div className="flex items-start gap-3 rounded-xl border-2 border-brand bg-brand-soft p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
            <KeyIcon className="size-5" />
          </span>
          <p className="self-center font-semibold">{doorCodeNotice}</p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <Link
          href="/my-booking"
          className="rounded-xl bg-brand px-4 py-3 text-center font-semibold text-on-brand"
        >
          내 예약 보기
        </Link>
        {/* 누르는 영역을 44px로 넓힌다 */}
        <Link
          href={`/shops/${shop.id}`}
          className="inline-flex min-h-11 items-center justify-center self-center px-2 text-sm underline underline-offset-4"
        >
          가게 화면으로 돌아가기
        </Link>
      </div>
    </>
  );
}
