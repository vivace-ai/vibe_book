"use client";

// 서비스 정하기 (F-02, 미용실만): 더하기, 고치기, 예약 그만 받기, 다시 받기.
//
// - 서비스는 지우지 않는다. 예약을 그만 받으면 손님이 새로 고를 수 없고, 이미 받은 예약은 그대로다.
// - 값은 서버 액션으로 보낸다. 서버가 로그인, 가게, 서비스 번호, 값을 다시 확인하고 저장한다. 가게 번호는 보내지 않는다.
// - 서버 액션을 form의 action에 바로 넣지 않는다. 넣으면 React가 저장에 실패했을 때도 칸을 비울 수 있어서,
//   입력한 내용과 고른 시간이 사라진다.
// - 저장하는 동안 버튼을 disabled로 끄지 않고, aria-disabled로 알린 뒤 다시 누른 것만 무시한다.
//   버튼을 끄면 키보드 커서를 잃고, 저장한 뒤 '고치기' 버튼으로 돌아갈 수도 없다.
// - 다른 화면에 다녀오면 저장 결과 안내를 지운다.

import { useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { formatDuration } from "@/lib/mock-data";
import {
  checkService,
  isLastActiveService,
  SERVICE_MINUTES,
  SERVICE_NAME_MAX,
  type ServiceInput,
} from "@/lib/shop-rules";

type Service = { id: string; name: string; minutes: number; active: boolean };

/** 서버 액션이 돌려주는 값 (app/owner/settings/actions.ts의 SettingsState와 같은 모양) */
type SettingsState = { saved?: boolean; error?: string };
type Action = (formData: FormData) => Promise<SettingsState>;
type Result = { saved: boolean; text: string };

const secondaryButton =
  "min-h-11 rounded-xl border border-line px-4 py-2 text-sm font-semibold disabled:opacity-50 aria-disabled:opacity-50";

/** 서버 액션을 부르고 결과 안내를 들고 있는다. 저장하는 동안에는 pending이 true다. */
function useSave() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<Result>();
  // 화면이 다시 그려지기 전에 또 누르면 pending이 아직 false일 수 있어서, 바로 바뀌는 ref로도 막는다.
  const saving = useRef(false);

  // 다른 화면으로 옮길 때 저장 결과를 지운다.
  useLayoutEffect(() => () => setResult(undefined), []);

  function save(action: Action, formData: FormData, savedText: string, onSaved?: () => void) {
    if (saving.current) return;
    saving.current = true;
    setResult(undefined);
    startTransition(async () => {
      let state: SettingsState;
      try {
        state = await action(formData);
      } catch {
        state = { error: "저장됐는지 확인하지 못했어요. 화면을 새로 고쳐 확인해 주세요." };
      } finally {
        saving.current = false;
      }
      startTransition(() => {
        setResult(
          state.saved
            ? { saved: true, text: savedText }
            : { saved: false, text: state.error ?? "저장하지 못했어요. 잠시 뒤 다시 해 주세요." },
        );
        if (state.saved) onSaved?.();
      });
    });
  }

  return { pending, result, save, clear: () => setResult(undefined) };
}

function ResultText({ result }: { result?: Result }) {
  if (!result) return null;
  return result.saved ? (
    <p role="status" className="text-sm">
      {result.text}
    </p>
  ) : (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {result.text}
    </p>
  );
}

export function ServiceSettings({
  services,
  addAction,
  editAction,
  activeAction,
}: {
  services: Service[];
  addAction: Action;
  editAction: Action;
  activeAction: Action;
}) {
  return (
    <>
      <div className="flex flex-col gap-1 rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground/70">
        <p>이름을 고치면 이미 받은 예약에도 새 이름이 보여요.</p>
        <p>
          다른 서비스로 바꿀 때는 이름을 고치지 말고, 새 서비스를 더한 뒤 예전 서비스의 예약을 그만 받아 주세요.
        </p>
        <p>
          걸리는 시간을 고쳐도 이미 받은 예약의 길이는 그대로예요. 손님이 그 예약을 바꾸면 새 길이가 적용돼요.
        </p>
      </div>

      <ul className="flex flex-col gap-3">
        {services.map((service) => (
          <ServiceItem
            key={service.id}
            service={service}
            services={services}
            editAction={editAction}
            activeAction={activeAction}
          />
        ))}
      </ul>

      <AddService services={services} addAction={addAction} />
    </>
  );
}

function ServiceItem({
  service,
  services,
  editAction,
  activeAction,
}: {
  service: Service;
  services: Service[];
  editAction: Action;
  activeAction: Action;
}) {
  const id = useId();
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const { pending, result, save, clear } = useSave();
  const isLast = isLastActiveService(services, service.id);

  function closeEditor() {
    setEditing(false);
    editButtonRef.current?.focus();
  }

  function toggleActive() {
    if (pending) return;
    const formData = new FormData();
    formData.set("serviceId", service.id);
    formData.set("active", String(!service.active));
    save(
      activeAction,
      formData,
      service.active
        ? "이제 새 예약을 받지 않아요. 이미 받은 예약은 그대로예요."
        : "다시 예약을 받아요. 손님 화면에도 바로 보여요.",
    );
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-foreground/15 p-4">
      <div className="flex flex-col gap-1">
        <p className="break-all font-semibold">
          {service.name} · {formatDuration(service.minutes)}
        </p>
        <p className="text-sm text-foreground/70">
          {service.active ? "예약 받는 중" : "예약을 그만 받는 중 (손님 화면에서 숨김)"}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          ref={editButtonRef}
          type="button"
          aria-disabled={pending}
          aria-label={`${service.name} 고치기`}
          aria-expanded={editing}
          onClick={() => {
            if (pending) return;
            clear();
            setEditing((open) => !open);
          }}
          className={secondaryButton}
        >
          고치기
        </button>
        <button
          type="button"
          disabled={isLast}
          aria-disabled={pending}
          aria-label={`${service.name} ${service.active ? "예약 그만 받기" : "다시 받기"}`}
          aria-describedby={isLast ? `${id}-last` : undefined}
          onClick={toggleActive}
          className={secondaryButton}
        >
          {service.active ? "예약 그만 받기" : "다시 받기"}
        </button>
      </div>
      {isLast && (
        <p id={`${id}-last`} className="text-sm text-foreground/70">
          예약을 받는 서비스는 하나 이상 있어야 해서 그만 받을 수 없어요.
        </p>
      )}

      {editing && (
        <ServiceFields
          initial={{ name: service.name, minutes: service.minutes }}
          services={services}
          editingId={service.id}
          pending={pending}
          submitLabel="고친 내용 저장하기"
          onChange={clear}
          onSubmit={(formData) => {
            formData.set("serviceId", service.id);
            save(editAction, formData, "저장했어요. 손님 화면에도 바로 보여요.", closeEditor);
          }}
          onCancel={() => {
            clear();
            closeEditor();
          }}
        />
      )}
      <ResultText result={result} />
    </li>
  );
}

function AddService({ services, addAction }: { services: Service[]; addAction: Action }) {
  const { pending, result, save, clear } = useSave();
  // 더한 뒤에는 번호를 올려 칸을 처음 모습으로 새로 만든다.
  const [formNumber, setFormNumber] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line p-4">
      {/* 더한 뒤 칸을 새로 만들면 커서를 잃으므로 제목으로 옮긴다. */}
      <h3 ref={headingRef} tabIndex={-1} className="font-semibold">
        새 서비스 더하기
      </h3>
      <ServiceFields
        key={formNumber}
        initial={{ name: "", minutes: SERVICE_MINUTES[0] }}
        services={services}
        pending={pending}
        submitLabel="서비스 더하기"
        onChange={clear}
        onSubmit={(formData) =>
          save(addAction, formData, "서비스를 더했어요. 손님 화면에도 바로 보여요.", () => {
            setFormNumber((n) => n + 1);
            headingRef.current?.focus();
          })
        }
      />
      <ResultText result={result} />
    </div>
  );
}

/** 서비스 이름과 걸리는 시간 칸. 틀린 칸이 있으면 보내지 않고 안내를 보여 준다. */
function ServiceFields({
  initial,
  services,
  editingId,
  pending,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: {
  initial: ServiceInput;
  services: Service[];
  editingId?: string;
  pending: boolean;
  submitLabel: string;
  onChange: () => void;
  onSubmit: (formData: FormData) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial.name);
  const [minutes, setMinutes] = useState(initial.minutes);
  const [errors, setErrors] = useState<ReturnType<typeof checkService>>({});

  function changed() {
    setErrors({});
    onChange();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const found = checkService({ name, minutes }, services, editingId);
    setErrors(found);
    const firstWrong = found.name ? "name" : found.minutes ? "minutes" : undefined;
    if (!firstWrong) {
      onSubmit(new FormData(form));
      return;
    }
    const target = form.elements.namedItem(firstWrong);
    if (target instanceof HTMLElement) target.focus({ focusVisible: true } as FocusOptions);
  }

  const fieldClass = (error?: string) =>
    `min-h-11 rounded-lg border bg-background px-3 py-2 text-base ${
      error ? "border-red-600 dark:border-red-400" : "border-line"
    }`;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-name`} className="text-sm">
          서비스 이름
        </label>
        <input
          id={`${id}-name`}
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            changed();
          }}
          maxLength={SERVICE_NAME_MAX}
          readOnly={pending}
          autoComplete="off"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
          className={fieldClass(errors.name)}
        />
        {errors.name && (
          <p id={`${id}-name-error`} className="text-sm text-red-600 dark:text-red-400">
            {errors.name}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-minutes`} className="text-sm">
          걸리는 시간
        </label>
        <select
          id={`${id}-minutes`}
          name="minutes"
          value={minutes}
          onChange={(e) => {
            if (pending) return;
            setMinutes(Number(e.target.value));
            changed();
          }}
          aria-invalid={errors.minutes ? true : undefined}
          aria-describedby={errors.minutes ? `${id}-minutes-error` : undefined}
          className={fieldClass(errors.minutes)}
        >
          {SERVICE_MINUTES.map((m) => (
            <option key={m} value={m}>
              {formatDuration(m)}
            </option>
          ))}
        </select>
        {errors.minutes && (
          <p id={`${id}-minutes-error`} className="text-sm text-red-600 dark:text-red-400">
            {errors.minutes}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          aria-disabled={pending}
          className="min-h-11 flex-1 rounded-xl bg-brand px-4 py-2 font-semibold text-on-brand aria-disabled:opacity-50"
        >
          {pending ? "저장하는 중이에요…" : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            aria-disabled={pending}
            onClick={() => {
              if (!pending) onCancel();
            }}
            className={secondaryButton}
          >
            그만두기
          </button>
        )}
      </div>
    </form>
  );
}
