// 사장님 로그인용 Supabase 접속 (F-13). 서버에서만 쓴다.
//
// - 공개 키(SUPABASE_PUBLISHABLE_KEY)와 쿠키의 로그인 정보로 접속한다. 그래서 RLS 정책이 적용된다.
//   비밀 키는 RLS를 건너뛰므로 여기서 쓰지 않는다 (비밀 키 접속은 lib/supabase-server.ts).
// - 로그인 정보는 httpOnly 쿠키에 둔다. 브라우저 코드는 이 쿠키를 읽을 수 없고, Supabase에 직접 접속하지도 않는다.
// - 접속은 요청마다 새로 만든다. 함께 쓰면 다른 사람의 로그인 정보가 섞일 수 있다.
// - 키, 쿠키 값, 이메일, 비밀번호를 로그에 찍지 않는다.

import "server-only";
import { createServerClient, type CookieOptionsWithName } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

/** 로그인 쿠키 이름. 값이 길면 뒤에 .0, .1을 붙여 나눠 저장한다. */
const COOKIE_NAME = "dangol-owner-login";

const COOKIE_OPTIONS: CookieOptionsWithName = {
  name: COOKIE_NAME,
  httpOnly: true,
  sameSite: "lax",
  // 인터넷에 올린 앱에서는 https로만 쿠키를 보낸다 (개발 서버는 http라서 끈다).
  secure: process.env.NODE_ENV === "production",
};

function getConfig(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "로그인 접속 정보가 없어요. .env.local에 SUPABASE_URL과 SUPABASE_PUBLISHABLE_KEY를 넣은 뒤 개발 서버를 다시 켜 주세요.",
    );
  }
  return { url, key };
}

/** 서버 부품과 서버 액션에서 쓰는 접속. 지금 요청의 쿠키로 로그인한 사람을 알아본다. */
export async function getAuthSupabase() {
  const cookieStore = await cookies();
  const { url, key } = getConfig();
  return createServerClient(url, key, {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) cookieStore.set(name, value, options);
        } catch {
          // 화면을 그리는 중(서버 부품)에는 쿠키를 쓸 수 없다. 새 로그인 정보는 proxy.ts가 저장한다.
        }
      },
    },
  });
}

/**
 * proxy.ts에서 쓴다. 로그인 정보가 곧 끝나면 새로 받아, 이번 요청(서버 부품용)과 응답(브라우저용)에 모두 넣는다.
 * 로그인했는지 확인해 막는 일은 하지 않는다. 그 일은 화면과 서버 액션이 lib/owner.ts로 한다.
 */
export async function refreshLogin(request: NextRequest): Promise<NextResponse> {
  const hasLoginCookie = request.cookies
    .getAll()
    .some(({ name }) => name === COOKIE_NAME || name.startsWith(`${COOKIE_NAME}.`));
  if (!hasLoginCookie) return NextResponse.next({ request });

  // setAll이 여러 번 불려도 앞의 쿠키와 헤더를 잃지 않게 모아 두었다가, 응답을 마지막에 한 번만 만든다.
  const written = new Map<string, Parameters<NextResponse["cookies"]["set"]>>();
  const cacheHeaders: Record<string, string> = {};

  const { url, key } = getConfig();
  const supabase = createServerClient(url, key, {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items, headers) {
        for (const { name, value, options } of items) {
          if (value) request.cookies.set(name, value);
          else request.cookies.delete(name);
          written.set(name, [name, value, options]);
        }
        // 로그인 쿠키가 든 응답을 중간 서버가 저장해 다른 사람에게 주지 않게 하는 헤더
        Object.assign(cacheHeaders, headers);
      },
    },
  });
  await supabase.auth.getClaims();

  const response = NextResponse.next({ request });
  for (const args of written.values()) response.cookies.set(...args);
  for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value);
  return response;
}
