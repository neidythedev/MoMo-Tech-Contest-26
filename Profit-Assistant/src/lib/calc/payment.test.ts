import { describe, expect, it } from "vitest";
import { comparePayment, defaultReturnFee } from "./payment";

describe("comparePayment", () => {
  it("COD: lãi kỳ vọng trừ rủi ro bom hàng mất ship hai chiều", () => {
    // Đơn lãi 200.000đ, ship 31.905đ liên tỉnh (hoàn 15.953đ), bom 10%.
    const result = comparePayment({
      codProfit: 200_000,
      codFee: 0,
      revenue: 600_000,
      shippingCost: 31_905,
      returnFee: defaultReturnFee(31_905, false),
      bomRate: 0.1,
      momoFeeRate: 0,
    });
    expect(result.lossPerBom).toBe(47_858);
    // 0,9 × 200.000 − 0,1 × 47.858 = 175.214.
    expect(result.codExpectedProfit).toBe(175_214);
    expect(result.prepaidProfit).toBe(200_000);
    expect(result.advantagePerOrder).toBe(24_786);
  });

  it("trả trước không mất phí COD nhưng có thể mất phí nhận tiền MoMo vượt hạn mức", () => {
    const result = comparePayment({ codProfit: 100_000, codFee: 5_000, revenue: 400_000, shippingCost: 30_000, returnFee: 5_000, bomRate: 0, momoFeeRate: 0.005 });
    expect(result.prepaidProfit).toBe(103_000);
    expect(result.advantagePerOrder).toBe(3_000);
  });

  it("phí hoàn theo GHTK: nội tỉnh 5.000đ, liên tỉnh 50% cước đi", () => {
    expect(defaultReturnFee(22_000, true)).toBe(5_000);
    expect(defaultReturnFee(30_000, false)).toBe(15_000);
  });
});
