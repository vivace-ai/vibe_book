"use server";

// 사장님 로그인과 로그아웃 서버 액션 (F-13).
// 이메일과 비밀번호는 요청 본문(POST)으로만 오고, 주소에 싣거나 로그에 찍거나 화면으로 돌려보내지 않는다.

import { redirect } from "next/navigation";
import { getAuthSupabase } from "@/lib/supabase-auth";

export type LoginState = { error?: string };

/** 이메일이나 비밀번호 때문에 로그인하지 못한 오류. 모두 같은 안내를 보여 줘 가입된 이메일인지 알 수 없게 한다. */
const WRONG_LOGIN_CODES = new Set([
  "invalid_credentials",
  "email_not_confirmed",
  "user_banned",
  "validation_failed",
  "email_address_invalid",
]);

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = text(formData, "email").trim();
  const password = text(formData, "password");
  if (!email || !password) return { error: "이메일과 비밀번호를 모두 넣어 주세요." };

  const supabase = await getAuthSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code && WRONG_LOGIN_CODES.has(error.code)) {
      return { error: "이메일 또는 비밀번호가 맞지 않아요." };
    }
    // 잘못된 키, 연결 문제, 너무 많은 시도 등. 비밀번호가 틀렸다고 잘못 안내하지 않는다.
    console.error("사장님 로그인 오류:", error.status, error.code);
    return { error: "지금은 로그인할 수 없어요. 잠시 뒤 다시 해 주세요." };
  }

  redirect("/owner");
}

/**
 * 지금 쓰는 기기에서만 로그아웃한다 (Supabase 기본값은 모든 기기에서 로그아웃).
 * 여기서 redirect하지 않는다. 앞 화면의 손님 정보가 브라우저에 남지 않게,
 * 로그아웃 버튼(components/sign-out-button.tsx)이 페이지 전체를 새로 열어 로그인 화면으로 간다.
 */
export async function signOut(): Promise<void> {
  const supabase = await getAuthSupabase();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("사장님 로그아웃 오류:", error.status, error.code);
}
