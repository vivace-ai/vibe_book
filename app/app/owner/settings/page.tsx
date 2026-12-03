// 가게 설정 화면: 가게 정보(F-01), 미용실의 서비스(F-02), 영업시간과 쉬는 요일(F-03, F-04), 연습실의 출입 비밀번호(F-14)를 바꾼다.
// 로그인 확인은 쿠키를 읽으므로 <Suspense> 안에서 한다 (Cache Components 규칙).
// 지금 쓰는 출입 비밀번호는 읽지도 보여 주지도 않는다. 정해져 있는지(hasDoorCode)만 쓴다.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BusinessHoursForm } from "@/components/business-hours-form";
import { DoorCodeForm } from "@/components/door-code-form";
import { ServiceSettings } from "@/components/service-forms";
import { ShopInfoForm } from "@/components/shop-info-form";
import { getOwnerState } from "@/lib/owner";
import {
  saveBusinessHours,
  saveDoorCode,
  saveNewService,
  saveService,
  saveServiceActive,
  saveShopInfo,
} from "./actions";

export const metadata: Metadata = { title: "가게 설정 - 단골" };

export default function OwnerSettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10">
      {/* 예약 목록에는 손님 정보가 있으므로 미리 불러오지 않는다. */}
      <Link
        href="/owner"
        prefetch={false}
        className="-my-3 inline-flex min-h-11 items-center self-start text-sm text-muted"
      >
        ← 예약 목록
      </Link>
      <Suspense fallback={<p className="text-muted">로그인을 확인하는 중이에요…</p>}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const state = await getOwnerState();

  if (state.kind === "signedOut") redirect("/owner/login");
  // 연결된 가게가 없으면 안내와 로그아웃 버튼이 있는 사장님 첫 화면으로 보낸다.
  if (state.kind === "unlinked") redirect("/owner");

  if (state.kind === "error") {
    return (
      <>
        <h1 className="text-2xl font-bold">로그인을 확인하지 못했어요</h1>
        <p className="text-foreground/70">잠시 뒤 이 화면을 다시 열어 주세요.</p>
      </>
    );
  }

  const { shop } = state;
  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted">{shop.name}</p>
        <h1 className="text-3xl font-bold">가게 설정</h1>
      </header>

      {/*
        Next.js는 다른 화면으로 옮겨도 입력하던 내용을 남겨 둔다.
        key에 가게 번호를 넣어, 다른 사장님으로 로그인하면 앞 가게에서 입력하던 내용이 남지 않게 한다.
      */}
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">가게 정보</h2>
        <ShopInfoForm
          key={shop.id}
          action={saveShopInfo}
          info={{ name: shop.name, kind: shop.kind, intro: shop.intro }}
        />
        <div className="rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground/70">
          <p>
            예약 길이: {shop.lengthMode === "service" ? "서비스마다 정해져 있어요" : "손님이 이용 시간을 골라요"}
          </p>
          <p>이미 받은 예약과 맞지 않을 수 있어 여기에서는 바꿀 수 없어요.</p>
        </div>
      </section>

      {shop.lengthMode === "service" && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">서비스</h2>
          <ServiceSettings
            key={shop.id}
            services={shop.services}
            addAction={saveNewService}
            editAction={saveService}
            activeAction={saveServiceActive}
          />
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">영업시간</h2>
        <BusinessHoursForm key={shop.id} action={saveBusinessHours} hours={shop.hours} />
      </section>

      {shop.lengthMode === "customer" && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">출입 비밀번호</h2>
          <DoorCodeForm key={shop.id} action={saveDoorCode} hasDoorCode={shop.hasDoorCode} />
        </section>
      )}
    </>
  );
}
