/**
 * Đơn mẫu để xem thử trang Đơn đã chốt khi chưa có dữ liệu thật.
 * Cố định (không ngẫu nhiên) để lần demo nào cũng ra cùng số liệu; người bán xoá được từng đơn.
 */
import type { OrderCalculationInput } from "@/lib/calc/order";
import type { OrderToSave } from "./client";

const DAY_MS = 24 * 60 * 60 * 1000;

const BASE: Record<OrderCalculationInput["platform"], Partial<OrderCalculationInput>> = {
  shopee: { transactionRate: 0.06, taxRate: 0.015, orderFee: 3_000, codFee: 0, shopShipping: 0 },
  tiktok: { transactionRate: 0.06, taxRate: 0.015, orderFee: 3_000, codFee: 0, shopShipping: 0 },
  facebook: { transactionRate: 0, taxRate: 0, orderFee: 0, codFee: 5_000, shopShipping: 31_905, platformFeeRate: 0 },
};

/** [ngày trước, sàn, tên món, ngành, giá bán, giá vốn, số lượng, phí ngành, giảm giá shop] */
const ROWS: [number, OrderCalculationInput["platform"], string, OrderCalculationInput["category"], number, number, number, number, number][] = [
  [0, "tiktok", "Áo khoác nữ", "thoi_trang", 299_000, 150_000, 1, 0.14, 0],
  [0, "shopee", "Son môi", "sac_dep", 159_000, 70_000, 2, 0.165, 0],
  [1, "facebook", "Đầm nữ", "thoi_trang", 349_000, 180_000, 1, 0, 0],
  [1, "tiktok", "Áo thun nam", "thoi_trang", 129_000, 60_000, 3, 0.15, 0],
  [2, "shopee", "Kem chống nắng", "sac_dep", 189_000, 120_000, 1, 0.17, 10_000],
  [2, "tiktok", "Áo khoác nữ", "thoi_trang", 299_000, 150_000, 2, 0.14, 0],
  // Đơn 1 cây bút: phí 3.000đ/đơn lớn hơn tiền lãi, nên lỗ.
  [3, "shopee", "Bút bi", "van_phong_pham", 6_000, 2_500, 1, 0.13, 0],
  [3, "facebook", "Son môi", "sac_dep", 159_000, 70_000, 1, 0, 0],
  [4, "tiktok", "Sữa rửa mặt", "sac_dep", 99_000, 55_000, 2, 0.155, 0],
  [5, "shopee", "Áo khoác nữ", "thoi_trang", 299_000, 150_000, 1, 0.155, 20_000],
  [6, "tiktok", "Sổ tay", "van_phong_pham", 45_000, 18_000, 5, 0.12, 0],
  [8, "shopee", "Son môi", "sac_dep", 159_000, 70_000, 1, 0.165, 0],
  [8, "facebook", "Áo khoác nữ", "thoi_trang", 299_000, 150_000, 1, 0, 0],
  [9, "tiktok", "Áo thun nam", "thoi_trang", 129_000, 60_000, 2, 0.15, 0],
  [10, "shopee", "Kem chống nắng", "sac_dep", 189_000, 120_000, 1, 0.17, 0],
  [11, "shopee", "Bút bi", "van_phong_pham", 6_000, 2_500, 20, 0.13, 0],
  [12, "tiktok", "Áo khoác nữ", "thoi_trang", 299_000, 150_000, 1, 0.14, 0],
  [13, "facebook", "Túi tote", "khac", 99_000, 45_000, 1, 0, 0],
  [15, "shopee", "Đầm nữ", "thoi_trang", 349_000, 180_000, 1, 0.165, 0],
  [17, "tiktok", "Son môi", "sac_dep", 159_000, 70_000, 1, 0.155, 0],
  [19, "shopee", "Sữa rửa mặt", "sac_dep", 99_000, 55_000, 1, 0.17, 0],
  [22, "tiktok", "Bình giữ nhiệt", "khac", 169_000, 95_000, 1, 0.14, 0],
];

export function sampleOrders(now = Date.now()): OrderToSave[] {
  return ROWS.map(([daysAgo, platform, productName, category, unitPrice, unitCost, quantity, platformFeeRate, shopDiscount], index) => ({
    productName,
    // Lệch vài giờ mỗi đơn để không trùng giờ chốt.
    closedAt: new Date(now - daysAgo * DAY_MS - (index % 5) * 3_600_000).toISOString(),
    input: {
      platform,
      category,
      unitPrice,
      customerOffer: 0,
      unitCost,
      quantity,
      shopDiscount,
      platformFeeRate,
      transactionRate: 0,
      taxRate: 0,
      orderFee: 0,
      customerShipping: 0,
      shopShipping: 0,
      codFee: 0,
      adRate: 0,
      adPerOrder: 0,
      voucherXtra: false,
      piShip: false,
      targetMargin: 0.2,
      ...BASE[platform],
    },
  }));
}
