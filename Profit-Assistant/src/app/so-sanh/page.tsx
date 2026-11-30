import type { Metadata } from "next";
import { bundledCatalog, summarizeCategories } from "@/lib/fees/catalog";
import CompareView from "./compare-view";

export const metadata: Metadata = {
  title: "Trước và sau: tra phí sàn theo sản phẩm — Tính lãi thật",
  description: "So sánh phí sàn tính theo mức chung của ngành với phí khớp đúng sản phẩm.",
};

/** Hiện ngay bằng bảng phí đóng gói sẵn; trang tự đổi sang bảng đã duyệt sau khi tải xong. */
export default function ComparePage() {
  return <CompareView initialRates={summarizeCategories(bundledCatalog)} />;
}
