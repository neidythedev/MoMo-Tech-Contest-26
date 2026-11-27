import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tính lãi thật — Profit Assistant",
  description: "Tính lãi ròng, giá hòa vốn và chuẩn bị câu trả lời khách trước khi chốt đơn.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
