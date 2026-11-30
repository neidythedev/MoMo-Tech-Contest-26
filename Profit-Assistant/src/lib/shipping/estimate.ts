import type { ShippingQuote, ShippingQuoteRequest } from "./types";

/**
 * Giá TẠM TÍNH khi chưa có token GHTK hoặc GHTK lỗi, chỉnh theo giá API GHTK trả về ngày 30/11/2026
 * cho hàng gửi từ TP.HCM (đường bộ). Khác tỉnh lấy mức cao (Hà Nội, Đà Nẵng: +5.000đ/500g) để không
 * đánh giá lãi cao hơn thực tế; cùng miền thường rẻ hơn (Cần Thơ: +2.500đ/500g).
 */
export const ESTIMATE_RATES = {
  stepGrams: 500,
  sameProvince: { base: 22_000, includedGrams: 3_000, perStep: 2_500 },
  otherProvince: { base: 30_000, includedGrams: 500, perStep: 5_000 },
  /** Phụ phí xăng dầu GHTK cộng vào cước (1.905đ trên 30.000đ). */
  fuelSurchargeRate: 0.0635,
} as const;

/** "Thành phố Hồ Chí Minh", "TP. HCM"... đưa về cùng một dạng để so cùng tỉnh hay không. */
export function normalizeProvince(name: string): string {
  return name
    .normalize("NFC")
    .toLocaleLowerCase("vi")
    .replace(/^(tỉnh|thành phố|tp\.?)\s*/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function estimateShipping(request: ShippingQuoteRequest): ShippingQuote {
  const sameProvince = normalizeProvince(request.pickProvince) === normalizeProvince(request.province);
  const rate = sameProvince ? ESTIMATE_RATES.sameProvince : ESTIMATE_RATES.otherProvince;
  const extraGrams = Math.max(0, request.weightGrams - rate.includedGrams);
  const fee = rate.base + Math.ceil(extraGrams / ESTIMATE_RATES.stepGrams) * rate.perStep;
  const surchargeFee = Math.round(fee * ESTIMATE_RATES.fuelSurchargeRate);
  return {
    fee,
    surchargeFee,
    insuranceFee: 0,
    total: fee + surchargeFee,
    source: "estimate",
    note: `Giá tạm tính (${sameProvince ? "cùng tỉnh" : "khác tỉnh"}) theo mẫu giá GHTK 30/11/2026, chưa gồm phí khai giá.`,
  };
}
