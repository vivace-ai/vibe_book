"use client";

// 내 예약 찾기 입력 틀, 결과, 예약 취소.
// - 예약 번호와 휴대폰 번호를 서버 액션(action)으로 보낸다. 주소에는 실리지 않는다.
// - 이 부품이 가진 데이터는 서버가 돌려준 예약 하나뿐이다. 예약 목록이나 출입 비밀번호를 미리 받아 두지 않는다.
// - 두 칸의 값은 이 부품이 직접 들고 있다(useState). React는 서버 액션을 마친 form을 처음 상태로 되돌리는데,
//   부품이 들고 있는 값은 건드리지 않는다. 그래서 찾지 못해도 넣은 값이 남아 틀린 칸만 고치면 된다.
//   (서버가 받은 값을 되돌려 주는 방법은 쓰지 않는다. 휴대폰 번호가 응답에 실려 다시 브라우저로 오기 때문이다.)
// - 예약 바꾸기·취소: 찾을 때 쓴 두 번호(query)를 기억해 두었다가 다시 보낸다. 서버가 다시 확인한다.
//   취소는 누르자마자 하지 않고 "정말 취소할까요?"로 한 번 더 묻는다.
//   바꾸기는 이 화면 안에 바꾸기 칸(BookingChangePanel)을 펼친다.
// - 화면이 준비되기 전(자바스크립트가 동작하기 전)에는 '예약 찾기'를 누를 수 없다.
//   그때 보내면 브라우저가 form을 직접 보내 onSubmit이 실행되지 않는다. 예약은 찾지만 두 번호를 기억하지 못한다
//   (2026-12-01 확인). 그러면 바꾸기·취소 때 빈 번호를 보내게 된다.

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { BookingChangePanel } from "@/components/booking-change-panel";
import { CheckIcon, CrossIcon, KeyIcon } from "@/components/icons";
import { formatPhone } from "@/lib/booking-rules";
import { loadChangeChoices, type MyBookingState, type NoticeTone } from "@/app/my-booking/actions";
import type { ChangeChoices, MyBooking } from "@/lib/bookings";

type Action = (state: MyBookingState, formData: FormData) => Promise<MyBookingState>;
type Query = { number: string; phone: string };

// 막혔을 때의 안내. 예약이 있는지, 어느 번호가 틀렸는지 알리지 않는다.
const BLOCKED = "여러 번 확인해서 잠시 막혔어요. 15분 뒤에 다시 해 주세요. 그래도 안 되면 조금 더 기다려 주세요.";
const UNCHANGED = "이번 요청으로 예약은 바뀌거나 취소되지 않았어요.";
const FAILED = "처리하는 중에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.";

const subscribeToNothing = () => () => {};

// 입력 칸: 휴대폰에서 누르기 쉽게 44px 이상, 테두리는 바탕 위 3:1 이상(--line)
const inputClass = "min-h-11 rounded-lg border border-line bg-transparent px-3 py-2 text-base";

// 서버가 돌려준 안내의 생김새(16장). 성공은 청록 테두리와 체크, 하지 못했으면 빨강 테두리와 X 표시.
// 색만으로 나누지 않도록 표시를 함께 붙인다. 안내는 지금처럼 role="status" 하나다(화면 테스트 E5가 찾는다).
const NOTICE_STYLE: Record<NoticeTone, string> = {
  done: "border border-brand bg-brand-soft",
  info: "bg-foreground/5",
  notDone: "border border-red-600 dark:border-red-400",
};

/** 화면이 준비됐는지. 서버가 만든 화면에서는 false이고, 브라우저에서 React가 동작하기 시작하면 true가 된다. */
function useReady(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export function MyBookingForm({ action }: { action: Action }) {
  const ready = useReady();
  const [state, formAction, pending] = useActionState(action, { kind: "idle" });
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  // 마지막으로 '예약 찾기'에 쓴 두 번호 (취소할 때 다시 보낸다)
  const [query, setQuery] = useState<Query>({ number: "", phone: "" });

  return (
    <>
      <form
        action={formAction}
        onSubmit={(event) => {
          // 화면이 들고 있던 값(number, phone)이 아니라, 지금 서버로 보내는 값을 기억한다.
          const sent = new FormData(event.currentTarget);
          setQuery({ number: text(sent, "number"), phone: text(sent, "phone") });
        }}
        className="flex flex-col gap-3"
      >
        <label className="flex flex-col gap-1 text-sm">
          예약 번호
          <input
            name="number"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            required
            placeholder="예: K7QX-3P9M"
            autoComplete="off"
            autoCapitalize="characters"
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          휴대폰 번호
          <input
            name="phone"
            value={phone}
            onChange={(e) => setPhone(formatPhone(e.target.value))}
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="010-0000-0000"
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={!ready || pending}
          className="rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-50"
        >
          {pending ? "처리하는 중이에요…" : "예약 찾기"}
        </button>
      </form>

      {state.kind === "notFound" && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          예약 번호와 휴대폰 번호가 맞는 예약을 찾지 못했어요. 다시 확인해 주세요.
        </p>
      )}
      {state.kind === "blocked" && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {state.unchanged ? `${BLOCKED} ${UNCHANGED}` : BLOCKED}
        </p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {FAILED}
        </p>
      )}
      {state.kind === "found" && (
        // 서버가 새 결과를 돌려주면(찾기·바꾸기·취소) 펼친 칸을 닫고 처음으로 되돌린다
        <BookingDetail
          key={JSON.stringify(state)}
          booking={state.booking}
          notice={state.notice}
          noticeTone={state.noticeTone ?? "info"}
          query={query}
          formAction={formAction}
          pending={pending}
        />
      )}
    </>
  );
}

function BookingDetail({
  booking,
  notice,
  noticeTone,
  query,
  formAction,
  pending,
}: {
  booking: MyBooking;
  notice?: string;
  noticeTone: NoticeTone;
  query: Query;
  formAction: (formData: FormData) => void;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [choices, setChoices] = useState<ChangeChoices | null>(null);
  const [changeError, setChangeError] = useState<string>();
  const [opening, startOpening] = useTransition();
  const confirmed = booking.status === "확정";

  // 서비스·날짜에 맞는 바꾸기 선택지를 서버에서 받아 온다 (두 번호를 FormData에 담아 함께 보낸다)
  async function loadChoices(optionId?: string, date?: string) {
    const formData = new FormData();
    formData.set("number", query.number);
    formData.set("phone", query.phone);
    if (optionId) formData.set("option", optionId);
    if (date) formData.set("date", date);
    const next = await loadChangeChoices(formData);
    setChoices(next.kind === "ok" ? next.choices : null);
    setChangeError(
      {
        ok: undefined,
        unavailable: `바꿀 수 없어요. 이미 취소된 예약이거나 마감(${booking.cancelDeadline})이 지났어요.`,
        blocked: `${BLOCKED} ${UNCHANGED}`,
        error: FAILED,
      }[next.kind],
    );
  }

  return (
    <section
      className={`flex flex-col gap-4 rounded-xl border p-4 ${confirmed ? "border-line" : "border-dashed border-line"}`}
    >
      {notice && (
        <p role="status" className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${NOTICE_STYLE[noticeTone]}`}>
          {noticeTone === "done" && <CheckIcon className="mt-0.5 size-4 text-brand" />}
          {noticeTone === "notDone" && <CrossIcon className="mt-0.5 size-4 text-red-600 dark:text-red-400" />}
          <span>{notice}</span>
        </p>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">{booking.shopName}</h2>
        {/* 확정은 청록 바탕에 체크, 취소는 점선 테두리에 X. 글자("확정", "취소")는 따로 둔다(화면 테스트가 글자로 찾는다). */}
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm ${
            confirmed
              ? "bg-brand-soft font-semibold text-brand"
              : "border border-dashed border-line text-muted"
          }`}
        >
          {confirmed ? <CheckIcon className="size-3.5" /> : <CrossIcon className="size-3.5" />}
          {booking.status}
        </span>
      </div>

      <dl className="grid grid-cols-[5rem_1fr] gap-y-2">
        <dt className="text-muted">예약 번호</dt>
        <dd className="font-mono">{booking.number}</dd>
        <dt className="text-muted">예약한 분</dt>
        <dd>{booking.customerName}</dd>
        <dt className="text-muted">날짜</dt>
        <dd>{booking.date}</dd>
        <dt className="text-muted">시간</dt>
        <dd>{booking.time}</dd>
        <dt className="text-muted">{booking.whatLabel}</dt>
        <dd>{booking.what}</dd>
      </dl>

      {/* 출입 비밀번호와 그 안내는 청록 테두리·바탕에 열쇠 표시로 눈에 띄게 둔다(16장). 보여 주는 조건과 글자는 그대로다.
          번호는 따로 한 줄에 둔다(화면 테스트가 번호 글자를 정확히 찾는다). */}
      {booking.doorCode && (
        <div className="flex items-center gap-3 rounded-xl border-2 border-brand bg-brand-soft p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
            <KeyIcon className="size-6" />
          </span>
          <div>
            <p className="text-sm font-semibold text-brand">출입 비밀번호</p>
            <p className="font-mono text-3xl font-bold tracking-widest">{booking.doorCode}</p>
          </div>
        </div>
      )}

      {booking.doorCodeNotice && (
        <div className="flex items-start gap-3 rounded-xl border border-brand bg-brand-soft p-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
            <KeyIcon className="size-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-brand">출입 비밀번호</p>
            <p>{booking.doorCodeNotice}</p>
          </div>
        </div>
      )}

      {confirmed && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            {booking.canCancel
              ? `${booking.cancelDeadline}까지 바꾸거나 취소할 수 있어요.`
              : `마감(${booking.cancelDeadline})이 지나 바꾸거나 취소할 수 없어요.`}
          </p>
          {changeError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {changeError}
            </p>
          )}

          {choices ? (
            <BookingChangePanel
              booking={booking}
              choices={choices}
              query={query}
              formAction={formAction}
              pending={pending}
              onPick={(optionId, date) => loadChoices(optionId, date)}
              onClose={() => setChoices(null)}
            />
          ) : confirming ? (
            <form action={formAction} className="flex flex-col gap-2 rounded-lg border border-red-600/40 p-3 dark:border-red-400/40">
              <input type="hidden" name="intent" value="cancel" />
              <input type="hidden" name="number" value={query.number} />
              <input type="hidden" name="phone" value={query.phone} />
              <p className="font-semibold">정말 취소할까요?</p>
              <p className="text-sm text-muted">취소한 예약은 되돌릴 수 없어요.</p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={pending}
                  className="min-h-11 flex-1 rounded-lg bg-red-600 px-3 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {pending ? "취소하는 중이에요…" : "취소하기"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirming(false)}
                  className="min-h-11 flex-1 rounded-lg border border-line px-3 py-2"
                >
                  그만두기
                </button>
              </div>
            </form>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!booking.canChange || opening}
                onClick={() => startOpening(() => loadChoices())}
                className="min-h-11 flex-1 rounded-lg border border-line px-3 py-2 disabled:border-dashed disabled:text-muted"
              >
                {opening ? "불러오는 중이에요…" : "예약 바꾸기"}
              </button>
              <button
                type="button"
                disabled={!booking.canCancel}
                onClick={() => setConfirming(true)}
                className="min-h-11 flex-1 rounded-lg border border-line px-3 py-2 disabled:border-dashed disabled:text-muted"
              >
                예약 취소
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
