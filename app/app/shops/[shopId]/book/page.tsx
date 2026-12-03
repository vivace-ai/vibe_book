import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingForm } from "@/components/booking-form";
import { TextSearchForm } from "@/components/text-search-form";
import { TimeSlotPicker } from "@/components/time-slot-picker";
import { CheckIcon } from "@/components/icons";
import { formatDuration } from "@/lib/mock-data";
import { getTakenRanges } from "@/lib/bookings";
import { getOption, getShop, optionSeen, type Shop } from "@/lib/shops";
import {
  allSlots,
  bookingDays,
  businessDaysIn,
  dawnButtonDay,
  findDateProblem,
  formatClock,
  formatDate,
  formatDateWithYear,
  formatShortDate,
  getAvailableSlots,
  isClosed,
  isValidDate,
  nowInSeoul,
  slotsInBand,
  slotsOnDate,
  type Slot,
} from "@/lib/slots";
import { findTimeBand } from "@/lib/text-search-rules";
import { createBooking } from "./actions";
import { findByText } from "./find-actions";

export async function generateMetadata({
  params,
}: PageProps<"/shops/[shopId]/book">): Promise<Metadata> {
  const { shopId } = await params;
  const shop = await getShop(shopId);
  return { title: shop ? `${shop.name} 예약 - 단골` : "가게를 찾을 수 없어요 - 단골" };
}

// 주소에서 읽는 값(params, searchParams)과 Supabase에서 읽는 가게 정보는 모두 <Suspense> 안에서 읽는다 (Cache Components 규칙).
export default function BookPage({ params, searchParams }: PageProps<"/shops/[shopId]/book">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      <Suspense fallback={<p className="text-muted">빈 시간을 불러오는 중이에요…</p>}>
        <BookContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function BookContent({ params, searchParams }: PageProps<"/shops/[shopId]/book">) {
  const { shopId } = await params;
  const shop = await getShop(shopId);
  if (!shop) notFound();

  return (
    <>
      {/* 누르는 영역은 44px로 넓히고, 음수 여백으로 보이는 간격은 그대로 둔다 */}
      <Link
        href={`/shops/${shop.id}`}
        className="-my-3 inline-flex min-h-11 items-center self-start text-sm text-muted"
      >
        ← {shop.name}
      </Link>
      <h1 className="text-3xl font-bold">{shop.name} 예약</h1>
      <BookingSteps shop={shop} searchParams={searchParams} />
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** 빈 칸들의 시작 시각: "00:00~01:00에 시작", 하나면 "00:00에 시작" */
function startRange(slots: Slot[]): string {
  const from = formatClock(slots[0].start);
  const to = formatClock(slots[slots.length - 1].start);
  return `${from === to ? from : `${from}~${to}`}에 시작`;
}

async function BookingSteps({
  shop,
  searchParams,
}: {
  shop: Shop;
  searchParams: PageProps<"/shops/[shopId]/book">["searchParams"];
}) {
  const query = await searchParams;
  if (shop.options.length === 0) {
    return <p className="text-muted">지금은 예약을 받는 서비스가 없어요.</p>;
  }
  await connection();
  const now = nowInSeoul(new Date());

  const days = bookingDays(shop, now);

  const option = getOption(shop, first(query.option));
  const queryDate = first(query.date);
  /** 손님이 버튼으로 고른 영업일 */
  const picked = isValidDate(queryDate) && days.includes(queryDate) ? queryDate : undefined;

  // 말로 찾은 값(F-15)은 found=1일 때만 쓴다. 주소는 누구나 고칠 수 있으므로 여기서 다시 확인한다.
  // - on: 문장에서 찾은 달력 날짜. 날짜 버튼을 누르면 없어진다.
  // - time: 시간대. 날짜 버튼을 누르면 새벽만 해제한다. 버튼의 날짜는 영업일이라 그 새벽이 다음 날이기 때문이다.
  const found = first(query.found) === "1";
  const queryOn = first(query.on);
  const on = found && isValidDate(queryOn) ? queryOn : undefined;
  const queryBand = found ? findTimeBand(first(query.time)) : undefined;
  const band = queryBand?.id === "dawn" && picked && !on ? undefined : queryBand;

  const href = (next: { option?: string; date?: string; time?: string; on?: string }) => {
    const p = new URLSearchParams();
    if (next.option) p.set("option", next.option);
    if (next.date) p.set("date", next.date);
    if (next.time) p.set("time", next.time);
    if (next.on) p.set("on", next.on);
    if (found) p.set("found", "1");
    return `/shops/${shop.id}/book?${p}`;
  };

  // 휴대폰에서 손가락으로 누르기 쉽게 버튼 높이를 44px(min-h-11) 이상으로 둔다.
  // 고른 버튼에는 aria-current를 붙여, 화면 읽기 프로그램도 "지금 고른 것"이라고 읽게 한다.
  // 고른 것은 호박색 바탕·두 겹 테두리·굵은 글자에 글자 뒤 체크 표시(chipMark)를 붙인다. 누르는 버튼(청록)과 겹치지 않는다.
  const chip = (selected: boolean) =>
    `inline-flex min-h-11 items-center gap-1 rounded-lg border px-3 py-2 text-sm ${
      selected
        ? "border-point bg-point-soft font-semibold ring-1 ring-point"
        : "border-line hover:border-foreground"
    }`;
  const chipMark = (selected: boolean) => selected && <CheckIcon className="size-4 text-point" />;

  const optionLabel =
    option && (shop.lengthMode === "service" ? `${option.name}(${formatDuration(option.minutes)})` : option.name);

  // 빈 시간을 볼 영업일을 정한다.
  // - 문장에서 찾은 날짜와 시간대가 모두 있으면 영업시간으로 영업일을 계산한다(둘일 수 있다). 열지 않으면 찾은 날짜로 본다.
  // - 시간대가 비어 있으면 찾은 날짜를 영업일로 본다. 찾은 날짜가 없으면 버튼으로 고른 날짜를 쓴다.
  const openDays = on && band ? businessDaysIn(shop, on, band) : [];
  const searchDays = openDays.length > 0 ? openDays : on ? [on] : picked ? [picked] : [];
  const bookableDays = on ? searchDays.filter((d) => days.includes(d) && !isClosed(shop, d)) : searchDays;
  const matching = (day: string, slots: Slot[]) => {
    if (!band) return slots;
    return on ? slotsOnDate(slots, day, on, band) : slotsInBand(slots, band);
  };

  // 빈 칸은 저장된 확정 예약을 빼고 계산한다 (서비스와 날짜를 정한 뒤에만 읽는다).
  const candidates = await Promise.all(
    bookableDays.map(async (day) => ({
      day,
      slots: option
        ? matching(day, getAvailableSlots(shop, option.minutes, day, now, await getTakenRanges(shop, day)))
        : [],
    })),
  );
  const withSlots = candidates.filter((c) => c.slots.length > 0);
  // 빈 시간이 두 영업일에 모두 있으면 손님이 고르게 한다. 고른 영업일(date)이 있으면 그 영업일만 보여 준다.
  const chosen = on && band ? withSlots.find((c) => c.day === picked) : undefined;
  const choices = !chosen && withSlots.length > 1 ? withSlots : [];
  const onlyOne = (list: typeof candidates) => (list.length === 1 ? list[0] : undefined);
  const selected = chosen ?? onlyOne(withSlots) ?? (withSlots.length === 0 ? onlyOne(candidates) : undefined);
  const date = selected?.day;
  const slots = selected?.slots ?? [];

  // 말로 찾은 조건으로 예약할 수 없는 까닭. 앱이 다른 날짜나 시간대로 바꾸지 않고, 손님이 바꾸게 한다.
  const dateProblem = on ? findDateProblem(shop, on, band, days, now) : undefined;
  let problem: string | undefined;
  if (dateProblem) {
    problem = {
      past: band ? "이미 지난 시간이에요." : "이미 지난 날짜예요.",
      tooFar: `지금은 ${formatDateWithYear(days[days.length - 1], now.date)}까지 예약할 수 있어요.`,
      closed: "쉬는 날이에요.",
      notOpen: "이 시간대에는 영업하지 않아요.",
    }[dateProblem];
  } else if (found && option && candidates.length > 0 && withSlots.length === 0) {
    const fits = candidates.some((c) => matching(c.day, allSlots(shop, option.minutes, c.day)).length > 0);
    problem = fits
      ? "조건에 맞는 빈 시간이 없어요."
      : `${optionLabel}에 맞춰 영업시간 안에 끝낼 수 있는 시작 시각이 없어요.`;
  }

  // 이해한 내용: 빈 시간이나 영업일 버튼이 나오면 그 바로 위(3번)에, 아니면 입력 칸 아래에 보여 준다.
  const optionKind = shop.lengthMode === "service" ? "서비스" : "이용 시간";
  const showInTimes = choices.length > 0 || !!(option && date);
  const businessDay = date ?? (searchDays.length === 1 ? searchDays[0] : undefined);
  const previousDay = !band && date ? dawnButtonDay(shop, date, days) : undefined;
  const understood = found && (
    <div id="found" className="flex scroll-mt-4 flex-col gap-3 rounded-lg bg-foreground/5 px-3 py-3 text-sm">
      <div>
        <h3 className="font-semibold">이해한 내용</h3>
        <p className="text-muted">맞는지 확인해 주세요. 버튼으로 바꾸면 여기도 함께 바뀌어요.</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {on && (openDays.length > 1 || (businessDay && businessDay !== on)) ? (
          <>
            <dt>실제 날짜</dt>
            <dd>{formatDateWithYear(on, now.date)}</dd>
            <dt>예약 화면의 날짜(영업일)</dt>
            <dd>{businessDay ? formatDateWithYear(businessDay, now.date) : "아직 정하지 않았어요."}</dd>
          </>
        ) : (
          <>
            <dt>날짜</dt>
            <dd>
              {businessDay
                ? formatDateWithYear(businessDay, now.date)
                : "하나로 정하지 못했어요. 날짜를 골라 주세요."}
            </dd>
          </>
        )}
        <dt>시간대</dt>
        <dd>
          {band
            ? band.name
            : picked && !on
              ? "모든 시간"
              : "찾지 못해서 모든 시간에서 찾아요. 정확한 시각으로는 아직 찾을 수 없어요."}
        </dd>
        <dt>{optionKind}</dt>
        <dd>{optionLabel ?? `정하지 못했어요. ${optionKind === "서비스" ? "서비스를" : "이용 시간을"} 골라 주세요.`}</dd>
      </dl>
      {problem && <p className="font-semibold">{problem} 다른 조건으로 바꿔 주세요.</p>}
      {date && previousDay && (
        <p>
          {formatShortDate(date)} 새벽은 {formatShortDate(previousDay)} 버튼에 있어요.
        </p>
      )}
      {band && date && (
        <div className="flex flex-wrap items-center gap-2">
          <Link href={href({ option: option?.id, date })} className={chip(false)} scroll={false}>
            모든 시간 보기
          </Link>
          <span>{formatDateWithYear(date, now.date)} 영업일</span>
        </div>
      )}
    </div>
  );

  return (
    <>
      <TextSearchForm action={findByText} shopId={shop.id} lengthMode={shop.lengthMode} />
      {!showInTimes && understood}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          1. {shop.lengthMode === "service" ? "서비스 고르기" : "이용 시간 고르기"}
        </h2>
        <div className="flex flex-wrap gap-2">
          {shop.options.map((o) => (
            <Link
              key={o.id}
              // 문장에서 찾은 날짜가 있으면 영업일을 다시 확인한다. 버튼으로 고른 영업일은 바꾸지 않는다.
              href={href({ option: o.id, date: on ? undefined : picked, time: band?.id, on })}
              className={chip(o.id === option?.id)}
              aria-current={o.id === option?.id ? "true" : undefined}
              scroll={false}
            >
              {shop.lengthMode === "service" ? `${o.name} · ${formatDuration(o.minutes)}` : o.name}
              {chipMark(o.id === option?.id)}
            </Link>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">2. 날짜 고르기</h2>
        <div className="flex flex-wrap gap-2">
          {days.map((d, i) => {
            // 첫 날과 매달 1일에는 달을 붙여, 30일 다음에 1일이 와도 달이 바뀐 걸 알 수 있게 한다.
            const label = formatShortDate(d, { withMonth: i === 0 || d.endsWith("-01") });
            return isClosed(shop, d) ? (
              <span
                key={d}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-dashed border-foreground/20 px-3 py-2 text-sm text-muted"
              >
                {label}
                <span className="text-xs">휴무</span>
              </span>
            ) : (
              <Link
                key={d}
                href={href({ option: option?.id, date: d, time: band?.id === "dawn" ? undefined : band?.id })}
                className={chip(d === date)}
                aria-current={d === date ? "true" : undefined}
                scroll={false}
              >
                {label}
                {chipMark(d === date)}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">3. 시작 시각 고르기</h2>
        {showInTimes && understood}
        {option && choices.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm">빈 시간이 두 영업일에 있어요. 영업일을 골라 주세요.</p>
            <div className="flex flex-wrap gap-2">
              {choices.map((c) => (
                <Link
                  key={c.day}
                  href={href({ option: option.id, date: c.day, time: band?.id, on })}
                  className={chip(false)}
                  scroll={false}
                >
                  {startRange(c.slots)} · {formatShortDate(c.day)} 영업일
                </Link>
              ))}
            </div>
          </div>
        ) : !option || !date ? (
          <p className="text-muted">
            {shop.lengthMode === "service" ? "서비스와" : "이용 시간과"} 날짜를 먼저 골라 주세요.
          </p>
        ) : slots.length === 0 ? (
          // 말로 찾았으면 까닭을 이해한 내용에 적으므로 다시 적지 않는다.
          !found && (
            <p className="text-muted">
              {formatDate(date)}에는 고르신 {optionLabel}에 맞는 빈 시간이 없어요.
            </p>
          )
        ) : (
          // '4. 예약하는 분' 칸, 입력 검사, 예약하기 버튼은 BookingForm이 그린다.
          // 예약하기를 누르면 서버 액션(createBooking)이 다시 검사하고 저장한다.
          // summary: 고른 시각과 함께 '예약하기' 바로 위에 다시 보여 줄 날짜·서비스, 끝나는 시각을 셀 길이
          <BookingForm action={createBooking} summary={{ date: formatDate(date), option: optionLabel ?? "", minutes: option.minutes }}>
            <input type="hidden" name="shopId" value={shop.id} />
            <input type="hidden" name="option" value={option.id} />
            <input type="hidden" name="seen" value={optionSeen(option)} />
            <input type="hidden" name="date" value={date} />

            <p className="text-sm text-muted">
              {formatDate(date)} · {optionLabel}
            </p>
            {/* 말로 찾아 날짜가 바뀌면, 다른 날에 골라 둔 시각이 남지 않게 새로 그린다 */}
            <TimeSlotPicker key={found ? date : undefined} slots={slots} />
          </BookingForm>
        )}
      </section>
    </>
  );
}
