import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  logging: {
    // 개발 서버는 기본으로 서버 액션이 받은 값을 기록한다. 손님의 이름, 휴대폰 번호, 예약 번호,
    // 출입 비밀번호가 남을 수 있으므로 켜지 않는다.
    serverFunctions: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
