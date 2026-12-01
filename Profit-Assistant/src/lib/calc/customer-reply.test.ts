import { describe, expect, it } from "vitest";
import { buildCustomerReply } from "./customer-reply";
import { calculateOrder, type OrderCalculationInput } from "./order";

const base: OrderCalculationInput = {
  platform: "shopee",
  category: "thoi_trang",
  unitPrice: 300_000,
  customerOffer: 0,
  unitCost: 150_000,
  quantity: 1,
  shopDiscount: 0,
  platformFeeRate: 0.155,
  transactionRate: 0.06,
  taxRate: 0.015,
  orderFee: 3_000,
  customerShipping: 0,
  shopShipping: 0,
  codFee: 0,
  adRate: 0,
  adPerOrder: 0,
  voucherXtra: false,
  piShip: false,
  targetMargin: 0.2,
};
const reply = (input: OrderCalculationInput, name = "Áo khoác nữ") => buildCustomerReply(input, calculateOrder(input), name);
/** Những chữ không được có trong tin gửi khách. */
const INTERNAL = /lãi|vốn|hoà vốn|hòa vốn|biên|phí sàn|%/i;

describe("buildCustomerReply", () => {
  it("không lộ lãi, giá vốn, phí sàn ngay cả khi shop đang lỗ", () => {
    const losing = reply({ ...base, unitCost: 280_000 });
    expect(losing.text).not.toMatch(INTERNAL);
    expect(losing.text).not.toContain("-");
    const facebook = reply({ ...base, platform: "facebook", platformFeeRate: 0, transactionRate: 0, taxRate: 0, orderFee: 0, customerOffer: 200_000, quantity: 2 });
    expect(facebook.text).not.toMatch(INTERNAL);
  });

  it("Shopee/TikTok: báo giá bán và mời đặt trên sàn", () => {
    const shopee = reply(base);
    expect(shopee.text).toContain("300.000đ/sản phẩm trên Shopee");
    expect(reply({ ...base, platform: "tiktok" }).text).toContain("TikTok Shop");
  });

  it("Facebook: khách trả đủ mức shop cần thì chốt, có tổng tiền và ship", () => {
    const fb = { ...base, platform: "facebook" as const, platformFeeRate: 0, transactionRate: 0, taxRate: 0, orderFee: 0, quantity: 2, customerShipping: 30_000 };
    const accepted = reply({ ...fb, customerOffer: 280_000 });
    expect(accepted.text).toContain("giá 280.000đ/sản phẩm, 2 sản phẩm tổng 590.000đ, phí ship 30.000đ");
  });

  it("Facebook: khách trả quá thấp thì trả lại mức giá shop bán được, không quá giá chào", () => {
    const fb = { ...base, platform: "facebook" as const, platformFeeRate: 0, transactionRate: 0, taxRate: 0, orderFee: 0 };
    const low = reply({ ...fb, customerOffer: 150_000 });
    expect(low.text).toMatch(/^Dạ giá 150.000đ shop chưa bán được/);
    const counter = low.amounts[1];
    expect(counter).toBeGreaterThan(150_000);
    expect(counter).toBeLessThanOrEqual(300_000);
    expect(counter % 1_000).toBe(0);
  });
});
