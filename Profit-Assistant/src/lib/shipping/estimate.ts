import type { ShippingQuote, ShippingQuoteRequest } from "./types";

/**
 * Giá TẠM TÍNH khi chưa có token GHTK hoặc GHTK lỗi. Đây là số nhóm tự đặt để demo chạy được,
 * CHƯA đối chiếu với bảng giá công khai của hãng vận chuyển: cập nhật trước khi dùng thật.
 */
export const ESTIMATE_RATES = {
  /** Mức cân nặng đã gồm trong giá gốc (gram). */
  baseWeightGrams: 500,
  /** Mỗi nấc cân nặng thêm (gram). */
  stepGrams: 500,
  sameProvince: { base: 22_000, perStep: 2_500 },
  otherProvince: { base: 30_000, perStep: 5_000 },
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
  const extraGrams = Math.max(0, request.weightGrams - ESTIMATE_RATES.baseWeightGrams);
  const fee = rate.base + Math.ceil(extraGrams / ESTIMATE_RATES.stepGrams) * rate.perStep;
  return {
    fee,
    insuranceFee: 0,
    total: fee,
    source: "estimate",
    note: `Giá tạm tính (${sameProvince ? "cùng tỉnh" : "khác tỉnh"}), chưa phải giá của hãng vận chuyển.`,
  };
}
