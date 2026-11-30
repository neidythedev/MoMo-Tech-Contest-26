import type { Metadata } from "next";
import DashboardView from "./dashboard-view";

export const metadata: Metadata = {
  title: "Phân tích bảng hàng — Tính lãi thật",
  description: "Tải bảng hàng CSV: xem món nào lời, món nào lỗ, nên bán ở Shopee hay TikTok Shop và sàn lấy bao nhiêu tiền.",
};

export default function PortfolioPage() {
  return <DashboardView />;
}
