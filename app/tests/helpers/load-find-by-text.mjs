// 앱 코드를 바꾸지 않고 말로 예약 찾기의 서버 액션(findByText)을 시험하게 해 주는 도우미.
//
// - 실제 Claude API와 Supabase에 접속하지 않고 .env로 시작하는 파일도 읽지 않는다.
// - Claude 패키지를 시험할 때만 가짜로 바꾼다. 시험에서 정한 답을 돌려주고, 앱이 보낸 값과 설정을 남긴다.
// - Supabase에는 가게 읽기와 말로 찾기 횟수 더하기만 허용한다. 예약이나 손님 표를 읽거나 쓰는 요청은 거절한다.
// - 그 밖의 요청(fetch, 소켓 연결)은 보내지 않고 unexpected에 남긴다.
//   앱이 오류를 잡아 숨겨도 시험이 실패하게, 시험마다 unexpected가 비었는지 확인한다.
// - 실제 Claude가 문장에 속는지, 실제 Claude 패키지가 설정과 답을 어떻게 처리하는지는 확인하지 못한다.
// - lib/나 find-actions.ts가 불러오는 것이 바뀌면 아래 registerHooks도 고쳐야 할 수 있다.

import { registerHooks } from "node:module";
import net from "node:net";
import { createClient } from "@supabase/supabase-js";

const FAKE_URL = "http://supabase.test";
const APP = new URL("../../", import.meta.url).href;
const ACTION = "app/shops/[shopId]/book/find-actions.ts";

/** 시험에서만 쓰는 가짜 키. 이 컴퓨터의 환경 변수에 실제 키가 있어도 쓰지 않는다. */
export const FAKE_KEY = "test-key";
process.env.ANTHROPIC_API_KEY = FAKE_KEY;

// ---- 다른 요청 막기 ----

/** 허용하지 않은 요청. 주소의 조건이나 보낸 값은 남기지 않는다. */
let unexpected = [];

function refuse(what) {
  unexpected.push(what);
  throw new Error(`시험에서는 허용하지 않는 요청이에요: ${what}`);
}

globalThis.fetch = async () => refuse("fetch");
// http, https, tls도 이 함수로 연결하므로 함께 막힌다.
net.Socket.prototype.connect = () => refuse("소켓 연결");

// ---- 앱 코드가 불러오는 것 바꾸기 ----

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
    // 어디에서 불러오든 진짜 Claude 패키지는 쓰지 않는다.
    if (specifier === "@anthropic-ai/sdk") return nextResolve(import.meta.url, context);
    if (specifier.startsWith("@anthropic-ai/")) refuse("다른 Claude 패키지");

    const fromApp = context.parentURL?.startsWith(`${APP}lib/`) || context.parentURL?.startsWith(`${APP}app/`);
    if (!fromApp) return nextResolve(specifier, context);
    if (Object.hasOwn(REPLACEMENTS, specifier)) return nextResolve(REPLACEMENTS[specifier], context);
    // Next.js는 "@/lib/shops"와 "./slots"를 찾아 주지만, Node.js에는 실제 위치와 ".ts"까지 알려 줘야 한다.
    if (/^@\/lib\/[\w-]+$/.test(specifier)) return nextResolve(`${APP}${specifier.slice(2)}.ts`, context);
    if (/^\.\/[\w-]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    return nextResolve(specifier, context);
  },
});

// ---- 가짜 Claude 패키지 ----

/** 다음 요청에 돌려줄 답. Error면 오류를 낸다. 한 번만 쓴다. */
let nextAnswer;
/** 앱이 Claude에 보낸 요청: { body, options } */
let claudeRequests = [];
/** 앱이 Claude 패키지에 정한 설정. 앱은 접속을 한 번만 만들고 다시 쓰므로 지우지 않는다. */
export const clientSettings = [];

class APIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default class FakeAnthropic {
  static APIError = APIError;

  constructor(settings) {
    clientSettings.push(settings);
    this.messages = {
      create: async (body, options) => {
        claudeRequests.push({ body, options });
        if (nextAnswer === undefined) refuse("정하지 않은 Claude 요청");
        const answer = nextAnswer;
        nextAnswer = undefined;
        if (answer instanceof Error) throw answer;
        return answer;
      },
    };
  }
}

/** 글로 된 답 하나 (정상으로 끝난 답) */
export function textAnswer(text, stopReason = "end_turn") {
  return {
    content: [{ type: "text", text }],
    stop_reason: stopReason,
    usage: { input_tokens: 1, output_tokens: 1 },
  };
}

export const apiError = (status, message) => new APIError(status, message);

// ---- 가짜 Supabase ----

/** 시험에서만 쓰는 가짜 출입 비밀번호 */
export const DOOR_CODE = "00000000";
export const HAIR = "101";
export const STUDIO = "102";

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

// 명세서 3장의 가게 두 곳. 숨긴 서비스(204)만 더했다.
const SHOPS = [
  {
    id: 101,
    name: "한결 헤어",
    kind: "미용실",
    intro: "",
    length_mode: "service",
    door_code: null,
    services: [
      { id: 201, name: "커트", minutes: 30, is_active: true },
      { id: 202, name: "염색", minutes: 90, is_active: true },
      { id: 203, name: "펌", minutes: 120, is_active: true },
      { id: 204, name: "숨긴 서비스", minutes: 60, is_active: false },
    ],
    // 월요일(1)은 쉰다.
    business_hours: WEEKDAYS.map((weekday) =>
      weekday === 1
        ? { weekday, is_closed: true, opens_at: null, closes_at: null, closes_next_day: false }
        : { weekday, is_closed: false, opens_at: "10:00:00", closes_at: "19:00:00", closes_next_day: false },
    ),
  },
  {
    id: 102,
    name: "소리마루 연습실",
    kind: "무인 음악 연습실",
    intro: "",
    length_mode: "customer",
    door_code: DOOR_CODE,
    services: [],
    business_hours: WEEKDAYS.map((weekday) => ({
      weekday,
      is_closed: false,
      opens_at: "09:00:00",
      closes_at: "02:00:00",
      closes_next_day: true,
    })),
  },
];

const SHOP_COLUMNS =
  "id,name,kind,intro,length_mode,door_code,services(id,name,minutes,is_active),business_hours(weekday,is_closed,opens_at,closes_at,closes_next_day)";

/** 앱이 Supabase에 보낸 요청. 예: "GET shops" */
let databaseRequests = [];

/** 허용한 두 요청에만 답한다. 다른 요청은 어느 표든 거절하고 남긴다. */
async function answerDatabase(input, init) {
  const url = new URL(input);
  const name = `${init?.method} ${url.pathname.replace("/rest/v1/", "")}`;
  databaseRequests.push(name);

  if (url.origin === FAKE_URL && name === "GET shops") {
    const params = [...url.searchParams.keys()].sort().join();
    const id = url.searchParams.get("id")?.replace(/^eq\./, "");
    if (params === "id,select" && url.searchParams.get("select") === SHOP_COLUMNS) {
      return Response.json(SHOPS.filter((shop) => String(shop.id) === id));
    }
  }
  if (url.origin === FAKE_URL && name === "POST rpc/use_text_search" && url.search === "") {
    return Response.json(true);
  }
  // 앱에는 다시 보내지 않는 400 오류를 돌려주고, 시험은 unexpected로 실패시킨다.
  unexpected.push(`Supabase ${name}`);
  return Response.json({ message: "허용하지 않은 요청", code: "TEST", details: "", hint: "" }, { status: 400 });
}

const fakeSupabase = createClient(FAKE_URL, FAKE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: answerDatabase },
});

/** lib/supabase-server.ts의 getSupabase 대신 쓴다. */
export function getSupabase() {
  return fakeSupabase;
}

// ---- 시험에서 쓰는 함수 ----

/** 허용하지 않은 요청 목록을 돌려주고 비운다. */
export function takeUnexpected() {
  const taken = unexpected;
  unexpected = [];
  return taken;
}

// registerHooks 다음에 불러와야 위에서 바꾼 것이 적용된다. 시험이 이 함수들을 부를 때 불러온다.
const load = (path) => import(`${APP}${path}`);

export const loadShop = async (id) => (await load("lib/shops.ts")).getShop(id);
export const loadSlots = () => load("lib/slots.ts");

/**
 * Claude가 answer로 답했을 때 앱의 findByText가 돌려주는 값을 구한다.
 * 그동안 앱이 보낸 요청과 기록도 함께 돌려준다.
 */
export async function askWith(answer, { sentence, shopId = HAIR }) {
  const { findByText } = await load(ACTION);
  nextAnswer = answer;
  claudeRequests = [];
  databaseRequests = [];

  const logs = [];
  const original = {};
  for (const method of ["debug", "error", "info", "log", "warn"]) {
    original[method] = console[method];
    console[method] = (...args) => logs.push(args.map((arg) => arg?.stack ?? String(arg)).join(" "));
  }
  try {
    const formData = new FormData();
    formData.set("shopId", shopId);
    formData.set("sentence", sentence);
    const state = await findByText(formData);
    return { state, claudeRequests, databaseRequests, logs: logs.join("\n") };
  } finally {
    Object.assign(console, original);
    nextAnswer = undefined;
  }
}
