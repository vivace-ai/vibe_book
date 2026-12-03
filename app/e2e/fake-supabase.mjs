// 내 예약 화면과 예약 완료 화면 시험(e2e/my-booking.spec.mjs)에 쓰는 가짜 Supabase 서버.
//
// - 이 컴퓨터에서만 접속할 수 있다(127.0.0.1:3101). 데이터는 메모리에만 두고, 서버를 끄면 없어진다.
// - 내 예약 화면, 예약 화면, 예약 완료 화면의 시험에 필요한 요청만 처리한다.
//   예약 완료 화면이 예약 번호로 예약을 읽는 요청은 일부러 받지 않는다. 받으면 예약이 다시 보여도 모를 수 있다.
//   모르는 요청이나 가짜 키가 아닌 요청은 거절하고 problems에 남긴다.
//   problems에 하나라도 있으면 시험이 실패한다. 받은 키와 손님 정보는 기록하지 않는다.
// - 실제 Supabase의 권한(GRANT, RLS)과 겹침 규칙(bookings_no_overlap)은 흉내 내지 않는다.
// - 두 번호 확인 횟수의 함수 두 개(start_lookup, finish_lookup)는 결과만 흉내 낸다.
//   실제 SQL, 잠금, 15분이 지난 시도 지우기는 확인하지 못한다.
// - 시험은 /__test/ 주소로 가짜 예약을 정하고, 저장된 값을 확인한다.

import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const HOST = "127.0.0.1";
const PORT = 3101;
/** playwright.config.mjs에서 앱 서버에 주는 가짜 키와 같다. */
const FAKE_KEY = "test-key";

// ---- 가짜 가게 (명세서 3장) ----

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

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
    kind: "연습실",
    intro: "",
    length_mode: "customer",
    // 시험에서만 쓰는 가짜 출입 비밀번호
    door_code: "97538642",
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

// ---- 시험마다 새로 정하는 값 ----

let bookings = [];
/** 예약하기로 저장한 가짜 손님 */
let customers = [];
/** 처리한 요청. 예: "GET bookings" (조건과 값은 남기지 않는다) */
let requests = [];
/** 거절한 요청과 이유 */
let problems = [];
/** 두 번호를 확인한 시도. 틀린 시도만 남는다 */
let attempts = [];
/** 두 함수를 부르거나 예약을 읽은 순서. 예: "start_lookup", "GET bookings", "finish_lookup", 막히면 "blocked" */
let events = [];
/** 시험에서 일부러 내는 오류. 예: { start_lookup: "error" } */
let failures = {};

// ---- 앱이 보내는 요청 처리하기 ----

class UnexpectedRequest extends Error {}

function ensure(condition, message) {
  if (!condition) throw new UnexpectedRequest(message);
}

/** 앱이 읽는 칸. 여기에 없는 select는 거절한다. */
const READS = {
  shops: {
    "id,name,kind,intro,length_mode,door_code,services(id,name,minutes,is_active),business_hours(weekday,is_closed,opens_at,closes_at,closes_next_day)":
      (row) => row,
    door_code: ({ door_code }) => ({ door_code }),
  },
  bookings: {
    "booking_number,shop_id,service_id,starts_at,ends_at,status,customers(name,phone)": (row) => ({
      booking_number: row.booking_number,
      shop_id: row.shop_id,
      service_id: row.service_id,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      status: row.status,
      customers: row.customers,
    }),
    "starts_at,ends_at": ({ starts_at, ends_at }) => ({ starts_at, ends_at }),
  },
};

const TEXT_COLUMNS = { shops: ["id"], bookings: ["booking_number", "shop_id", "status"] };
const TIME_COLUMNS = { shops: [], bookings: ["starts_at", "ends_at"] };
/** 앱이 바꿀 수 있는 칸 (supabase/migrations/의 service_role 권한과 같다) */
const UPDATE_COLUMNS = ["status", "updated_at", "starts_at", "ends_at", "service_id"];

const TEXT_OPERATORS = { eq: (a, b) => a === b, neq: (a, b) => a !== b };
const TIME_OPERATORS = { lt: (a, b) => a < b, gt: (a, b) => a > b };

/** 주소의 조건(예: status=eq.확정)에 맞는 줄만 남긴다. */
function filterRows(table, rows, searchParams) {
  let result = rows;
  for (const [column, condition] of searchParams) {
    if (column === "select") continue;
    const isTime = TIME_COLUMNS[table].includes(column);
    ensure(isTime || TEXT_COLUMNS[table].includes(column), `${table}: 예상하지 못한 조건 ${column}`);

    const dot = condition.indexOf(".");
    const operator = condition.slice(0, dot);
    const operators = isTime ? TIME_OPERATORS : TEXT_OPERATORS;
    ensure(Object.hasOwn(operators, operator), `${table}: 예상하지 못한 비교 ${column}=${operator}`);

    const convert = isTime ? Date.parse : String;
    const value = convert(condition.slice(dot + 1));
    ensure(!Number.isNaN(value), `${table}: 시각을 읽을 수 없는 조건 ${column}`);
    result = result.filter((row) => operators[operator](convert(row[column]), value));
  }
  return result;
}

function read(table, url, request) {
  const project = READS[table][url.searchParams.get("select")];
  ensure(project, `${table}: 예상하지 못한 칸 읽기`);
  // 조건 없이 표를 모두 읽는 요청은 시험하는 화면에 없다.
  ensure(
    table === "shops"
      ? url.searchParams.has("id")
      : url.searchParams.has("booking_number") || url.searchParams.has("shop_id"),
    `${table}: 조건 없이 읽는 요청`,
  );

  const saved = table === "shops" ? SHOPS : bookings;
  const rows = filterRows(table, saved, url.searchParams).map(project);
  if (!request.headers.accept?.includes("application/vnd.pgrst.object+json")) return rows;
  ensure(rows.length === 1, `${table}: 한 줄을 읽는 요청인데 ${rows.length}줄이에요`);
  return rows[0];
}

function update(url, changes) {
  ensure(url.searchParams.get("select") === "booking_number", "bookings: 예상하지 못한 바꾸기 결과");
  ensure(url.searchParams.get("booking_number")?.startsWith("eq."), "bookings: 예약 번호 없이 바꾸는 요청");
  const columns = Object.keys(changes);
  ensure(
    columns.length > 0 && columns.every((column) => UPDATE_COLUMNS.includes(column)),
    "bookings: 바꿀 수 없는 칸이 있어요",
  );

  const targets = filterRows("bookings", bookings, url.searchParams);
  for (const row of targets) Object.assign(row, changes);
  return targets.map(({ booking_number }) => ({ booking_number }));
}

/** 앱이 넣는 칸. 하나라도 더 있거나 빠지면 거절한다. */
const INSERT_COLUMNS = {
  customers: ["name", "phone"],
  bookings: ["booking_number", "shop_id", "customer_id", "service_id", "starts_at", "ends_at", "status"],
};
/** 시험에서만 쓰는 손님 정보. 다른 손님 정보는 저장하지 않는다. */
const TEST_CUSTOMER = { name: "김단골", phone: "010-0000-0000" };
const BOOKING_NUMBER = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;

function insert(table, url, row, request) {
  const columns = INSERT_COLUMNS[table];
  ensure(
    !Array.isArray(row) && Object.keys(row).length === columns.length && columns.every((column) => Object.hasOwn(row, column)),
    `${table}: 예상하지 못한 칸 넣기`,
  );

  if (table === "customers") {
    ensure(url.search === "?select=id", "customers: 예상하지 못한 넣기 조건");
    ensure(request.headers.accept?.includes("application/vnd.pgrst.object+json"), "customers: 한 줄을 돌려받는 요청이 아님");
    ensure(row.name === TEST_CUSTOMER.name && row.phone === TEST_CUSTOMER.phone, "customers: 시험용 손님 정보가 아님");
    const customer = { id: 301 + customers.length, ...row };
    customers.push(customer);
    return { id: customer.id };
  }

  ensure(url.search === "", "bookings: 예상하지 못한 넣기 조건");
  const { customer_id, ...booking } = row;
  const customer = customers.find(({ id }) => id === customer_id);
  const shop = SHOPS.find(({ id }) => id === row.shop_id);
  ensure(customer && shop, "bookings: 손님이나 가게가 없음");
  ensure(
    shop.length_mode === "service" ? shop.services.some(({ id }) => id === row.service_id) : row.service_id === null,
    "bookings: 예상하지 못한 서비스",
  );
  ensure(BOOKING_NUMBER.test(row.booking_number) && row.status === "확정", "bookings: 예상하지 못한 번호나 상태");
  ensure(Date.parse(row.starts_at) < Date.parse(row.ends_at), "bookings: 예상하지 못한 시각");
  ensure(!bookings.some(({ booking_number }) => booking_number === row.booking_number), "bookings: 번호가 겹침");
  bookings.push({ ...booking, customers: { name: customer.name, phone: customer.phone } });
  return null;
}

const LOOKUP_LIMIT = 5;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

/** 시험에서 일부러 낸 오류. 가짜 서버가 거절한 요청(problems)으로 세지 않는다. */
class PlannedFailure extends Error {}

function failIfPlanned(name) {
  if (failures[name] === "error") throw new PlannedFailure();
}

/** 저장소 함수 두 개. 확인과 저장 사이에 기다리는 일이 없어서 요청이 섞이지 않는다. */
const FUNCTIONS = {
  start_lookup({ p_booking_number: number }) {
    ensure(BOOKING_NUMBER.test(number), "start_lookup: 예상하지 못한 번호");
    failIfPlanned("start_lookup");
    if (failures.start_lookup === "odd") return { id: "모르는 모양" };
    if (failures.start_lookup === "empty") return undefined;
    if (attempts.filter(({ booking_number }) => booking_number === number).length >= LOOKUP_LIMIT) {
      events.push("blocked");
      return null;
    }
    const id = randomUUID();
    attempts.push({ id, booking_number: number });
    events.push("start_lookup");
    return id;
  },
  finish_lookup({ p_id: id }) {
    ensure(UUID.test(id), "finish_lookup: 예상하지 못한 시도 번호");
    failIfPlanned("finish_lookup");
    const before = attempts.length;
    attempts = attempts.filter((attempt) => attempt.id !== id);
    events.push("finish_lookup");
    return attempts.length < before;
  },
};
const FUNCTION_INPUTS = { start_lookup: "p_booking_number", finish_lookup: "p_id" };

async function callFunction(name, request, url) {
  ensure(Object.hasOwn(FUNCTIONS, name), "예상하지 못한 함수");
  ensure(request.headers.apikey === FAKE_KEY, `${name}: 가짜 키가 아닌 요청`);
  ensure(request.method === "POST" && url.search === "", `${name}: 예상하지 못한 요청`);
  const input = await readJson(request);
  ensure(
    Object.keys(input).join() === FUNCTION_INPUTS[name] && typeof input[FUNCTION_INPUTS[name]] === "string",
    `${name}: 예상하지 못한 값`,
  );
  return FUNCTIONS[name](input);
}

async function answerApp(request, url) {
  // requests에는 표를 읽고 쓴 요청만 남긴다. 두 함수를 부른 기록은 events에 따로 남긴다.
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    return callFunction(url.pathname.replace("/rest/v1/rpc/", ""), request, url);
  }

  const table = url.pathname.replace("/rest/v1/", "");
  ensure(Object.hasOwn(READS, table) || Object.hasOwn(INSERT_COLUMNS, table), "예상하지 못한 주소");
  ensure(request.headers.apikey === FAKE_KEY, `${table}: 가짜 키가 아닌 요청`);

  let result;
  if (request.method === "GET") {
    ensure(Object.hasOwn(READS, table), `${table}: 예상하지 못한 읽기`);
    // 손님 정보까지 읽는 요청이 두 번호를 확인하는 요청이다. 빈 칸을 계산할 때의 읽기와 구별한다.
    const checksNumbers = table === "bookings" && url.searchParams.get("select").includes("customers(");
    if (checksNumbers) {
      events.push("GET bookings");
      failIfPlanned("read");
    }
    result = read(table, url, request);
  } else if (request.method === "POST") {
    ensure(Object.hasOwn(INSERT_COLUMNS, table), `${table}: 예상하지 못한 넣기`);
    result = insert(table, url, await readJson(request), request);
  } else {
    ensure(request.method === "PATCH" && table === "bookings", `${table}: 예상하지 못한 요청 ${request.method}`);
    result = update(url, await readJson(request));
  }
  requests.push(`${request.method} ${table}`);
  return result;
}

// ---- 시험이 쓰는 주소 ----

async function answerTest(request, url) {
  const route = `${request.method} ${url.pathname}`;
  if (route === "GET /__test/health") return { ok: true };
  if (route === "GET /__test/state") return { bookings, requests, problems, attempts, events };
  if (route === "POST /__test/reset") {
    bookings = await readJson(request);
    customers = [];
    requests = [];
    problems = [];
    attempts = [];
    events = [];
    failures = {};
    return { ok: true };
  }
  if (route === "POST /__test/add") {
    bookings.push(await readJson(request));
    return { ok: true };
  }
  // 예약만 바꾸고, 시도와 요청 기록은 그대로 둔다.
  if (route === "POST /__test/replace") {
    bookings = await readJson(request);
    return { ok: true };
  }
  // 다른 사람이 틀린 것처럼 시도를 더한다.
  if (route === "POST /__test/attempts") {
    const { number, count } = await readJson(request);
    for (let i = 0; i < count; i++) attempts.push({ id: randomUUID(), booking_number: number });
    return { ok: true };
  }
  if (route === "POST /__test/fail") {
    failures = await readJson(request);
    return { ok: true };
  }
  throw new UnexpectedRequest("예상하지 못한 시험용 주소");
}

// ---- 서버 ----

async function readJson(request) {
  let body = "";
  for await (const chunk of request.setEncoding("utf8")) body += chunk;
  return JSON.parse(body);
}

const server = createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  };
  try {
    const url = new URL(request.url, `http://${HOST}:${PORT}`);
    const forTest = url.pathname.startsWith("/__test/");
    const answer = forTest ? answerTest : answerApp;
    const body = await answer(request, url);
    // 함수가 아무것도 돌려주지 않는 경우 (failures의 "empty")
    if (body === undefined) return response.writeHead(204).end();
    const inserted = !forTest && request.method === "POST" && !url.pathname.startsWith("/rest/v1/rpc/");
    send(inserted ? 201 : 200, body);
  } catch (error) {
    if (error instanceof PlannedFailure) {
      return send(500, { message: "시험에서 일부러 낸 오류", code: "TEST", details: "", hint: "" });
    }
    // 모르는 오류의 글에는 받은 값이 들어 있을 수 있어서 남기지 않는다.
    const message = error instanceof UnexpectedRequest ? error.message : "가짜 서버에서 요청을 처리하지 못함";
    problems.push(message);
    send(400, { message, code: "TEST", details: "", hint: "" });
  }
});

server.listen(PORT, HOST, () => console.log(`가짜 Supabase 서버를 켰어요: http://${HOST}:${PORT}`));
