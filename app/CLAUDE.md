# CLAUDE.md

「단골」을 고칠 때 Claude Code가 먼저 읽는 안내다.

@AGENTS.md

## 프로젝트 개요

「단골」은 동네 가게 예약 앱이다. 첫 화면, 가게, 예약, 예약 완료 화면은 가게·서비스·영업시간을 Supabase에서 읽는다. 예약하기를 누르면 손님과 예약이 Supabase에 저장되고, 예약 완료 화면은 10분짜리 쿠키에 담긴 예약할 때의 내용을 보여 준다. 빈 칸 계산은 저장된 확정 예약을 뺀다. 내 예약 화면은 예약 번호와 휴대폰 번호를 서버 액션으로 보내, 둘 다 맞는 저장된 예약 하나만 돌려받는다. 가짜 데이터는 더 없다. 사장님은 이메일과 비밀번호로 로그인해 자기 가게의 날짜별 예약을 보고, 가게 정보(이름, 종류, 소개 글), 미용실의 서비스, 영업시간과 쉬는 요일, 연습실의 출입 비밀번호를 바꾼다. 손님은 예약 화면에 문장을 써서 빈 시간을 찾을 수도 있다(F-15). Claude API는 문장에서 날짜, 시간대, 서비스(연습실은 이용 시간)만 찾고, 빈 시간은 앱이 계산한다. 자동 테스트는 빈 시간 계산, 저장된 예약 읽기, 말로 찾기에서 Claude의 잘못된 답 처리(`npm test`), 내 예약 화면과 예약 완료 화면(`npm run test:e2e`)만 확인한다. 다른 화면의 자동 테스트와 다른 앱이 불러 쓸 API는 아직 없다.

## 명령어

- `npm run dev`: 개발 서버(http://localhost:3000)를 켠다.
- `npm run build`: 배포할 모양으로 빌드한다. 타입 검사도 함께 한다.
- `npm run lint`: ESLint로 코드를 검사한다.
- `npm test`: 자동 테스트(`tests/`). Node.js 24.12.0 이상이 필요하다.
- `npm run test:e2e`: 화면 테스트(`e2e/`). 실제 Supabase 대신 가짜 서버(`e2e/fake-supabase.mjs`)에 연결한다.
- `node --env-file=.env.local scripts/set-owner-password.mjs`: 사장님 비밀번호를 새로 정한다. 비밀 키를 쓰므로 사람이 터미널에서 직접 실행한다.
- 표를 만드는 SQL은 `supabase/migrations/`에 있고, 파일 이름의 날짜 순서로 실행한다. 시범 가게 데이터는 `supabase/seed.sql`이다.

## 구조와 주의점

- **Next.js 16.4 / React 19.3 App Router.** 라우트는 `app/` 아래 폴더로 만든다. `pages/` 디렉터리는 쓰지 않는다. 학습 데이터와 API가 다를 수 있으니, 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 먼저 확인한다(AGENTS.md 참고).
- **Cache Components와 Partial Prefetching이 켜져 있다** (`next.config.ts`의 `cacheComponents: true`, `partialPrefetching: true`). 그래서:
  - 매 요청마다 새로 읽어야 하는 비동기 데이터(DB, API, `cookies()`, `params`, `searchParams` 등)는 `<Suspense>`로 감싸야 한다. 감싸지 않으면 dev 오버레이에 blocking-route 경고가 뜬다.
  - 캐시해도 되는 함수·컴포넌트는 `'use cache'` 지시어를 쓴다.
  - 관련 문서: `node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md`, `.../02-guides/adopting-partial-prefetching.md`.
- **Tailwind CSS v4**를 Turbopack 로더(`@tailwindcss/turbopack`, `next.config.ts`의 `turbopack.rules`)로 처리한다. `tailwind.config.js`는 없고, 테마 값은 `app/globals.css`의 `@theme inline` 블록에서 CSS 변수로 정의한다(`--background`/`--foreground`, 다크 모드는 `prefers-color-scheme`).
- 경로 별칭 `@/*`는 프로젝트 루트(`./*`)를 가리킨다.
- 본문 글꼴은 `next/font/google`의 Noto Sans KR(`--font-noto-sans-kr`)이다. `app/layout.tsx`에서 불러오고 `app/globals.css`의 `--font-sans`와 `body`가 이 변수를 쓴다. 고정폭 글꼴은 Geist Mono(`--font-geist-mono`).
- `lib/mock-data.ts`에는 이제 공용 타입(`Weekday`, `DayHours`, `BookingOption`)과 `formatDuration`만 있다(이름은 예전 그대로). 손님 정보나 출입 비밀번호를 여기나 다른 브라우저용 파일에 두지 않는다. 날짜·빈 30분 칸 계산은 `lib/slots.ts`에 있다. 연습실 이용 시간(1~4시간)은 DB가 아니라 `lib/shops.ts`의 상수다. 손님 화면 주소: `/shops/[shopId]`(가게), `/shops/[shopId]/book`(예약), `/shops/[shopId]/book/done`(예약 완료), `/my-booking`(내 예약). 사장님 화면 주소: `/owner/login`(로그인), `/owner`(사장님 첫 화면), `/owner/settings`(가게 설정). `shopId`는 Supabase 가게 번호(예: `/shops/1`), 서비스 `option`도 서비스 번호다.
- 여러 화면이 같이 쓰는 화면 부품은 `components/`에 둔다(`app/` 안의 폴더는 주소가 되므로 밖에 둔다). 예: `components/time-slot-picker.tsx`(시작 시각 30분 칸 버튼 묶음, 예약 화면과 나중의 예약 바꾸기 화면이 함께 씀), `components/booking-form.tsx`(예약 입력 틀: 이름·휴대폰 번호·개인정보 동의 칸과 입력 검사, 클라이언트 부품, 서버 액션을 받아 `useActionState`로 보냄). 이름·휴대폰 번호 규칙은 `lib/booking-rules.ts`에 두고 브라우저와 서버가 함께 쓴다.
- 루트 레이아웃은 전역 타입 헬퍼 `LayoutProps<"/">`를 쓴다(Next가 `.next/types`에 생성하는 타입).

## 앱의 약속

- 화면에 보이는 문구(버튼, 안내, 오류, 페이지 제목)는 모두 한국어로 쓴다. `<html lang>`도 `ko`로 둔다.
- 날짜와 시각은 한국 시간(Asia/Seoul) 기준이다. 서버는 UTC로 돌 수 있으므로 날짜를 보여 주거나 계산할 때마다 `timeZone: "Asia/Seoul"`을 직접 지정한다.
- 예약은 30분 단위 칸으로 받는다 (예: 10:00, 10:30, 11:00).
- 파일을 바꾸기 전에 바꿀 파일 목록과 이유를 먼저 보여 주고, 사용자가 좋다고 한 뒤에 바꾼다. (`next dev`가 AGENTS.md를 저절로 고치는 것은 예외다.)
- 커밋은 사용자가 "커밋해 줘"라고 할 때만 한다.

## 작업 관례

- 커밋 메시지는 한국어로, 무엇을 바꿨는지 한 줄로 쓴다 (예: "첫 화면을 '단골 예약 준비 중' 문구로 바꾸기").
- `AGENTS.md`의 Next.js 안내 블록은 `next dev`가 자동으로 다시 써 넣으므로 지우지 않는다. 커밋할 때 AGENTS.md 변경도 함께 넣는다.
