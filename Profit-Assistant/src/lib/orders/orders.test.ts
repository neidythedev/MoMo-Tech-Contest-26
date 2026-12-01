import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { OrderCalculationInput } from "@/lib/calc/order";
import { UnauthorizedError } from "@/lib/errors";
import { analyzeOrders, vnDate } from "./analyze";
import { generateOrderKey, normalizeOrderKey, ORDER_KEY_HEADER, ORDER_KEY_PATTERN } from "./key";
import { sampleOrders } from "./sample";
import { SaveOrdersRequestSchema, type SavedOrder } from "./types";

vi.mock("server-only", () => ({}));
const { requireOwnerHash, summarizeOrder } = await import("./store");

describe("mã ẩn danh", () => {
  it("tạo mã đúng định dạng, mỗi lần một mã khác", () => {
    const keys = new Set(Array.from({ length: 50 }, () => generateOrderKey()));
    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(ORDER_KEY_PATTERN);
  });

  it("nhận lại mã gõ tay: chữ thường, thiếu gạch, O/I/L gõ nhầm", () => {
    const key = "TLT-0123-4567-89AB-CDEF-GH1K";
    expect(normalizeOrderKey("tlt 0123 4567 89ab cdef gh1k")).toBe(key);
    expect(normalizeOrderKey("TLT-O123-4567-89AB-CDEF-GHIK")).toBe(key);
    expect(normalizeOrderKey("TLT-0123-4567-89AB-CDEF")).toBeNull();
    expect(normalizeOrderKey("TLT-0123-4567-89AB-CDEF-GH1U")).toBeNull();
  });

  it("server chỉ dùng SHA-256 của mã; thiếu mã hoặc sai mã thì từ chối", () => {
    const key = generateOrderKey();
    const request = new Request("http://x/api/orders", { headers: { [ORDER_KEY_HEADER]: key.toLowerCase() } });
    expect(requireOwnerHash(request)).toBe(createHash("sha256").update(key).digest("hex"));
    expect(() => requireOwnerHash(new Request("http://x/api/orders"))).toThrow(UnauthorizedError);
    expect(() => requireOwnerHash(new Request("http://x", { headers: { [ORDER_KEY_HEADER]: "abc" } }))).toThrow(UnauthorizedError);
  });
});

describe("chỉ lưu đơn Facebook", () => {
  it("từ chối đơn Shopee/TikTok", () => {
    const facebook = sampleOrders()[0];
    expect(SaveOrdersRequestSchema.safeParse({ orders: [facebook] }).success).toBe(true);
    const shopee = { ...facebook, input: { ...facebook.input, platform: "shopee" as const } };
    expect(SaveOrdersRequestSchema.safeParse({ orders: [shopee] }).success).toBe(false);
  });
});

describe("summarizeOrder", () => {
  it("server tự tính lại tiền từ thông số đơn", () => {
    const input: OrderCalculationInput = {
      platform: "shopee",
      category: "thoi_trang",
      unitPrice: 200_000,
      customerOffer: 0,
      unitCost: 100_000,
      quantity: 2,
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
    // 400.000 − 62.000 phí ngành − 24.000 thanh toán − 3.000 phí đơn − 6.000 thuế − 200.000 vốn.
    expect(summarizeOrder({ input, productName: "Áo" })).toEqual({ revenue: 400_000, cost: 200_000, fees: 95_000, profit: 105_000 });
  });
});

describe("sampleOrders", () => {
  it("mọi đơn mẫu là đơn Facebook hợp lệ, tính được, có cả đơn lỗ để demo", () => {
    const parsed = SaveOrdersRequestSchema.parse({ orders: sampleOrders(Date.parse("2026-11-30T12:00:00+07:00")) });
    const profits = parsed.orders.map((sample) => summarizeOrder(sample).profit);
    expect(profits.some((profit) => profit < 0)).toBe(true);
    expect(new Set(parsed.orders.map((sample) => sample.input.platform))).toEqual(new Set(["facebook"]));
  });
});

const NOW = Date.parse("2026-11-30T12:00:00+07:00");
let nextId = 1;
const order = (daysAgo: number, platform: SavedOrder["platform"], productName: string, revenue: number, profit: number): SavedOrder => ({
  id: nextId++,
  closedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
  platform,
  category: "thoi_trang",
  productName,
  quantity: 1,
  revenue,
  cost: revenue - profit - 10_000,
  fees: 10_000,
  profit,
});

describe("analyzeOrders", () => {
  it("gom theo ngày giờ Việt Nam: 23h30 vẫn là hôm đó", () => {
    expect(vnDate("2026-11-29T16:30:00Z")).toBe("2026-11-29");
    expect(vnDate("2026-11-29T17:30:00Z")).toBe("2026-11-30");
    const history = analyzeOrders([order(0, "shopee", "Áo", 200_000, 50_000)], NOW);
    expect(history.days).toHaveLength(30);
    expect(history.days.at(-1)).toMatchObject({ date: "2026-11-30", orders: 1, profit: 50_000 });
  });

  it("nhận xét xu hướng, đơn lỗ, sàn, phí và món chủ lực từ số liệu", () => {
    const orders = [
      order(1, "tiktok", "Áo khoác", 300_000, 90_000),
      order(2, "tiktok", "Áo khoác", 300_000, 90_000),
      order(3, "shopee", "Son", 200_000, 30_000),
      order(9, "shopee", "Son", 200_000, 30_000),
      order(10, "shopee", "Bút", 10_000, -2_000),
      order(11, "tiktok", "áo khoác ", 300_000, 60_000),
    ];
    const history = analyzeOrders(orders, NOW);
    const byId = Object.fromEntries(history.insights.map((insight) => [insight.id, insight]));
    // 7 ngày qua: 210.000; 7 ngày trước: 88.000.
    expect(byId.trend).toMatchObject({ tone: "good", title: expect.stringContaining("tăng") });
    expect(byId.loss.title).toBe("1/6 đơn bị lỗ, mất 2.000đ");
    expect(byId.platform.title).toContain("TikTok Shop");
    expect(byId.top.title).toContain("Áo khoác");
    // "Áo khoác" và "áo khoác " là cùng một món.
    expect(history.products[0]).toMatchObject({ orders: 3, profit: 240_000 });
    expect(history.totals).toMatchObject({ orders: 6, profit: 298_000, fees: 60_000 });
  });
});
