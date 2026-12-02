import type { Metadata } from "next";
import OrdersView from "./orders-view";

export const metadata: Metadata = {
  title: "Đơn đã chốt — OPUS-Profit Assistant",
  description: "Lịch sử đơn đã chốt và phân tích lãi theo ngày, theo sàn, theo món. Không cần tài khoản.",
};

export default function OrdersPage() {
  return <OrdersView />;
}
