// 저장된 예약 읽기(lib/bookings.ts의 getTakenRanges) 시험 5개. 실행: npm test
//
// - 가짜 예약을 앱의 getTakenRanges로 읽고, 그 결과로 빈 시간까지 계산해 정답과 비교한다.
//   읽는 범위를 숫자로 정하지 않고, 꼭 읽어야 할 예약이 빈 시간에 반영되는지 확인한다.
// - 실제 Supabase에는 접속하지 않는다(tests/helpers/load-bookings.mjs).
// - 정답은 docs/spec.md의 규칙으로 정했다. 시험이 실패해도 앱의 결과를 보고 정답을 바꾸지 않는다.
// - 정답을 적는 방법은 tests/slots.test.mjs와 같다. 자정을 넘으면 24를 더한다(다음 날 21:30은 45:30).

import assert from "node:assert/strict";
import { test } from "node:test";
import { getRequestCount, loadGetTakenRanges, setSavedBookings } from "./helpers/load-bookings.mjs";

// 서버처럼 UTC에서도 맞는지 보려고, 앱 코드를 불러오기 전에 시간대를 UTC로 맞춘다.
process.env.TZ = "UTC";
assert.equal(new Date(2026, 0, 1).getTimezoneOffset(), 0, "시험의 시간대를 UTC로 맞추지 못했어요.");

const getTakenRanges = await loadGetTakenRanges();
const { getAvailableSlots, nowInSeoul } = await import("../lib/slots.ts");

// ---- 시험에 쓰는 도우미 (정답이 앱과 함께 틀리지 않게, 앱의 시각 계산 함수를 쓰지 않는다) ----

/** "24:30" → 1470 */
function toMinutes(clock) {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 1470 → "24:30" */
function toClock(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** ["10:00~11:00", "13:30"] → ["10:00", "10:30", "11:00", "13:30"] */
function everyHalfHour(ranges) {
  return ranges.flatMap((range) => {
    const [from, to = from] = range.split("~");
    const starts = [];
    for (let m = toMinutes(from); m <= toMinutes(to); m += 30) starts.push(toClock(m));
    return starts;
  });
}

/** 요일마다 영업시간이 같고, closedDays(0 = 일요일 … 6 = 토요일)에는 쉬는 가게 */
function makeShop(id, name, open, close, closedDays = []) {
  const hours = {};
  for (let weekday = 0; weekday <= 6; weekday++) {
    hours[weekday] = closedDays.includes(weekday)
      ? { closed: true }
      : { closed: false, open: toMinutes(open), close: toMinutes(close) };
  }
  return { id, name, hours };
}

// 명세서 3장의 영업시간. 가게 번호는 시험에서만 쓰는 번호다.
const HAIR = "101";
const STUDIO = "102";
const hair = makeShop(HAIR, "한결 헤어", "10:00", "19:00", [1]);
const studio = makeShop(STUDIO, "소리마루 연습실", "09:00", "26:00");

/** 가짜 예약을 읽어 빈 시간을 계산하고 정답과 비교한다. 지금은 모두 12월 2일(수) 12:00이다. */
async function check({ shop, date, minutes, saved, myNumber, answer, count }) {
  const expected = everyHalfHour(answer);
  assert.equal(expected.length, count, "정답의 칸 수가 맞지 않아요. 시험에 적은 정답을 확인하세요.");

  setSavedBookings(saved);
  const taken = await getTakenRanges(shop, date, myNumber);
  // 가짜 Supabase에 요청하지 않았는데 통과하는 일을 막는다.
  assert.equal(getRequestCount(), 1, "저장된 예약을 한 번 읽어야 해요.");

  const now = nowInSeoul(new Date("2026-12-02T12:00:00+09:00"));
  assert.deepEqual(
    getAvailableSlots(shop, minutes, date, now, taken).map((slot) => toClock(slot.start)),
    expected,
  );
}

test("R1. F-07 마지막 새벽 예약: 4일 영업일을 볼 때 5일 01:00 예약도 읽는다", async () => {
  await check({
    shop: studio,
    date: "2026-12-04",
    minutes: 60,
    saved: [
      { shopId: STUDIO, number: "TEST-2222", from: "2026-12-05T01:00", to: "2026-12-05T02:00", status: "확정" },
    ],
    answer: ["09:00~24:00"],
    count: 31,
  });
});

test("R2. F-03, F-07 가장 긴 영업일: 다음 날 23:30에 끝나는 예약까지 읽는다", async () => {
  // 금요일 23:30부터 토요일 23:30까지만 여는 가게(가정). 하루에 열 수 있는 가장 긴 시간(24시간)이다.
  const longest = makeShop(STUDIO, "금요일에만 여는 연습실(가정)", "23:30", "47:30", [0, 1, 2, 3, 4, 6]);
  await check({
    shop: longest,
    date: "2026-12-04",
    minutes: 60,
    saved: [
      { shopId: STUDIO, number: "TEST-2222", from: "2026-12-05T22:30", to: "2026-12-05T23:30", status: "확정" },
    ],
    answer: ["23:30~45:30"],
    count: 45,
  });
});

test("R3. F-11 취소한 예약: 취소한 칸은 다시 빈 칸이다", async () => {
  await check({
    shop: hair,
    date: "2026-12-03",
    minutes: 30,
    saved: [
      { shopId: HAIR, number: "TEST-2222", from: "2026-12-03T12:00", to: "2026-12-03T13:30", status: "취소" },
    ],
    answer: ["10:00~18:30"],
    count: 18,
  });
});

test("R4. F-07, 3장 다른 가게의 예약: 소리마루 예약은 한결 헤어의 빈 시간에 영향을 주지 않는다", async () => {
  await check({
    shop: hair,
    date: "2026-12-03",
    minutes: 30,
    saved: [
      { shopId: STUDIO, number: "TEST-2222", from: "2026-12-03T12:00", to: "2026-12-03T13:00", status: "확정" },
    ],
    answer: ["10:00~18:30"],
    count: 18,
  });
});

test("R5. F-10 예약 바꾸기: 내 예약 칸만 비어 있는 것으로 보고, 다른 예약은 뺀다", async () => {
  await check({
    shop: hair,
    date: "2026-12-03",
    minutes: 90,
    saved: [
      { shopId: HAIR, number: "TEST-2222", from: "2026-12-03T12:00", to: "2026-12-03T12:30", status: "확정" },
      { shopId: HAIR, number: "TEST-3333", from: "2026-12-03T13:00", to: "2026-12-03T13:30", status: "확정" },
    ],
    myNumber: "TEST-2222",
    answer: ["10:00~11:30", "13:30~17:30"],
    count: 13,
  });
});
