// 앱 코드를 바꾸지 않고 lib/bookings.ts의 getTakenRanges를 시험하게 해 주는 도우미.
//
// - 실제 Supabase에 접속하지 않고 .env.local도 읽지 않는다. 가짜 주소와 키, 가짜 예약만 쓴다.
// - 설치된 Supabase 패키지가 만든 요청을 인터넷에 보내지 않고 여기에서 받는다(answerRequest).
//   요청의 조건으로 가짜 예약을 걸러 돌려준다. 예상하지 못한 주소나 조건이면 오류를 돌려줘 시험이 실패한다.
// - Supabase가 조건을 실제로 처리하는 것과 권한(GRANT, RLS), 겹침 규칙은 확인하지 못한다.
// - lib/ 파일이 불러오는 것이 바뀌면 아래 registerHooks도 고쳐야 할 수 있다.
//   registerHooks는 Node.js 24에서 아직 정식 기능이 아니라 출시 후보(release candidate)다.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createClient } from "@supabase/supabase-js";

const FAKE_URL = "http://supabase.test";
const LIB = new URL("../../lib/", import.meta.url).href;

// 다른 코드가 인터넷에 요청하려고 해도 막는다.
globalThis.fetch = async () => {
  throw new Error("시험에서는 인터넷에 요청하지 않아요.");
};

// ---- lib/ 파일이 불러오는 것 바꾸기 ----

const REPLACEMENTS = {
  // Next.js가 빌드할 때만 쓰는 표시라서 빈 파일로 바꾼다.
  "server-only": "data:text/javascript,export {};",
  // 요청을 기다리는 connection()은 바로 끝나게 한다.
  "next/server": "data:text/javascript,export async function connection() {}",
  // 실제 접속(lib/supabase-server.ts) 대신 이 파일의 getSupabase를 쓴다.
  "./supabase-server": import.meta.url,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!context.parentURL?.startsWith(LIB)) return nextResolve(specifier, context);
    if (Object.hasOwn(REPLACEMENTS, specifier)) return nextResolve(REPLACEMENTS[specifier], context);
    // Next.js에서는 "./slots"처럼 확장자를 생략하지만, Node.js에는 ".ts"까지 알려 줘야 한다.
    if (/^\.\/[\w-]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    return nextResolve(specifier, context);
  },
});

/** 앱의 getTakenRanges. 위에서 바꾼 것이 적용되도록 registerHooks 다음에 불러온다. */
export async function loadGetTakenRanges() {
  const { getTakenRanges } = await import("../../lib/bookings.ts");
  return getTakenRanges;
}

// ---- 가짜 Supabase ----

/** 저장된 것으로 여길 가짜 예약. 손님 정보는 넣지 않는다. */
let savedBookings = [];
/** setSavedBookings를 부른 뒤 받은 요청의 수 */
let requestCount = 0;

/** 한국 시간 "2026-12-05T01:00" → Supabase가 돌려주는 모양 "2026-12-04T16:00:00+00:00" */
function toStored(koreanTime) {
  return new Date(`${koreanTime}:00+09:00`).toISOString().replace(".000Z", "+00:00");
}

/** 시험마다 가짜 예약을 새로 정한다. from과 to는 한국 시간이다. */
export function setSavedBookings(bookings) {
  requestCount = 0;
  savedBookings = bookings.map(({ shopId, number, from, to, status }) => ({
    shop_id: shopId,
    booking_number: number,
    starts_at: toStored(from),
    ends_at: toStored(to),
    status,
  }));
}

export function getRequestCount() {
  return requestCount;
}

const TIME_COLUMNS = ["starts_at", "ends_at"];

/** 비교할 수 있는 값으로 바꾼다. 시각은 숫자로, 나머지는 글자로 비교한다. */
function comparable(column, value) {
  if (!TIME_COLUMNS.includes(column)) return String(value);
  const time = Date.parse(value);
  assert.ok(!Number.isNaN(time), `시각을 읽을 수 없어요: ${value}`);
  return time;
}

const TEXT_OPERATORS = {
  eq: (a, b) => a === b,
  neq: (a, b) => a !== b,
};
const TIME_OPERATORS = {
  ...TEXT_OPERATORS,
  lt: (a, b) => a < b,
  lte: (a, b) => a <= b,
  gt: (a, b) => a > b,
  gte: (a, b) => a >= b,
};

/** 요청의 조건(예: status=eq.확정)으로 가짜 예약을 거른다. 모르는 요청이면 오류를 낸다. */
function findRows(input, init) {
  const url = new URL(input);
  assert.equal(init?.method, "GET", "예약을 읽는 요청이 아니에요.");
  assert.equal(url.origin + url.pathname, `${FAKE_URL}/rest/v1/bookings`, "예약 표를 읽는 주소가 아니에요.");
  assert.equal(url.searchParams.get("select"), "starts_at,ends_at", "읽으려는 칸이 예상과 달라요.");

  let rows = savedBookings;
  for (const [column, condition] of url.searchParams) {
    if (column === "select") continue;
    assert.ok(
      ["shop_id", "booking_number", "status", ...TIME_COLUMNS].includes(column),
      `예상하지 못한 조건이에요: ${column}`,
    );
    const dot = condition.indexOf(".");
    const operator = condition.slice(0, dot);
    const operators = TIME_COLUMNS.includes(column) ? TIME_OPERATORS : TEXT_OPERATORS;
    assert.ok(Object.hasOwn(operators, operator), `예상하지 못한 비교예요: ${column}=${condition}`);

    const value = comparable(column, condition.slice(dot + 1));
    rows = rows.filter((row) => operators[operator](comparable(column, row[column]), value));
  }
  return rows.map(({ starts_at, ends_at }) => ({ starts_at, ends_at }));
}

async function answerRequest(input, init) {
  requestCount += 1;
  try {
    return Response.json(findRows(input, init));
  } catch (error) {
    // Supabase 패키지가 다시 보내지 않는 400 오류로 돌려준다. getTakenRanges가 이 글로 오류를 내고 시험이 실패한다.
    return Response.json({ message: error.message, code: "TEST", details: "", hint: "" }, { status: 400 });
  }
}

const fakeSupabase = createClient(FAKE_URL, "test-key", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: answerRequest },
});

/** lib/supabase-server.ts의 getSupabase 대신 쓴다. */
export function getSupabase() {
  return fakeSupabase;
}
