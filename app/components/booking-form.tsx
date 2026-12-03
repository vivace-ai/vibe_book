"use client";

// 예약 입력 틀: 고른 내용(children) + '예약하는 분' 칸(이름, 휴대폰 번호, 개인정보 동의) + 예약하기 버튼.
//
// - 하는 일: 시작 시각(children 안의 name="start" 라디오)·이름·휴대폰 번호·동의를 검사하고,
//   틀린 칸 바로 아래에 한국어 안내를 보여 준다. 시작 시각 안내는 children 바로 아래에 나온다.
//   예약하기를 눌렀을 때 틀린 곳이 있으면 보내지 않고 첫 번째 틀린 칸으로 커서를 옮긴다.
// - 다 맞으면 서버 액션(action)으로 보낸다. 값은 요청 본문(POST)으로만 가고 주소에는 실리지 않는다.
//   서버가 다시 검사하고 저장한다. 서버가 돌려준 안내(state.error)는 예약하기 버튼 바로 위에 보여 준다.
//   보내는 동안에는 버튼을 잠가 두 번 눌러 두 번 저장되지 않게 한다.
// - 브라우저 기본 검사 말풍선은 끈다(noValidate). 모든 안내를 이 부품이 한국어로 보여 준다.
// - 동의 문구에 보관 기간은 쓰지 않는다. 명세서(docs/spec.md)에서 아직 정하지 않았다.
// - 시작 시각을 고르면 '예약하기' 바로 위에 고른 내용(날짜·시각·서비스)을 다시 보여 준다(16장).
//   아래로 내려 이름을 쓰는 동안 고른 칸이 화면 밖으로 사라지기 때문이다.
//   화면 테스트가 dl/dt, role="alert", role="status"로 다른 곳을 찾으므로 이 줄에는 그런 것을 쓰지 않는다.
// - 고른 시간 줄에는 끝나는 시각도 붙인다("23:30 ~ 다음 날 00:30", lib/slots.ts의 formatSlotEnd). 칸의 글자는 그대로다.
//   자정을 넘은 칸은 칸 글자("5일(토) 00:30")에 날짜가 있으므로 앞의 영업일 날짜를 빼서 날짜가 두 번 나오지 않게 한다.

import {
  useActionState,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { CheckIcon } from "@/components/icons";
import { checkName, checkPhone, formatPhone, NAME_MAX } from "@/lib/booking-rules";
import { formatSlotEnd } from "@/lib/slots";

/** 서버 액션이 돌려주는 값 (app/shops/[shopId]/book/actions.ts의 BookingState와 같은 모양) */
type ServerState = { error?: string };

type Field = "start" | "name" | "phone" | "consent";
type Errors = Partial<Record<Field, string>>;
/** 화면에 놓인 차례 (첫 번째 틀린 칸을 찾을 때 쓴다) */
const FIELD_ORDER: Field[] = ["start", "name", "phone", "consent"];
const SLOT_NAME = "start";

function validate(slotChosen: boolean, name: string, phone: string, consent: boolean): Errors {
  const errors: Errors = {};
  if (!slotChosen) errors.start = "시작 시각을 골라 주세요.";
  errors.name = checkName(name);
  errors.phone = checkPhone(phone);
  if (!consent) errors.consent = "개인정보 수집·이용에 동의해야 예약할 수 있어요.";
  return errors;
}

const inputClass = (invalid: boolean) =>
  `min-h-11 rounded-lg border bg-transparent px-3 py-2 text-base ${
    invalid ? "border-red-600 dark:border-red-400" : "border-line"
  }`;

function ErrorText({ id, message, className = "" }: { id: string; message?: string; className?: string }) {
  if (!message) return null;
  return (
    <p id={id} className={`text-sm text-red-600 dark:text-red-400 ${className}`}>
      {message}
    </p>
  );
}

export function BookingForm({
  action,
  children,
  summary,
}: {
  action: (state: ServerState, formData: FormData) => Promise<ServerState>;
  children: ReactNode;
  /** 고른 내용 줄에 시각과 함께 보여 줄 날짜와 서비스(또는 이용 시간), 끝나는 시각을 셀 길이(분) */
  summary?: { date: string; option: string; minutes: number };
}) {
  const id = useId();
  const [serverState, formAction, pending] = useActionState(action, {});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  // 시작 시각 라디오는 children(서버에서 그린 부품) 안에 있으므로, form의 change 이벤트로 고른 여부를 따라간다.
  const [slotChosen, setSlotChosen] = useState(false);
  // 고른 칸의 글자 (예: "16:30"). 칸 안의 체크 표시는 글자가 없는 그림이라 섞이지 않는다.
  const [slotLabel, setSlotLabel] = useState("");
  // 고른 칸의 시작(영업일 0시부터 분). 라디오의 value다.
  const [slotStart, setSlotStart] = useState<number>();
  // 예약하기를 한 번 누르기 전에는 안내를 보여 주지 않는다 (치는 도중에 빨간 글씨가 뜨지 않게).
  const [submitted, setSubmitted] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);

  const errors = submitted ? validate(slotChosen, name, phone, consent) : {};
  // 영업일 0시부터 24시간(1440분) 넘은 칸은 자정을 넘은 칸이고, 칸 글자에 실제 날짜가 붙어 있다(lib/slots.ts의 formatSlot).
  const labelHasDate = slotStart !== undefined && slotStart >= 24 * 60;
  const errorId = (field: Field) => `${id}-${field}-error`;
  const describe = (field: Field) => (errors[field] ? errorId(field) : undefined);

  function handleChange(event: FormEvent<HTMLFormElement>) {
    const target = event.target as HTMLInputElement;
    if (target.name === SLOT_NAME) {
      setSlotChosen(target.checked);
      setSlotLabel(target.checked ? (target.closest("label")?.textContent?.trim() ?? "") : "");
      setSlotStart(target.checked ? Number(target.value) : undefined);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const chosen = new FormData(form).get(SLOT_NAME) !== null;
    setSlotChosen(chosen);
    const found = validate(chosen, name, phone, consent);
    const firstWrong = FIELD_ORDER.find((field) => found[field]);
    if (!firstWrong) return;

    event.preventDefault(); // 서버로 보내지 않는다
    setSubmitted(true);
    const target =
      firstWrong === "start"
        ? form.querySelector<HTMLInputElement>(`input[name="${SLOT_NAME}"]`)
        : { name: nameRef, phone: phoneRef, consent: consentRef }[firstWrong].current;
    // 마우스로 눌렀을 때도 커서 테두리가 보이게 focusVisible을 켠다.
    target?.focus({ focusVisible: true } as FocusOptions);
  }

  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      onChange={handleChange}
      noValidate
      className="flex flex-col gap-6"
    >
      {children}
      {/* 시작 시각 안내: children의 마지막인 시간 칸 묶음 바로 아래에 붙인다 */}
      <ErrorText id={errorId("start")} message={errors.start} className="-mt-4" />

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-semibold">4. 예약하는 분</legend>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-name`} className="text-sm">
            이름
          </label>
          <input
            id={`${id}-name`}
            name="name"
            ref={nameRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={NAME_MAX}
            autoComplete="name"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describe("name")}
            className={inputClass(!!errors.name)}
          />
          <ErrorText id={errorId("name")} message={errors.name} />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-phone`} className="text-sm">
            휴대폰 번호
          </label>
          <input
            id={`${id}-phone`}
            name="phone"
            ref={phoneRef}
            value={phone}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPhone(formatPhone(e.target.value))}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="010-0000-0000"
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={describe("phone")}
            className={inputClass(!!errors.phone)}
          />
          <ErrorText id={errorId("phone")} message={errors.phone} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="rounded-lg bg-foreground/5 px-3 py-2 text-sm text-muted">
            <p className="font-semibold text-foreground">개인정보 수집·이용 안내</p>
            <dl className="mt-1 grid grid-cols-[4rem_1fr] gap-y-1">
              <dt>받는 항목</dt>
              <dd>이름, 휴대폰 번호</dd>
              <dt>쓰는 곳</dt>
              <dd>예약 확인, 가게의 연락</dd>
            </dl>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              ref={consentRef}
              name="consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={describe("consent")}
              className="size-5 shrink-0 accent-brand"
            />
            개인정보 수집·이용에 동의해요 (필수)
          </label>
          <ErrorText id={errorId("consent")} message={errors.consent} />
        </div>
      </fieldset>

      {summary && slotChosen && slotLabel && (
        <p className="flex items-start gap-2 rounded-lg border border-point bg-point-soft px-3 py-2 text-sm">
          <CheckIcon className="mt-0.5 size-4 text-point" />
          <span>
            <span className="font-semibold">고른 시간</span> {!labelHasDate && `${summary.date} `}
            {slotLabel}
            {slotStart !== undefined && ` ~ ${formatSlotEnd(slotStart, summary.minutes)}`}
            {summary.option && ` · ${summary.option}`}
          </span>
        </p>
      )}

      {serverState.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {serverState.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-50"
      >
        {pending ? "예약하는 중이에요…" : "예약하기"}
      </button>
    </form>
  );
}
