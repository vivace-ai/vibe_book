// 사장님 화면(/owner)으로 오는 요청에서 로그인 정보를 새로 고친다 (F-13).
// 화면을 그리는 중에는 쿠키를 저장할 수 없어서, 그보다 먼저 실행되는 여기서 한다.
// 여기서는 접근을 막지 않는다. 사장님 화면과 서버 액션마다 lib/owner.ts로 로그인을 확인한다.

import type { NextRequest } from "next/server";
import { refreshLogin } from "@/lib/supabase-auth";

export function proxy(request: NextRequest) {
  return refreshLogin(request);
}

export const config = {
  // 손님 화면에서는 실행하지 않는다.
  matcher: "/owner/:path*",
};
