// 빈 시간 계산(lib/slots.ts의 getAvailableSlots) 시험 13개. 실행: npm test
//
// - 정답은 docs/spec.md의 규칙으로 정했다. 시험이 실패해도 앱의 결과를 보고 정답을 바꾸지 않는다.
//   명세서와 시험, 앱 코드 중 무엇이 틀렸는지 먼저 확인한다.
// - 정답은 시작 시각이다. "10:00~17:00"은 10:00부터 17:00까지 30분마다 있다는 뜻이다(17:00도 포함).
//   적지 않은 시각은 나오면 안 된다. 자정을 넘으면 24를 더해 적는다(다음 날 00:30은 24:30).
// - 저장된 예약은 직접 넘긴다. 저장소에서 예약을 바르게 읽는지는 tests/taken-ranges.test.mjs에서 시험한다.

import assert from "node:assert/strict";
import { test } from "node:test";

// 서버는 UTC로 돌 수 있다. 한국 시간인 컴퓨터에서만 맞는 계산을 찾으려고, 앱 코드를 불러오기 전에 UTC로 맞춘다.
process.env.TZ = "UTC";
assert.equal(new Date(2026, 0, 1).getTimezoneOffset(), 0, "시험의 시간대를 UTC로 맞추지 못했어요.");

const { getAvailableSlots, instantToAbsolute, nowInSeoul } = await import("../lib/slots.ts");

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
function makeShop(name, open, close, closedDays = []) {
  const hours = {};
  for (let weekday = 0; weekday <= 6; weekday++) {
    hours[weekday] = closedDays.includes(weekday)
      ? { closed: true }
      : { closed: false, open: toMinutes(open), close: toMinutes(close) };
  }
  return { name, hours };
}

// 명세서 3장의 영업시간
const hair = makeShop("한결 헤어", "10:00", "19:00", [1]);
const studio = makeShop("소리마루 연습실", "09:00", "26:00");

/**
 * 빈 시간을 계산해 정답과 비교한다.
 * now와 bookings는 한국 시간("2026-12-03T12:00")으로 적는다. +09:00을 붙여 앱의 변환 함수에 넣는다.
 */
function check({ shop, date, minutes, now = "2026-12-02T12:00", bookings = [], answer, count }) {
  const expected = everyHalfHour(answer);
  assert.equal(expected.length, count, "정답의 칸 수가 맞지 않아요. 시험에 적은 정답을 확인하세요.");

  const taken = bookings.map(([from, to]) => [
    instantToAbsolute(`${from}:00+09:00`),
    instantToAbsolute(`${to}:00+09:00`),
  ]);
  const slots = getAvailableSlots(shop, minutes, date, nowInSeoul(new Date(`${now}:00+09:00`)), taken);

  assert.deepEqual(
    slots.map((slot) => toClock(slot.start)),
    expected,
  );
  return slots;
}

// ---- 한결 헤어 ----

test("1. F-07 닫는 시각: 펌은 19:00까지 끝나는 17:00이 마지막이다", () => {
  check({ shop: hair, date: "2026-12-03", minutes: 120, answer: ["10:00~17:00"], count: 15 });
});

test("2. F-04, F-07 쉬는 날: 월요일에는 빈 시간이 없다", () => {
  check({ shop: hair, date: "2026-12-07", minutes: 30, answer: [], count: 0 });
});

test("3. F-07 지난 시간: 13:10에는 13:30부터 보여 준다", () => {
  check({
    shop: hair,
    date: "2026-12-02",
    minutes: 30,
    now: "2026-12-02T13:10",
    answer: ["13:30~18:30"],
    count: 11,
  });
});

test("4. F-07 바로 앞뒤: 예약이 시작할 때 끝나거나 예약이 끝날 때 시작하면 겹치지 않는다", () => {
  check({
    shop: hair,
    date: "2026-12-03",
    minutes: 30,
    bookings: [["2026-12-03T12:00", "2026-12-03T13:30"]],
    answer: ["10:00~11:30", "13:30~18:30"],
    count: 15,
  });
});

test("5. F-07 두 예약 사이: 염색 시간과 길이가 똑같은 빈 시간에 예약할 수 있다", () => {
  check({
    shop: hair,
    date: "2026-12-03",
    minutes: 90,
    bookings: [
      ["2026-12-03T10:00", "2026-12-03T11:30"],
      ["2026-12-03T13:00", "2026-12-03T15:00"],
    ],
    answer: ["11:30", "15:00~17:30"],
    count: 7,
  });
});

test("6. F-07 긴 서비스 중간의 짧은 예약: 펌 시간 안에 30분 예약이 있으면 겹친다", () => {
  check({
    shop: hair,
    date: "2026-12-03",
    minutes: 120,
    bookings: [["2026-12-03T14:00", "2026-12-03T14:30"]],
    answer: ["10:00~12:00", "14:30~17:00"],
    count: 11,
  });
});

// ---- 소리마루 연습실 ----

test("7. F-07 다음 날 02:00에 닫음: 01:00이 마지막이고, 자정을 넘은 칸에는 실제 날짜를 적는다", () => {
  const slots = check({
    shop: studio,
    date: "2026-12-04",
    minutes: 60,
    answer: ["09:00~25:00"],
    count: 33,
  });
  assert.equal(slots.find((slot) => slot.start === toMinutes("24:30"))?.label, "5일(토) 00:30");
});

test("8. F-07 자정을 넘는 예약: 자정 앞뒤의 겹치는 칸을 모두 뺀다", () => {
  check({
    shop: studio,
    date: "2026-12-04",
    minutes: 60,
    bookings: [["2026-12-04T23:30", "2026-12-05T00:30"]],
    answer: ["09:00~22:30", "24:30~25:00"],
    count: 30,
  });
});

test("9. F-07 새벽 예약: 5일 00:30 예약은 4일 영업일의 칸과 겹친다", () => {
  check({
    shop: studio,
    date: "2026-12-04",
    minutes: 60,
    bookings: [["2026-12-05T00:30", "2026-12-05T01:30"]],
    answer: ["09:00~23:30"],
    count: 30,
  });
});

test("10. F-07 새벽 예약: 5일 00:30 예약은 5일 영업일의 칸과 겹치지 않는다", () => {
  check({
    shop: studio,
    date: "2026-12-05",
    minutes: 60,
    bookings: [["2026-12-05T00:30", "2026-12-05T01:30"]],
    answer: ["09:00~25:00"],
    count: 33,
  });
});

test("11. F-07 자정이 지난 지금: 5일 00:10에는 4일 영업일의 남은 새벽만 보여 준다", () => {
  check({
    shop: studio,
    date: "2026-12-04",
    minutes: 60,
    now: "2026-12-05T00:10",
    answer: ["24:30~25:00"],
    count: 2,
  });
});

test("12. F-04, F-07 쉬는 날 전날의 새벽: 토요일에 쉬어도 금요일 영업은 토요일 02:00까지다", () => {
  const closedOnSaturday = makeShop("토요일에 쉬는 연습실(가정)", "09:00", "26:00", [6]);
  check({ shop: closedOnSaturday, date: "2026-12-04", minutes: 60, answer: ["09:00~25:00"], count: 33 });
  check({ shop: closedOnSaturday, date: "2026-12-05", minutes: 60, answer: [], count: 0 });
});

// ---- 지금과 같은 시각 ----

test("13. F-07 시작 시각이 지금과 같음: 13:30에는 13:30을 빼고 14:00부터 보여 준다", () => {
  check({
    shop: hair,
    date: "2026-12-02",
    minutes: 30,
    now: "2026-12-02T13:30",
    answer: ["14:00~18:30"],
    count: 10,
  });
});
