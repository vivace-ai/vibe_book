// 로그인한 사장님과 맡은 가게를 확인한다 (F-13). 서버에서만 쓴다.
//
// 사장님 화면과 사장님용 서버 액션은 저마다 이 함수로 먼저 확인한다 (proxy.ts나 레이아웃의 확인만 믿지 않는다).
// 가게 번호는 주소나 입력값에서 받지 않고, 여기서 확인한 사장님의 가게만 쓴다.

import "server-only";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
import { getShop, type Shop } from "./shops";
import { getAuthSupabase } from "./supabase-auth";

export type OwnerState =
  /** 로그인하지 않았거나 로그인이 끝났다 */
  | { kind: "signedOut" }
  /** 로그인했지만 연결된 사장님 줄이나 가게가 없다 */
  | { kind: "unlinked" }
  /** 연결 문제 등으로 확인하지 못했다. 로그인한 것으로 보지 않는다 */
  | { kind: "error" }
  | { kind: "owner"; name: string; shop: Shop };

/** 한 화면을 그리는 동안 여러 번 불러도 한 번만 확인한다. 요청끼리는 결과를 나눠 쓰지 않는다. */
export const getOwnerState = cache(async (): Promise<OwnerState> => {
  // Supabase가 로그인이 끝날 시각을 지금 시각(Date.now())과 비교하므로, 화면을 미리 준비할 때가 아니라
  // 실제 요청이 왔을 때만 확인한다. 쿠키를 읽는 것만으로는 부족하다 (Cache Components 규칙).
  await connection();
  const supabase = await getAuthSupabase();

  // getUser는 쿠키 내용만 믿지 않고 Supabase에 계정을 확인한다. getSession은 확인하지 않으므로 쓰지 않는다.
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (!auth.user) {
    const temporary =
      isAuthRetryableFetchError(authError) || authError?.status === 429 || (authError?.status ?? 0) >= 500;
    if (!temporary) return { kind: "signedOut" };
    console.error("사장님 로그인을 확인하지 못했어요:", authError?.status, authError?.code);
    return { kind: "error" };
  }

  // 정책(owners_select_own) 때문에 자기 줄만 보인다. 코드에서도 자기 줄만 찾는다.
  const { data: owner, error: ownerError } = await supabase
    .from("owners")
    .select("name, shop_id")
    .eq("user_id", auth.user.id)
    .maybeSingle<{ name: string; shop_id: number | null }>();
  if (ownerError) {
    console.error("사장님 정보를 읽지 못했어요:", ownerError.code);
    return { kind: "error" };
  }
  if (!owner || owner.shop_id === null) return { kind: "unlinked" };

  const shop = await getShop(String(owner.shop_id));
  return shop ? { kind: "owner", name: owner.name, shop } : { kind: "unlinked" };
});
