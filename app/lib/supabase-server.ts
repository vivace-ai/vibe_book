// 서버에서만 쓰는 Supabase 접속.
//
// - 비밀 키(SUPABASE_SECRET_KEY)는 RLS를 건너뛰고 모든 표를 읽고 쓸 수 있다.
//   그래서 이 파일은 서버에서만 불러온다. 아래 "server-only" 때문에
//   브라우저로 가는 부품('use client')이 이 파일을 불러오면 빌드가 멈춘다.
// - 환경 변수 이름에 NEXT_PUBLIC_을 붙이지 않는다. 붙이면 Next가 값을 브라우저 코드에 넣는다.
// - 값은 .env.local에 사용자가 직접 넣는다. 오류 문구와 로그에 키 값을 찍지 않는다.

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error(
      "Supabase 접속 정보가 없어요. .env.local에 SUPABASE_URL과 SUPABASE_SECRET_KEY를 넣은 뒤 개발 서버를 다시 켜 주세요.",
    );
  }

  // 로그인 세션은 쓰지 않는다 (서버가 비밀 키로만 읽는다).
  client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
