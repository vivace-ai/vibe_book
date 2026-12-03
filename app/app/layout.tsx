import type { Metadata } from "next";
import { Geist_Mono, Noto_Sans_KR } from "next/font/google";
import "./globals.css";

// Noto Sans KR: 한글이 들어 있는 글꼴. subsets는 미리 불러올 글자 묶음일 뿐이고,
// 한글 글자 파일도 함께 내려받아 두었다가 화면에 한글이 나올 때 불러온다.
const notoSansKr = Noto_Sans_KR({
  variable: "--font-noto-sans-kr",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "단골 - 동네 가게 예약",
  description: "동네 가게의 빈 시간을 골라 바로 예약하는 앱",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${notoSansKr.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
