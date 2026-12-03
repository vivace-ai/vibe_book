// 내 예약 화면(/my-booking) 시험 9개(E1~E9), 예약 완료 화면 시험 8개(E10~E17),
// 두 번호 확인 횟수 시험 7개(E18~E24). 실행: npm run test:e2e
//
// - 실제 Supabase 대신 가짜 서버(e2e/fake-supabase.mjs)를 쓴다. 안전장치는 playwright.config.mjs에 있다.
// - 정답은 docs/spec.md의 규칙으로 정했다. 시험이 실패해도 앱의 결과를 보고 정답을 바꾸지 않는다.
//   명세서에 없는 "어느 번호가 틀렸는지 알리지 않기"와 "취소 전에 한 번 더 묻기"는 CLAUDE.md의 규칙이다.
// - 버튼은 지금 화면의 이름으로 찾는다. 자세한 안내 문구는 정답으로 정하지 않는다.
// - 예약을 찾기만 하는 E1을 맨 앞에 둔다. E1이 실패하면 바꾸기와 취소는 시험하지 않는다.
// - 이름은 김단골, 화면에 넣는 휴대폰 번호는 010-0000-0000만 쓴다.

import { expect, test } from "@playwright/test";

const APP_URL = "http://localhost:3100";
const TEST_API = "http://127.0.0.1:3101/__test";

const NUMBER = "TEST-2222";
const OTHER_NUMBER = "TEST-3333";
const NAME = "김단골";
const PHONE = "010-0000-0000";
/** e2e/fake-supabase.mjs의 가짜 출입 비밀번호 */
const DOOR_CODE = "97538642";

// e2e/fake-supabase.mjs의 가짜 가게와 서비스
const HAIR = { id: 101, name: "한결 헤어" };
const STUDIO = { id: 102, name: "소리마루 연습실" };
const CUT = 201;
const COLOR = 202;

// ---- 날짜와 시각 (정답이 앱과 함께 틀리지 않게, 앱의 날짜 함수를 쓰지 않는다) ----

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** "2026-12-05" → "12월 5일(토)" */
function dateLabel(date) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}월 ${day}일(${"일월화수목금토"[weekdayOf(date)]})`;
}

/** 한국 시간의 날짜와 시각 → 저장된 모양. 자정을 넘으면 24를 더해 적는다(다음 날 01:00은 25:00). */
function toStored(date, clock) {
  const [hours, minutes] = clock.split(":").map(Number);
  const time = Date.parse(`${date}T00:00:00+09:00`) + (hours * 60 + minutes) * 60_000;
  return new Date(time).toISOString().replace(".000Z", "+00:00");
}

/** 시험을 시작한 날 (한국 시간) */
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
/** 오늘부터 3일 뒤. 한결 헤어가 쉬는 월요일이면 4일 뒤 */
const D = weekdayOf(addDays(TODAY, 3)) === 1 ? addDays(TODAY, 4) : addDays(TODAY, 3);

// ---- 가짜 예약 ----

function makeBooking({
  number = NUMBER,
  shop = HAIR,
  service = shop === HAIR ? CUT : null,
  date = D,
  from,
  to,
  status = "확정",
  savedPhone = PHONE,
}) {
  return {
    booking_number: number,
    shop_id: shop.id,
    service_id: service,
    starts_at: toStored(date, from),
    ends_at: toStored(date, to),
    status,
    customers: { name: NAME, phone: savedPhone },
  };
}

async function callTestApi(path, body) {
  const response = await fetch(`${TEST_API}/${path}`, {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
  });
  expect(response.ok, `가짜 서버의 시험용 주소 ${path}`).toBe(true);
  return response.json();
}

const setBookings = (...bookings) => callTestApi("reset", bookings);
const addBooking = (booking) => callTestApi("add", booking);
const getState = () => callTestApi("state");

/** 저장된 모양이 달라도 같은 시각이면 같게 비교하고, 바꾼 때(updated_at)는 비교하지 않는다. */
function comparable(booking) {
  const copy = { ...booking, starts_at: Date.parse(booking.starts_at), ends_at: Date.parse(booking.ends_at) };
  delete copy.updated_at;
  return copy;
}

/** 가짜 서버에 저장된 예약이 정답과 모두 같은지 확인한다. 더 있거나 없어져도 실패한다. */
async function expectSaved(...expected) {
  const { bookings } = await getState();
  expect(bookings.map(comparable)).toEqual(expected.map(comparable));
}

// ---- 화면 ----

const button = (page, name) => page.getByRole("button", { name, exact: true });

/** 찾은 예약이 나오는 곳 */
const result = (page, shop) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: shop.name, exact: true }) });

/** 찾은 예약에서 이름표(예: "날짜") 옆의 값 */
const detail = (page, label) =>
  page.locator("dt").filter({ hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]");

const slotLabels = (page) => page.getByRole("radiogroup", { name: "시작 시각" }).locator("label");

/**
 * 두 번호로 예약을 찾는다.
 * 브라우저가 받은 두 응답(처음 연 화면과 찾기 결과)의 글을 돌려준다.
 * 찾기 결과는 한글이 깨진 채 읽히므로(2026-12-02 확인), 영어 글자와 숫자만 확인한다.
 */
async function find(page, number = NUMBER) {
  const opened = await page.goto("/my-booking");
  const pageBody = await opened.text();
  // 화면이 준비되면 버튼을 누를 수 있다. 그 전에 넣은 값은 사라질 수 있다.
  await expect(button(page, "예약 찾기")).toBeEnabled();
  await page.getByLabel("예약 번호").fill(number);
  await page.getByLabel("휴대폰 번호").fill(PHONE);

  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().startsWith(APP_URL),
  );
  await button(page, "예약 찾기").click();
  return { pageBody, findBody: await (await answered).text() };
}

/** 버튼이 없거나, 있어도 누를 수 없어야 한다. */
async function expectCannotPress(page, name) {
  if ((await button(page, name).count()) > 0) await expect(button(page, name)).toBeDisabled();
}

/** 브라우저가 받은 두 응답과 지금 화면(숨은 부분까지)에 출입 비밀번호가 없어야 한다. */
async function expectNoDoorCode(page, { pageBody, findBody }) {
  // 찾기 결과를 제대로 읽었는지 먼저 확인한다. 빈 응답이면 번호가 없는 것이 당연하기 때문이다.
  // 실패해도 응답 내용이 기록에 나오지 않게, 들어 있는지만 비교한다.
  expect(findBody.includes(NUMBER), "찾기 결과에 예약 번호가 있는지").toBe(true);
  expect(pageBody.includes(DOOR_CODE), "처음 연 화면에 출입 비밀번호가 있는지").toBe(false);
  expect(findBody.includes(DOOR_CODE), "찾기 결과에 출입 비밀번호가 있는지").toBe(false);
  expect((await page.content()).includes(DOOR_CODE), "지금 화면에 출입 비밀번호가 있는지").toBe(false);
}

// ---- 시험마다 확인할 것 ----

/** 브라우저가 앱 서버가 아닌 곳에 보내려고 한 요청의 주소 */
let blocked = [];

/** 브라우저가 앱 서버가 아닌 곳에 요청하지 못하게 한다. 새 화면이나 새 창을 만들면 주소를 열기 전에 꼭 부른다. */
async function blockOtherSites(pageOrContext) {
  await pageOrContext.route("**/*", (route) => {
    const { origin } = new URL(route.request().url());
    if (origin === APP_URL) return route.continue();
    blocked.push(origin);
    return route.abort();
  });
}

test.beforeEach(async ({ page }) => {
  blocked = [];
  await blockOtherSites(page);
});

test.afterEach(async () => {
  expect((await getState()).problems, "가짜 서버가 거절한 요청").toEqual([]);
  expect(blocked, "브라우저가 다른 곳에 보내려고 한 요청").toEqual([]);
});

// ---- 시험 ----

test("E1. F-09 보기: 두 번호가 맞으면 예약을 보여 주고, 번호를 주소에 싣지 않는다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings(booking);
  const { findBody } = await find(page);

  // E2에서 같은 방법으로 예약이 없는지 확인하므로, 있을 때 찾아내는지 여기서 본다.
  expect(findBody.includes(NUMBER), "찾기 결과에 예약 번호가 있는지").toBe(true);
  await expect(result(page, HAIR).getByText("확정", { exact: true })).toBeVisible();
  await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
  await expect(detail(page, "예약한 분")).toHaveText(NAME);
  await expect(detail(page, "날짜")).toHaveText(dateLabel(D));
  await expect(detail(page, "시간")).toHaveText(/^10:00\s*~\s*10:30$/);
  await expect(detail(page, "서비스")).toContainText("커트");
  await expect(page).toHaveURL(`${APP_URL}/my-booking`);

  // 앱 서버가 실제 Supabase가 아니라 가짜 서버에서 예약을 찾았는지 확인한다. 찾기만 했으므로 바뀐 것은 없어야 한다.
  const { requests } = await getState();
  expect(requests).toContain("GET bookings");
  expect(requests.filter((request) => !request.startsWith("GET "))).toEqual([]);
  await expectSaved(booking);
});

test("E2. F-09 틀린 번호: 어느 번호가 틀려도 예약을 보여 주지 않고, 안내가 같다", async ({ page }) => {
  const notice = page.locator('p[role="alert"]');
  const cases = [
    { wrong: "예약 번호", savedPhone: PHONE, number: OTHER_NUMBER },
    // 다른 휴대폰 번호를 쓰지 않도록, 저장된 번호 칸에 숫자가 아닌 글자를 넣는다.
    { wrong: "휴대폰 번호", savedPhone: "시험용-다른-번호", number: NUMBER },
  ];

  const notices = [];
  for (const { wrong, savedPhone, number } of cases) {
    await test.step(`${wrong}가 틀릴 때`, async () => {
      await setBookings(makeBooking({ from: "10:00", to: "10:30", savedPhone }));
      const { findBody } = await find(page, number);

      // 처리하다가 생긴 오류의 안내와 구별한다.
      await expect(notice).toContainText("찾지 못했어요");
      await expect(result(page, HAIR)).toHaveCount(0);
      expect(findBody.includes(NUMBER), "찾기 결과에 저장된 예약 번호가 있는지").toBe(false);
      expect((await getState()).requests).toContain("GET bookings");
      notices.push(await notice.textContent());
    });
  }
  expect(notices[0]).toBe(notices[1]);
});

test("E3. F-11 취소: 한 번 더 묻고, 취소해도 예약을 지우지 않고 상태만 바꾼다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings(booking);
  await find(page);

  await button(page, "예약 취소").click();
  await expect(button(page, "취소하기")).toBeVisible();
  await button(page, "그만두기").click();
  await expect(button(page, "취소하기")).toHaveCount(0);
  await expect(result(page, HAIR).getByText("확정", { exact: true })).toBeVisible();
  await expectSaved(booking);

  await button(page, "예약 취소").click();
  await button(page, "취소하기").click();
  await expect(result(page, HAIR).getByText("취소", { exact: true })).toBeVisible();
  await expectSaved({ ...booking, status: "취소" });
});

test("E4. F-10 바꾸기: 내 예약 칸은 비어 있는 것으로 보고, 바꾼 뒤에도 예약 번호는 그대로다", async ({ page }) => {
  const mine = makeBooking({ from: "12:00", to: "12:30" });
  const other = makeBooking({ number: OTHER_NUMBER, from: "13:00", to: "13:30" });
  await setBookings(mine, other);
  await find(page);

  await button(page, "예약 바꾸기").click();
  await page.getByRole("button", { name: /^염색/ }).click();
  await expect(page.getByRole("button", { name: /^염색/ })).toHaveAttribute("aria-pressed", "true");
  // 고른 날짜 버튼. "5일("을 찾을 때 "15일("은 맞지 않게 한다.
  const dayButton = new RegExp(`(^|\\s)${Number(D.slice(8))}일\\(`);
  await expect(page.getByRole("button", { pressed: true, name: dayButton })).toBeVisible();

  // 10:00~11:30, 13:30~17:30 (13칸)
  await expect(slotLabels(page)).toHaveText([
    "10:00", "10:30", "11:00", "11:30",
    "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  ]);

  await slotLabels(page).filter({ hasText: "11:30" }).click();
  await button(page, "이 시간으로 바꾸기").click();

  await expect(detail(page, "시간")).toHaveText(/^11:30\s*~\s*13:00$/);
  await expect(detail(page, "서비스")).toContainText("염색");
  await expect(detail(page, "날짜")).toHaveText(dateLabel(D));
  await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
  await expectSaved(makeBooking({ service: COLOR, from: "11:30", to: "13:00" }), other);
});

test("E5. F-08, F-10 그사이 찬 시간: 고른 시간에 다른 예약이 들어오면 바꾸지 않는다", async ({ page }) => {
  const mine = makeBooking({ from: "10:00", to: "10:30" });
  const other = makeBooking({ number: OTHER_NUMBER, from: "14:00", to: "14:30" });
  await setBookings(mine);
  await find(page);

  await button(page, "예약 바꾸기").click();
  await slotLabels(page).filter({ hasText: "14:00" }).click();
  await addBooking(other);
  await button(page, "이 시간으로 바꾸기").click();

  // 서버의 답을 받았는지 확인한 뒤, 예약이 그대로인지 본다.
  await expect(result(page, HAIR).getByRole("status")).toBeVisible();
  await expect(detail(page, "시간")).toHaveText(/^10:00\s*~\s*10:30$/);
  await expectSaved(mine, other);
});

// E6과 E8은 오늘 영업일의 24:00~25:00(내일 00:00~01:00) 예약을 쓴다.
// 확정된 예약이면 오늘 0시부터 내일 01:00 전까지, 언제 시험해도 출입 비밀번호를 보여 줘야 하는 때다.

test("E6. F-10~F-12 이용 당일: 출입 비밀번호를 보여 주고, 바꾸거나 취소할 수 없다", async ({ page }) => {
  const booking = makeBooking({ shop: STUDIO, date: TODAY, from: "24:00", to: "25:00" });
  await setBookings(booking);
  const { findBody } = await find(page);

  await expect(result(page, STUDIO).getByText("확정", { exact: true })).toBeVisible();
  await expect(detail(page, "날짜")).toHaveText(dateLabel(TODAY));
  await expect(page.getByText(DOOR_CODE, { exact: true })).toBeVisible();
  // E7과 E8에서 같은 방법으로 번호가 없는지 확인하므로, 있을 때 찾아내는지 여기서 본다.
  expect(findBody.includes(DOOR_CODE), "찾기 결과에 출입 비밀번호가 있는지").toBe(true);

  await expectCannotPress(page, "예약 바꾸기");
  await expectCannotPress(page, "예약 취소");
  await expectSaved(booking);
});

test("E7. F-12 이용일 전: 출입 비밀번호 대신 언제부터 볼 수 있는지 보여 준다", async ({ page }) => {
  await setBookings(makeBooking({ shop: STUDIO, from: "19:00", to: "20:00" }));
  const bodies = await find(page);

  await expect(result(page, STUDIO).getByText("확정", { exact: true })).toBeVisible();
  // 명세서와 앱의 안내에 모두 있는 부분만 확인한다.
  await expect(result(page, STUDIO)).toContainText("0시부터 여기에서 볼 수 있어요");
  await expectNoDoorCode(page, bodies);
});

test("E8. F-12 취소한 예약: 이용 당일이어도 출입 비밀번호를 보여 주지 않는다", async ({ page }) => {
  await setBookings(makeBooking({ shop: STUDIO, date: TODAY, from: "24:00", to: "25:00", status: "취소" }));
  const bodies = await find(page);

  await expect(result(page, STUDIO).getByText("취소", { exact: true })).toBeVisible();
  await expectNoDoorCode(page, bodies);
});

test("E9. F-09 화면 준비: 준비되기 전에는 '예약 찾기'를 누를 수 없고, 준비된 뒤에는 누를 수 있다", async ({ page }) => {
  await setBookings();

  /** 붙잡아 둔 자바스크립트 파일 요청의 수 */
  let held = 0;
  /** 브라우저가 받은 자바스크립트 파일의 수 */
  let received = 0;
  let release;
  const released = new Promise((resolve) => {
    release = resolve;
  });

  page.on("response", (response) => {
    if (response.request().resourceType() === "script") received += 1;
  });
  // 나중에 더한 이 규칙이 먼저 실행된다. 풀어 준 뒤에는 fallback으로 beforeEach의 안전장치도 거친다.
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") {
      held += 1;
      await released;
    }
    return route.fallback();
  });

  try {
    // 붙잡은 파일을 기다리다 멈추지 않게, 화면을 받기 시작하면 바로 다음으로 넘어간다.
    await page.goto("/my-booking", { waitUntil: "commit" });

    await expect(button(page, "예약 찾기")).toBeVisible();
    await expect.poll(() => held, { message: "붙잡아 둔 자바스크립트 파일 요청의 수" }).toBeGreaterThan(0);
    await expect(button(page, "예약 찾기")).toBeDisabled();
    // 버튼을 확인할 때까지 받은 파일이 없어야 정말 막은 것이다.
    expect(received, "풀어 주기 전에 받은 자바스크립트 파일의 수").toBe(0);
  } finally {
    // 중간에 실패해도 붙잡은 요청이 남지 않게 푼다.
    release();
  }

  await expect(button(page, "예약 찾기")).toBeEnabled();
  expect(received, "풀어 준 뒤에 받은 자바스크립트 파일의 수").toBeGreaterThan(0);
  // 버튼을 누르지 않았으므로 앱 서버가 예약을 찾으면 안 된다.
  expect((await getState()).requests, "가짜 서버가 받은 요청").toEqual([]);
});

// ---- 예약 완료 화면 (F-08) ----
// 가짜 서버는 완료 화면이 예약 번호로 예약을 읽는 요청을 거절한다. 그런 요청이 있으면 시험이 실패한다.

const COOKIE = "dangol-booking-receipt";
const BOOKING_NUMBER = /[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}/;
const donePath = (shop) => `/shops/${shop.id}/book/done`;

const doneHeading = (page) => page.getByRole("heading", { name: "예약이 확정되었어요", exact: true });
const emptyHeading = (page) => page.getByRole("heading", { name: "여기에서는 예약 내용을 볼 수 없어요", exact: true });
/** Next.js가 숨겨 둔 앞 화면은 빼고, 지금 보이는 예약 번호 */
const shownNumber = (page) => page.getByText(new RegExp(`^${BOOKING_NUMBER.source}$`)).filter({ visible: true });

/** 예약 화면에서 시작 시각을 고르고 시험용 손님 정보를 적는다. '예약하기'는 누르지 않는다. */
async function fillBooking(page, { shop = HAIR, option = CUT, date = D, slot = "16:30" } = {}) {
  await page.goto(`/shops/${shop.id}/book?option=${option}&date=${date}`);
  // 같은 화면의 '찾기'를 누를 수 있으면 화면이 준비된 것이다. 누르지는 않는다.
  await expect(button(page, "찾기")).toBeEnabled();
  await slotLabels(page).filter({ hasText: slot }).click();
  await page.getByLabel("이름", { exact: true }).fill(NAME);
  await page.getByLabel("휴대폰 번호", { exact: true }).fill(PHONE);
  await page.getByRole("checkbox").check();
}

/** 예약하고, 완료 화면에 나온 예약 번호를 돌려준다. */
async function book(page, choice) {
  await fillBooking(page, choice);
  await button(page, "예약하기").click();
  await expect(doneHeading(page).filter({ visible: true })).toBeVisible();
  return shownNumber(page).textContent();
}

const getReceipt = async (context) => (await context.cookies()).find(({ name }) => name === COOKIE);

/** 예약 내용 없이 안내만 있고, 다시 예약하게 하지 않아야 한다. */
async function expectEmpty(page) {
  await expect(emptyHeading(page)).toBeVisible();
  await expect(page.locator("main")).toContainText("예약이 안 됐다는 뜻은 아니에요");
  await expect(page.getByRole("link", { name: "내 예약 보기", exact: true })).toHaveAttribute("href", "/my-booking");
  await expect(page.locator("main")).not.toContainText("다시 예약");
  await expect(page.locator("dl")).toHaveCount(0);
  await expect(shownNumber(page)).toHaveCount(0);
}

test("E10. F-08 완료 화면: 주소에 번호가 없고, 새로 고쳐도 같은 내용이 보이며 예약은 1건이다", async ({ page }) => {
  await setBookings();
  const number = await book(page);
  await expect(page).toHaveURL(`${APP_URL}${donePath(HAIR)}`);

  const expectReceipt = async () => {
    await expect(shownNumber(page)).toHaveText(number);
    await expect(detail(page, "날짜").filter({ visible: true })).toHaveText(dateLabel(D));
    await expect(detail(page, "시간").filter({ visible: true })).toHaveText(/^16:30\s*~\s*17:00$/);
    await expect(detail(page, "서비스").filter({ visible: true })).toHaveText("커트 (30분)");
    await expect(page.locator("main").filter({ visible: true })).toContainText("예약할 때의 내용");
    await expect(page.locator("main").filter({ visible: true })).toContainText("지금 적어 두세요");
  };
  await expectReceipt();

  const readsBefore = (await getState()).requests.filter((request) => request === "GET bookings").length;
  const reloaded = await (await page.reload()).text();
  await expectReceipt();
  // E11에서 같은 방법으로 예약 내용이 없는지 확인하므로, 있을 때 찾아내는지 여기서 본다.
  expect(reloaded.includes(number), "완료 화면의 응답에 예약 번호가 있는지").toBe(true);
  expect(reloaded.includes("16:30"), "완료 화면의 응답에 예약 시각이 있는지").toBe(true);

  const { requests } = await getState();
  expect(requests.filter((request) => request === "GET bookings"), "완료 화면이 예약을 읽었는지").toHaveLength(readsBefore);
  expect(requests.filter((request) => request === "POST bookings")).toHaveLength(1);
  await expectSaved(makeBooking({ number, from: "16:30", to: "17:00" }));
});

test("E11. F-08 예전 주소: 쿠키가 없으면 번호가 맞아도 예약 내용이 보이지 않고, 없는 번호와 안내가 같다", async ({ browser }) => {
  const booking = makeBooking({ from: "16:30", to: "17:00" });
  await setBookings(booking);

  const texts = [];
  for (const query of [`?number=${NUMBER}`, `?number=${OTHER_NUMBER}`, ""]) {
    await test.step(query || "번호가 없는 주소", async () => {
      const context = await browser.newContext();
      await blockOtherSites(context);
      const page = await context.newPage();
      const body = await (await page.goto(`${APP_URL}${donePath(HAIR)}${query}`)).text();

      await expect(page.locator("h1")).toBeVisible();
      // 주소에 적은 번호는 응답의 주소 정보에 들어갈 수 있으므로, 저장된 예약의 시각으로 확인한다.
      expect(body.includes("16:30"), "응답에 저장된 예약의 시각이 있는지").toBe(false);
      await expectEmpty(page);
      expect((await page.content()).includes("16:30"), "화면에 저장된 예약의 시각이 있는지").toBe(false);
      texts.push(await page.locator("main").innerText());
      await context.close();
    });
  }
  expect(new Set(texts).size, "세 주소의 안내가 같은지").toBe(1);

  const { requests } = await getState();
  // 앱 서버가 가짜 서버에서 가게는 읽고, 예약은 읽지 않았는지 본다.
  expect(requests).toContain("GET shops");
  expect(requests).not.toContain("GET bookings");
  await expectSaved(booking);
});

test("E12. F-08 쿠키: 10분 동안 완료 화면에만 보내고, 이름과 휴대폰 번호는 넣지 않는다", async ({ page, context }) => {
  await setBookings();
  const before = Date.now() / 1000;
  const number = await book(page);
  const after = Date.now() / 1000;

  const receipt = await getReceipt(context);
  expect(receipt).toMatchObject({ httpOnly: true, sameSite: "Lax", path: donePath(HAIR) });
  expect(receipt.expires).toBeGreaterThanOrEqual(before + 595);
  expect(receipt.expires).toBeLessThanOrEqual(after + 605);
  expect(JSON.parse(decodeURIComponent(receipt.value))).toEqual({
    shopId: String(HAIR.id),
    number,
    date: D,
    start: 990,
    minutes: 30,
    service: "커트",
  });

  // 쿠키가 없을 때의 화면을 본다. 10분을 실제로 기다리는 시험은 아니다.
  await context.clearCookies({ name: COOKIE });
  await page.reload();
  await expectEmpty(page);
});

test("E13. F-08 바꾼 쿠키: 다른 예약을 찾지 않고, 값이 틀리면 안내만 보여 준다", async ({ page, context }) => {
  const other = makeBooking({ number: OTHER_NUMBER, service: COLOR, from: "10:00", to: "11:30" });
  await setBookings(other);
  const number = await book(page);
  const receipt = await getReceipt(context);
  const saved = JSON.parse(decodeURIComponent(receipt.value));
  const reads = async () => (await getState()).requests.filter((request) => request === "GET bookings").length;
  const readsBefore = await reads();

  const openWith = async (value) => {
    await context.addCookies([{ ...receipt, value: encodeURIComponent(value) }]);
    expect((await getReceipt(context)).value, "브라우저에 넣은 쿠키").toBe(encodeURIComponent(value));
    const response = await page.goto(donePath(HAIR));
    expect(response.status()).toBe(200);
  };

  // 다른 사람의 번호로 바꾸면 그 번호가 자기 화면에 보일 뿐, 그 예약의 내용은 나오지 않는다.
  await openWith(JSON.stringify({ ...saved, number: OTHER_NUMBER }));
  await expect(shownNumber(page)).toHaveText(OTHER_NUMBER);
  await expect(detail(page, "시간")).toHaveText(/^16:30\s*~\s*17:00$/);
  await expect(detail(page, "서비스")).toHaveText("커트 (30분)");

  const wrong = {
    "JSON이 아닌 값": "{",
    "null": "null",
    // 뒤의 빈칸은 JSON에서 틀린 것이 아니므로, 길이 때문에만 거절된다.
    "너무 긴 값": JSON.stringify(saved) + " ".repeat(1000),
    "모르는 항목": JSON.stringify({ ...saved, extra: "a" }),
    "다른 가게": JSON.stringify({ ...saved, shopId: String(STUDIO.id) }),
    "틀린 번호": JSON.stringify({ ...saved, number: "wrong" }),
    "없는 날짜": JSON.stringify({ ...saved, date: "2026-02-30" }),
    "먼 날짜": JSON.stringify({ ...saved, date: addDays(TODAY, 30) }),
    "틀린 시작 시각": JSON.stringify({ ...saved, start: 991 }),
    "숫자가 아닌 길이": JSON.stringify({ ...saved, minutes: "30" }),
    "너무 긴 길이": JSON.stringify({ ...saved, minutes: 510 }),
    "긴 서비스 이름": JSON.stringify({ ...saved, service: "가".repeat(21) }),
    "빠진 서비스": JSON.stringify({ ...saved, service: null }),
  };
  for (const [name, value] of Object.entries(wrong)) {
    await test.step(name, async () => {
      await openWith(value);
      await expectEmpty(page);
    });
  }
  // 바꾸지 않은 쿠키를 같은 방법으로 넣으면 다시 보인다. 위에서 쿠키를 제대로 넣었는지 확인한다.
  await openWith(JSON.stringify(saved));
  await expect(shownNumber(page)).toHaveText(number);

  expect(await reads(), "완료 화면이 예약을 읽었는지").toBe(readsBefore);
  await expectSaved(other, makeBooking({ number, from: "16:30", to: "17:00" }));
});

test("E14. F-08 이어서 예약하기: 같은 탭에서 두 번 예약하면 두 번째 예약이 보인다", async ({ page, context }) => {
  await setBookings();
  const firstNumber = await book(page);

  // 주소를 새로 열지 않고 화면의 링크로 옮긴다. Next.js가 첫 번째 완료 화면을 숨겨 둘 수 있기 때문이다.
  await page.evaluate(() => {
    window.samePage = true;
  });
  const link = (name) => page.getByRole("link", { name }).filter({ visible: true });
  await link("가게 화면으로 돌아가기").click();
  await link("예약하기").click();
  await link(/^커트/).click();
  const day = new RegExp(`(^|\\s)${Number(D.slice(8))}일\\(`);
  await link(day).click();
  const visibleSlots = slotLabels(page).filter({ visible: true });
  await visibleSlots.filter({ hasText: "17:30" }).click();
  await page.getByLabel("이름", { exact: true }).filter({ visible: true }).fill(NAME);
  await page.getByLabel("휴대폰 번호", { exact: true }).filter({ visible: true }).fill(PHONE);
  await page.getByRole("checkbox").filter({ visible: true }).check();
  await button(page, "예약하기").filter({ visible: true }).click();

  const expectSecond = async (target) => {
    await expect(detail(target, "시간").filter({ visible: true })).toHaveText(/^17:30\s*~\s*18:00$/);
    await expect(shownNumber(target)).toHaveCount(1);
    await expect(shownNumber(target)).not.toHaveText(firstNumber);
  };
  await expectSecond(page);
  await expect(page).toHaveURL(`${APP_URL}${donePath(HAIR)}`);
  expect(await page.evaluate(() => window.samePage), "페이지 전체를 새로 열지 않았는지").toBe(true);
  const secondNumber = await shownNumber(page).textContent();

  await page.goBack();
  await expect(doneHeading(page).filter({ visible: true })).toHaveCount(0);
  await page.goForward();
  await expectSecond(page);

  // 다른 탭에서 열어도 마지막 예약이 보인다.
  const otherTab = await context.newPage();
  await blockOtherSites(otherTab);
  await otherTab.goto(donePath(HAIR));
  await expectSecond(otherTab);
  await page.reload();
  await expectSecond(page);

  await expectSaved(
    makeBooking({ number: firstNumber, from: "16:30", to: "17:00" }),
    makeBooking({ number: secondNumber, from: "17:30", to: "18:00" }),
  );
});

test("E15. F-08, F-12 연습실의 새벽 예약: 영업일과 안내가 맞고, 출입 비밀번호는 어디에도 없다", async ({ page, context }) => {
  await setBookings();
  const responses = [];
  page.on("response", (response) => {
    if (response.url().startsWith(`${APP_URL}/shops/`)) responses.push(response);
  });
  const number = await book(page, { shop: STUDIO, option: 60, slot: "00:30" });

  await expect(detail(page, "날짜").filter({ visible: true })).toHaveText(dateLabel(D));
  await expect(detail(page, "시간").filter({ visible: true })).toHaveText(/00:30\s*~\s*.*01:30$/);
  await expect(detail(page, "이용 시간").filter({ visible: true })).toHaveText("1시간");
  await expect(page.locator("main").filter({ visible: true })).toContainText(`${dateLabel(D)} 0시부터 내 예약 화면에서`);
  await page.reload();
  await expect(shownNumber(page)).toHaveText(number);

  const bodies = await Promise.all(responses.map((response) => response.text().catch(() => "")));
  // 응답을 제대로 읽었는지 먼저 확인한다.
  expect(bodies.some((body) => body.includes(number)), "응답에 예약 번호가 있는지").toBe(true);
  expect(bodies.some((body) => body.includes(DOOR_CODE)), "응답에 출입 비밀번호가 있는지").toBe(false);
  expect((await page.content()).includes(DOOR_CODE), "화면에 출입 비밀번호가 있는지").toBe(false);
  expect((await getReceipt(context)).value.includes(DOOR_CODE), "쿠키에 출입 비밀번호가 있는지").toBe(false);

  // 다른 가게의 완료 화면에는 이 쿠키를 보내지 않는다.
  await page.goto(donePath(HAIR));
  await expectEmpty(page);
  await expectSaved(makeBooking({ number, shop: STUDIO, from: "24:30", to: "25:30" }));
});

test("E16. F-08 저장하지 못한 예약: 그사이 찬 시간이면 쿠키를 만들거나 완료 화면으로 옮기지 않는다", async ({ page, context }) => {
  await setBookings();
  await fillBooking(page);
  const other = makeBooking({ from: "16:30", to: "17:00" });
  await addBooking(other);
  await button(page, "예약하기").click();

  await expect(page.locator('p[role="alert"]')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`^${APP_URL}/shops/${HAIR.id}/book\\?`));
  expect(await getReceipt(context)).toBeUndefined();
  await expectSaved(other);
});

test("E17. F-08, F-11 예약한 뒤 취소: 완료 화면은 예약할 때의 내용이라고 알리고, 내 예약은 취소를 보여 준다", async ({ page, context }) => {
  await setBookings();
  const number = await book(page);

  const myBooking = await context.newPage();
  await blockOtherSites(myBooking);
  await find(myBooking, number);
  await button(myBooking, "예약 취소").click();
  await button(myBooking, "취소하기").click();
  await expect(result(myBooking, HAIR).getByText("취소", { exact: true })).toBeVisible();

  await page.reload();
  await expect(shownNumber(page)).toHaveText(number);
  await expect(page.locator("main")).toContainText("예약할 때의 내용");
  await expect(page.locator("main")).toContainText("지금 내용은 내 예약에서 확인해 주세요");
  await expectSaved(makeBooking({ number, from: "16:30", to: "17:00", status: "취소" }));
});

// ---- 두 번호 확인 횟수 (F-09~F-11) ----
// 가짜 서버가 흉내 낸 함수로 앱의 순서와 안내를 확인한다. 실제 SQL과 잠금, 15분이 지난 뒤는 확인하지 못한다.
// 화면에는 시험용 휴대폰 번호만 넣으므로, 틀린 시도는 저장된 번호를 바꿔서 만든다(E2와 같다).

const WRONG_PHONE = "시험용-다른-번호";
const BLOCKED = "잠시 막혔어요";
const UNCHANGED = "이번 요청으로 예약은 바뀌거나 취소되지 않았어요";

/** 예약만 바꾼다. 앞에서 틀린 시도는 그대로 남는다. */
const replaceBookings = (...bookings) => callTestApi("replace", bookings);
const addAttempts = (number, count) => callTestApi("attempts", { number, count });
const setFailures = (failures) => callTestApi("fail", failures);
const countEvents = async (name) => (await getState()).events.filter((event) => event === name).length;
const alertText = (page) => page.locator('p[role="alert"]');

/** 이미 연 화면에서 다시 찾고, 서버의 답을 받을 때까지 기다린다. */
async function findAgain(page, number = NUMBER, phone = PHONE) {
  await page.getByLabel("예약 번호").fill(number);
  await page.getByLabel("휴대폰 번호").fill(phone);
  return pressAndWait(page, "예약 찾기");
}

async function pressAndWait(page, name) {
  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().startsWith(APP_URL),
  );
  await button(page, name).click();
  const body = await (await answered).text();
  await expect(button(page, "예약 찾기")).toBeEnabled();
  return body;
}

test("E18. F-09 횟수: 같은 예약 번호로 5번 틀리면, 6번째는 두 번호가 맞아도 찾지 않는다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings({ ...booking, customers: { name: NAME, phone: WRONG_PHONE } });
  await find(page);
  await expect(alertText(page)).toContainText("찾지 못했어요");
  // 소문자로 쓰거나 앞뒤에 빈칸을 넣어도 같은 번호로 센다.
  for (const number of [NUMBER.toLowerCase(), ` ${NUMBER} `, NUMBER, NUMBER]) {
    await findAgain(page, number);
    await expect(alertText(page)).toContainText("찾지 못했어요");
  }

  // 저장된 휴대폰 번호를 맞게 바꿔, 이제는 두 번호가 맞다.
  await replaceBookings(booking);
  const body = await findAgain(page);
  await expect(result(page, HAIR)).toHaveCount(0);
  expect(body.includes(NUMBER), "막힌 답에 예약 번호가 있는지").toBe(false);
  await expect(alertText(page)).toContainText(BLOCKED);
  // 찾기에서는 바꾸거나 취소하려고 하지 않았으므로 이 안내가 없다.
  await expect(alertText(page)).not.toContainText(UNCHANGED);

  const { attempts, events, requests } = await getState();
  expect(attempts).toHaveLength(5);
  // 시도 번호와 예약 번호만 남는다(시각은 실제 저장소 함수가 적는다).
  expect(attempts.every((attempt) => attempt.booking_number === NUMBER)).toBe(true);
  // 매번 예약을 찾기 전에 시도를 먼저 저장하고, 막히면 찾지 않는다.
  expect(events).toEqual([...Array(5).fill(["start_lookup", "GET bookings"]).flat(), "blocked"]);
  expect(requests.filter((request) => request === "GET bookings")).toHaveLength(5);
  await expectSaved(booking);
});

test("E19. F-09~F-11 함께 세기: 찾기, 바꾸기 선택지, 바꾸기, 취소의 틀린 시도를 합쳐서 센다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  const wrongPhone = { ...booking, customers: { name: NAME, phone: WRONG_PHONE } };
  await setBookings(booking);
  const expectAttempts = async (count) => expect((await getState()).attempts).toHaveLength(count);

  await test.step("바꾸기 선택지", async () => {
    await find(page);
    await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
    await replaceBookings(wrongPhone);
    await pressAndWait(page, "예약 바꾸기");
    await expect(alertText(page)).toContainText("바꿀 수 없어요");
    await expectAttempts(1);
  });

  await test.step("바꾸기", async () => {
    await replaceBookings(booking);
    await pressAndWait(page, "예약 바꾸기");
    await slotLabels(page).filter({ hasText: "14:00" }).click();
    await replaceBookings(wrongPhone);
    await pressAndWait(page, "이 시간으로 바꾸기");
    await expect(alertText(page)).toContainText("찾지 못했어요");
    await expectAttempts(2);
  });

  await test.step("취소", async () => {
    await replaceBookings(booking);
    await findAgain(page);
    await button(page, "예약 취소").click();
    await replaceBookings(wrongPhone);
    await pressAndWait(page, "취소하기");
    await expect(alertText(page)).toContainText("찾지 못했어요");
    await expectAttempts(3);
  });

  await test.step("찾기 두 번을 더하면 5번이고, 다음은 막힌다", async () => {
    for (const count of [4, 5]) {
      await findAgain(page);
      await expectAttempts(count);
    }
    await replaceBookings(booking);
    await findAgain(page);
    await expect(alertText(page)).toContainText(BLOCKED);
    await expectAttempts(5);
  });
  await expectSaved(booking);
});

test("E20. F-10, F-11 막힌 바꾸기와 취소: 예약이 바뀌지 않았다고 알리고, 예약을 찾지 않는다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });

  /** 예약을 찾아 press 직전까지 간 뒤, 다른 사람이 5번 틀린 것처럼 막고 누른다. */
  async function pressWhenBlocked(prepare, name) {
    await setBookings(booking);
    await find(page);
    await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
    await prepare();
    const reads = await countEvents("GET bookings");
    await addAttempts(NUMBER, 5);
    const body = await pressAndWait(page, name);

    await expect(alertText(page)).toContainText(BLOCKED);
    await expect(alertText(page)).toContainText(UNCHANGED);
    expect(body.includes(NUMBER), "막힌 답에 예약 번호가 있는지").toBe(false);
    expect(await countEvents("blocked")).toBe(1);
    expect(await countEvents("GET bookings"), "막힌 뒤에 예약을 찾았는지").toBe(reads);
    expect((await getState()).attempts).toHaveLength(5);
    await expectSaved(booking);
  }

  await test.step("바꾸기 선택지", async () => {
    await pressWhenBlocked(async () => {}, "예약 바꾸기");
    // 마감이 지났거나 취소된 예약이라고 잘못 안내하지 않는다.
    await expect(alertText(page)).not.toContainText("마감");
  });
  await test.step("바꾸기", async () => {
    await pressWhenBlocked(async () => {
      await pressAndWait(page, "예약 바꾸기");
      await slotLabels(page).filter({ hasText: "14:00" }).click();
    }, "이 시간으로 바꾸기");
  });
  await test.step("취소", async () => {
    await pressWhenBlocked(() => button(page, "예약 취소").click(), "취소하기");
  });
});

test("E21. F-09 없는 번호: 똑같이 세고 안내도 같으며, 다른 번호는 막지 않는다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings({ ...booking, customers: { name: NAME, phone: WRONG_PHONE } });
  await find(page, OTHER_NUMBER);

  const notices = { before: [], after: [] };
  for (const number of [OTHER_NUMBER, NUMBER]) {
    for (let i = number === OTHER_NUMBER ? 1 : 0; i < 5; i++) await findAgain(page, number);
    await expect(alertText(page)).toContainText("찾지 못했어요");
    notices.before.push(await alertText(page).textContent());
    await findAgain(page, number);
    await expect(alertText(page)).toContainText(BLOCKED);
    notices.after.push(await alertText(page).textContent());
  }
  expect(notices.before[0]).toBe(notices.before[1]);
  expect(notices.after[0], "없는 번호와 있는 번호의 막힌 안내").toBe(notices.after[1]);
  // 어느 번호가 틀렸는지, 예약이 있는지 알리지 않는다.
  expect(notices.after[0]).not.toMatch(/예약 번호|휴대폰 번호|찾지 못|없는/);

  const { attempts } = await getState();
  for (const number of [OTHER_NUMBER, NUMBER]) {
    expect(attempts.filter(({ booking_number }) => booking_number === number)).toHaveLength(5);
  }

  // 모양이 틀린 번호는 세지도 찾지도 않는다.
  const { events: eventsBefore } = await getState();
  await findAgain(page, "WRONG");
  await expect(alertText(page)).toContainText("찾지 못했어요");
  await findAgain(page, NUMBER, "010-0000");
  await expect(alertText(page)).toContainText("찾지 못했어요");
  expect((await getState()).events).toEqual(eventsBefore);
});

test("E22. F-09, F-10 맞는 시도: 여러 번 확인해도 막히지 않고, 앞서 틀린 시도는 남는다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings(booking);
  await find(page);
  await expect(detail(page, "예약 번호")).toHaveText(NUMBER);

  // 선택지를 여는 것까지 8번 맞게 확인한다.
  for (let i = 0; i < 6; i++) await findAgain(page);
  await pressAndWait(page, "예약 바꾸기");
  await expect(slotLabels(page).first()).toBeVisible();
  let state = await getState();
  expect(state.attempts).toEqual([]);
  expect(state.events).toEqual(Array(8).fill(["start_lookup", "GET bookings", "finish_lookup"]).flat());

  // 4번 틀린 뒤 한 번 맞아도 4번은 남는다. 한 번 더 틀리면 5번이 되어, 다음에는 맞아도 막힌다.
  await addAttempts(NUMBER, 4);
  const wrong = (await getState()).attempts;
  await findAgain(page);
  await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
  expect((await getState()).attempts).toEqual(wrong);

  await replaceBookings({ ...booking, customers: { name: NAME, phone: WRONG_PHONE } });
  await findAgain(page);
  await expect(alertText(page)).toContainText("찾지 못했어요");
  await replaceBookings(booking);
  await findAgain(page);
  await expect(alertText(page)).toContainText(BLOCKED);
  state = await getState();
  expect(state.attempts).toHaveLength(5);
  await expectSaved(booking);
});

test("E23. F-09, F-10 오류: 횟수를 확인하지 못하면 찾지 않고, 확인을 마치지 못한 시도는 남긴다", async ({ page }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30" });
  await setBookings(booking);
  await find(page);
  await expect(detail(page, "예약 번호")).toHaveText(NUMBER);

  for (const failure of ["error", "odd", "empty"]) {
    await test.step(`시도 저장: ${failure}`, async () => {
      await setBookings(booking);
      await setFailures({ start_lookup: failure });
      await findAgain(page);
      await expect(alertText(page)).toContainText("문제가 생겼어요");
      await expect(result(page, HAIR)).toHaveCount(0);
      expect((await getState()).requests, "횟수를 확인하지 못했을 때 표를 읽었는지").toEqual([]);
    });
  }

  await test.step("시도를 저장한 뒤 예약을 읽지 못함", async () => {
    await setBookings(booking);
    await setFailures({ read: "error" });
    await findAgain(page);
    await expect(alertText(page)).toContainText("문제가 생겼어요");
    const { attempts, events } = await getState();
    expect(attempts).toHaveLength(1);
    expect(events).toEqual(["start_lookup", "GET bookings"]);
  });

  await test.step("맞는 시도를 지우지 못함", async () => {
    await setBookings(booking);
    await setFailures({ finish_lookup: "error" });
    await findAgain(page);
    await expect(detail(page, "예약 번호")).toHaveText(NUMBER);
    expect((await getState()).attempts).toHaveLength(1);
  });

  await test.step("바꾸기 선택지에서 횟수를 확인하지 못함", async () => {
    await setFailures({ start_lookup: "error" });
    await pressAndWait(page, "예약 바꾸기");
    await expect(alertText(page)).toContainText("문제가 생겼어요");
    await expect(alertText(page)).not.toContainText("마감");
  });
  await expectSaved(booking);
});

test("E24. F-09 동시에 찾기: 일곱 탭에서 함께 찾아도 예약은 5번까지만 찾는다", async ({ page, context }) => {
  const booking = makeBooking({ from: "10:00", to: "10:30", savedPhone: WRONG_PHONE });
  await setBookings(booking);

  const tabs = [page];
  while (tabs.length < 7) {
    const tab = await context.newPage();
    await blockOtherSites(tab);
    tabs.push(tab);
  }
  for (const tab of tabs) {
    await tab.goto("/my-booking");
    await expect(button(tab, "예약 찾기")).toBeEnabled();
    await tab.getByLabel("예약 번호").fill(NUMBER);
    await tab.getByLabel("휴대폰 번호").fill(PHONE);
  }
  await Promise.all(tabs.map((tab) => pressAndWait(tab, "예약 찾기")));

  const notices = await Promise.all(tabs.map((tab) => alertText(tab).textContent()));
  expect(notices.filter((notice) => notice.includes("찾지 못했어요"))).toHaveLength(5);
  expect(notices.filter((notice) => notice.includes(BLOCKED))).toHaveLength(2);
  expect(await countEvents("GET bookings")).toBe(5);
  expect((await getState()).attempts).toHaveLength(5);
  await expectSaved(booking);
});
