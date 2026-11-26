import { describe, expect, it } from "vitest";
import { breakEvenPrice, priceForMargin, profitBreakdown, type CostInputs } from "./profit";

// Ví dụ minh họa trong proposal (mục 6): mức phí là số giả định, không phải phí thật.
const shirt: CostInputs = {
  unitCost: 140_000,
  fixedCostPerUnit: 3_000,
  feeRate: 0.15,
  returnReserveRate: 0.02,
  taxRate: 0.015,
};

describe("profitBreakdown", () => {
  it("khớp ví dụ trong proposal: bán 185.000đ lãi 7.775đ (4,2%)", () => {
    const result = profitBreakdown({ ...shirt, unitPrice: 185_000 }, 30);
    expect(result.platformFee).toBeCloseTo(27_750, 6);
    expect(result.returnReserve).toBeCloseTo(3_700, 6);
    expect(result.tax).toBeCloseTo(2_775, 6);
    expect(result.unitProfit).toBeCloseTo(7_775, 6);
    expect(result.margin).toBeCloseTo(0.042, 3);
    expect(result.totalProfit).toBeCloseTo(233_250, 6);
  });

  it("khớp phương án báo lại 195.000đ: lãi 15.925đ (8,2%)", () => {
    const result = profitBreakdown({ ...shirt, unitPrice: 195_000 });
    expect(result.unitProfit).toBeCloseTo(15_925, 6);
    expect(result.margin).toBeCloseTo(0.082, 3);
  });

  it("trả lãi âm khi bán dưới giá hòa vốn", () => {
    expect(profitBreakdown({ ...shirt, unitPrice: 150_000 }).unitProfit).toBeLessThan(0);
  });

  it("biên lãi bằng 0 khi giá bán bằng 0", () => {
    expect(profitBreakdown({ ...shirt, unitPrice: 0 }).margin).toBe(0);
  });

  it.each([0, -1, 1.5])("từ chối số lượng không hợp lệ: %s", (quantity) => {
    expect(() => profitBreakdown({ ...shirt, unitPrice: 185_000 }, quantity)).toThrow(RangeError);
  });

  it("từ chối giá âm và tỉ lệ ngoài [0, 1)", () => {
    expect(() => profitBreakdown({ ...shirt, unitPrice: -1 })).toThrow(RangeError);
    expect(() => profitBreakdown({ ...shirt, feeRate: 1, unitPrice: 1 })).toThrow(RangeError);
    expect(() => profitBreakdown({ ...shirt, taxRate: Number.NaN, unitPrice: 1 })).toThrow(
      RangeError,
    );
  });
});

describe("breakEvenPrice", () => {
  it("khớp ví dụ trong proposal: khoảng 175.500đ", () => {
    expect(breakEvenPrice(shirt)).toBeCloseTo(143_000 / 0.815, 6);
    expect(Math.round(breakEvenPrice(shirt) / 100) * 100).toBe(175_500);
  });

  it("tại giá hòa vốn thì lãi ròng bằng 0", () => {
    const price = breakEvenPrice(shirt);
    expect(profitBreakdown({ ...shirt, unitPrice: price }).unitProfit).toBeCloseTo(0, 6);
  });
});

describe("priceForMargin", () => {
  it("khớp ví dụ trong proposal: lãi 10% cần giá 200.000đ", () => {
    expect(priceForMargin(shirt, 0.1)).toBeCloseTo(200_000, 6);
  });

  it("báo lỗi khi tổng tỉ lệ từ 100% trở lên", () => {
    expect(() => priceForMargin(shirt, 0.9)).toThrow(RangeError);
  });

  it("từ chối biên lãi âm", () => {
    expect(() => priceForMargin(shirt, -0.1)).toThrow(RangeError);
  });
});
