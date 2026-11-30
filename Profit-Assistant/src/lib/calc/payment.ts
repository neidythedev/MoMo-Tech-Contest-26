/**
 * Đơn Facebook: trả tiền khi nhận hàng (COD) so với khách trả trước qua MoMo.
 *
 * Cước ship luôn phải trả cho hãng vận chuyển, dù khách trả bằng cách nào. Khác nhau ở chỗ:
 * - COD: khách có thể "bom" (không nhận). Shop mất cước chiều đi + phí hoàn, không bán được.
 * - Trả trước: khách đã trả tiền nên gần như không bom; không có phí thu hộ.
 * Lãi COD vì vậy là lãi kỳ vọng: (1 − tỉ lệ bom) × lãi khi giao thành công − tỉ lệ bom × tiền mất khi bị bom.
 *
 * Nguồn mặc định (kiểm tra 30/11/2026):
 * - GHTK miễn phí thu hộ COD; phí hoàn: nội tỉnh 5.000đ, liên tỉnh 50% cước chiều đi
 *   (ghtk.vn/blog/gia-ship-cod, ghtk.vn/dich-vu-giao-hang/bang-gia-dich-vu-ghtk).
 * - Tỉ lệ bom hàng COD 8–12% (Goship trích VECOM); đơn Facebook có thể cao hơn. Mặc định 10%, người bán sửa được.
 * - Nhận tiền vào ví MoMo cá nhân miễn phí; QR Đa Năng miễn phí đến 30 triệu/tháng, vượt mức 0,5% (momo.vn).
 */

export const DEFAULT_BOM_RATE = 0.1;
export const INTRA_PROVINCE_RETURN_FEE = 5_000;
export const INTER_PROVINCE_RETURN_SHARE = 0.5;

export interface PaymentComparisonInput {
  /** Lãi ròng cả đơn khi giao thành công theo kiểu COD (đã trừ phí COD nếu có). */
  codProfit: number;
  /** Phí thu hộ COD đã trừ trong codProfit (đồng); trả trước thì không mất khoản này. */
  codFee: number;
  /** Doanh thu cả đơn, để tính phí nhận tiền MoMo nếu vượt hạn mức miễn phí. */
  revenue: number;
  /** Cước chiều đi shop trả hãng vận chuyển (đồng). */
  shippingCost: number;
  /** Phí hoàn hàng khi khách bom (đồng). */
  returnFee: number;
  /** Tỉ lệ đơn COD bị bom (0–1). */
  bomRate: number;
  /** Phí nhận tiền qua MoMo (0 khi trong hạn mức miễn phí). */
  momoFeeRate: number;
}

export interface PaymentComparison {
  /** Lãi kỳ vọng mỗi đơn COD, đã tính rủi ro bom hàng. */
  codExpectedProfit: number;
  /** Tiền mất mỗi lần bị bom: cước đi + phí hoàn. */
  lossPerBom: number;
  /** Lãi mỗi đơn khi khách trả trước qua MoMo. */
  prepaidProfit: number;
  /** Trả trước lãi hơn COD bao nhiêu mỗi đơn (có thể âm). */
  advantagePerOrder: number;
}

/** Phí hoàn theo GHTK: nội tỉnh 5.000đ, liên tỉnh 50% cước chiều đi. */
export function defaultReturnFee(shippingCost: number, sameProvince: boolean): number {
  return sameProvince ? INTRA_PROVINCE_RETURN_FEE : Math.round(shippingCost * INTER_PROVINCE_RETURN_SHARE);
}

export function comparePayment(input: PaymentComparisonInput): PaymentComparison {
  const bomRate = Math.min(Math.max(input.bomRate, 0), 1);
  const lossPerBom = input.shippingCost + input.returnFee;
  const codExpectedProfit = (1 - bomRate) * input.codProfit - bomRate * lossPerBom;
  const prepaidProfit = input.codProfit + input.codFee - input.revenue * input.momoFeeRate;
  return {
    codExpectedProfit: Math.round(codExpectedProfit),
    lossPerBom: Math.round(lossPerBom),
    prepaidProfit: Math.round(prepaidProfit),
    advantagePerOrder: Math.round(prepaidProfit - codExpectedProfit),
  };
}
