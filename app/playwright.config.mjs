// 내 예약 화면 시험 설정. 실행: npm run test:e2e
//
// 이 화면에서는 예약을 바꾸고 취소할 수 있으므로, 실제 Supabase에 연결하면 진짜 예약이 바뀔 수 있다.
// 아래 안전장치를 빼거나 느슨하게 바꾸지 않는다.
// - 앱 서버에는 가짜 주소와 키를 직접 준다. 직접 준 값은 .env.local보다 먼저 쓰인다.
// - NODE_ENV=test로 켜서 Next.js가 .env.local을 읽지 않게 한다.
//   시작 기록의 "Environments"에 .env.local이 나오면 시험을 멈추고 까닭을 찾는다.
// - reuseExistingServer는 늘 false로 둔다. true로 두면 실제 Supabase를 쓰는 서버에 시험할 수 있다.
// - 한 번에 하나씩 시험하고, 하나라도 실패하면 멈춘다. 자동으로 다시 시험하지 않는다.
//   예약을 찾기만 하는 E1이 먼저라서, E1이 실패하면 바꾸기와 취소는 시험하지 않는다.

import { defineConfig } from "@playwright/test";

const APP_URL = "http://localhost:3100";
/** e2e/fake-supabase.mjs의 주소, 키와 같다. */
const FAKE_SUPABASE_URL = "http://127.0.0.1:3101";
const FAKE_KEY = "test-key";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.mjs",
  outputDir: "./test-results",
  reporter: "list",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  maxFailures: 1,
  use: {
    baseURL: APP_URL,
    // 브라우저를 내려받지 않고 이 컴퓨터에 설치된 Chrome을 쓴다.
    browserName: "chromium",
    channel: "chrome",
    // 휴대폰 크기의 화면
    viewport: { width: 390, height: 844 },
    locale: "ko-KR",
    screenshot: "only-on-failure",
    trace: "off",
    video: "off",
  },
  webServer: [
    {
      name: "가짜 Supabase",
      command: "node e2e/fake-supabase.mjs",
      url: `${FAKE_SUPABASE_URL}/__test/health`,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      name: "앱 서버",
      command: "npm run dev -- --hostname localhost --port 3100",
      url: `${APP_URL}/my-booking`,
      reuseExistingServer: false,
      stdout: "pipe",
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
      env: {
        NODE_ENV: "test",
        SUPABASE_URL: FAKE_SUPABASE_URL,
        SUPABASE_SECRET_KEY: FAKE_KEY,
        SUPABASE_PUBLISHABLE_KEY: FAKE_KEY,
        // 빈 값이면 말로 예약 찾기(F-15)가 Claude에 보내지 않는다.
        ANTHROPIC_API_KEY: "",
        NEXT_TELEMETRY_DISABLED: "1",
        // 실제 서버처럼 UTC에서도 맞는지 본다.
        TZ: "UTC",
      },
    },
  ],
});
