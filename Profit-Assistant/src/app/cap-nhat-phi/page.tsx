import type { Metadata } from "next";
import ReviewView from "./review-view";

export const metadata: Metadata = {
  title: "Cập nhật bảng phí — OPUS-Profit Assistant",
  description: "Agent kiểm tra biểu phí mới của sàn, người duyệt xác nhận trước khi áp dụng.",
};

export default function FeeUpdatePage() {
  return <ReviewView />;
}
