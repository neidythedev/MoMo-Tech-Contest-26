/**
 * Đơn Facebook mẫu để xem thử trang Đơn đã chốt khi chưa có dữ liệu thật.
 * Cố định (không ngẫu nhiên) để lần demo nào cũng ra cùng số liệu; người bán xoá được từng đơn.
 */
import type { OrderCalculationInput } from "@/lib/calc/order";
import type { OrderToSave } from "./client";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Ship TP.HCM → Hà Nội 500g theo giá GHTK lấy mẫu 30/11/2026. */
const SHIP = 31_905;

/** [ngày trước, tên món, ngành, giá chào, giá khách trả (0 = theo giá chào), giá vốn, số lượng, ai trả ship, COD] */
const ROWS: [number, string, OrderCalculationInput["category"], number, number, number, number, "shop" | "khach", number][] = [
  [0, "Áo khoác nữ", "thoi_trang", 320_000, 300_000, 150_000, 2, "shop", 0],
  [0, "Son môi", "sac_dep", 159_000, 0, 70_000, 1, "khach", 5_000],
  [1, "Đầm nữ", "thoi_trang", 349_000, 0, 180_000, 1, "shop", 5_000],
  [1, "Áo thun nam", "thoi_trang", 129_000, 0, 60_000, 3, "khach", 0],
  [2, "Kem chống nắng", "sac_dep", 189_000, 175_000, 120_000, 1, "shop", 5_000],
  [2, "Áo khoác nữ", "thoi_trang", 320_000, 0, 150_000, 1, "khach", 0],
  // Món rẻ mà shop bù ship: lỗ.
  [3, "Bút bi", "van_phong_pham", 30_000, 0, 12_500, 1, "shop", 5_000],
  [3, "Son môi", "sac_dep", 159_000, 150_000, 70_000, 2, "khach", 0],
  [4, "Sữa rửa mặt", "sac_dep", 99_000, 0, 55_000, 2, "khach", 5_000],
  [5, "Áo khoác nữ", "thoi_trang", 320_000, 280_000, 150_000, 1, "shop", 0],
  [6, "Sổ tay", "van_phong_pham", 45_000, 0, 18_000, 5, "khach", 0],
  [8, "Son môi", "sac_dep", 159_000, 0, 70_000, 1, "shop", 5_000],
  [8, "Đầm nữ", "thoi_trang", 349_000, 320_000, 180_000, 1, "khach", 0],
  [9, "Áo thun nam", "thoi_trang", 129_000, 0, 60_000, 2, "khach", 5_000],
  [10, "Kem chống nắng", "sac_dep", 189_000, 0, 120_000, 1, "khach", 0],
  [11, "Túi tote", "khac", 99_000, 0, 45_000, 2, "shop", 0],
  [12, "Áo khoác nữ", "thoi_trang", 320_000, 0, 150_000, 1, "khach", 5_000],
  [13, "Bút bi", "van_phong_pham", 30_000, 0, 12_500, 2, "shop", 0],
  [15, "Đầm nữ", "thoi_trang", 349_000, 0, 180_000, 1, "khach", 0],
  [17, "Son môi", "sac_dep", 159_000, 0, 70_000, 1, "khach", 0],
  [19, "Sữa rửa mặt", "sac_dep", 99_000, 0, 55_000, 1, "shop", 5_000],
  [22, "Bình giữ nhiệt", "khac", 179_000, 160_000, 95_000, 1, "khach", 0],
];

export function sampleOrders(now = Date.now()): OrderToSave[] {
  return ROWS.map(([daysAgo, productName, category, unitPrice, customerOffer, unitCost, quantity, shipPaidBy, codFee], index) => ({
    productName,
    // Lệch vài giờ mỗi đơn để không trùng giờ chốt.
    closedAt: new Date(now - daysAgo * DAY_MS - (index % 5) * 3_600_000).toISOString(),
    input: {
      platform: "facebook",
      category,
      unitPrice,
      customerOffer,
      unitCost,
      quantity,
      shopDiscount: 0,
      platformFeeRate: 0,
      transactionRate: 0,
      taxRate: 0,
      orderFee: 0,
      customerShipping: shipPaidBy === "khach" ? SHIP : 0,
      shopShipping: shipPaidBy === "shop" ? SHIP : 0,
      codFee,
      adRate: 0,
      adPerOrder: 0,
      voucherXtra: false,
      piShip: false,
      targetMargin: 0.2,
    },
  }));
}
