import { describe, expect, it } from "vitest";
import { bundledCatalog, summarizeRates, findCatalogRows } from "@/lib/fees/catalog";
import { analyzePortfolio, DEFAULT_ASSUMPTIONS, resultCsvRows } from "./analyze";
import { parseProductCsv, parseVietnameseNumber, ProductCsvError, toCsv } from "./csv";
import { lookupPlatformFees, lookupProductFee, type PlatformFees } from "./fee-lookup";

const fee = (shopee: number, tiktok: number): PlatformFees => ({
  shopee: { rate: shopee, label: "chinh_thuc", matchedLabel: "A" },
  tiktok: { rate: tiktok, label: "chinh_thuc", matchedLabel: "B" },
});

describe("parseProductCsv", () => {
  it("đọc tiêu đề tiếng Việt có đơn vị, dấu chấm phẩy và số kiểu 150k", () => {
    const csv = "﻿Tên món hàng;Giá nhập (đ);Giá bán (đ);Số lượng;% lãi mong muốn\nÁo thun;85k;179.000;12;20%\nTúi tote;45000;;20;30";
    expect(parseProductCsv(csv)).toEqual([
      { name: "Áo thun", cost: 85_000, price: 179_000, quantity: 12, targetMargin: 0.2 },
      { name: "Túi tote", cost: 45_000, price: null, quantity: 20, targetMargin: 0.3 },
    ]);
  });

  it("báo lỗi rõ dòng nào sai", () => {
    expect(() => parseProductCsv("Tên,Giá bán\nA,100")).toThrow("giá nhập");
    expect(() => parseProductCsv("Tên,Giá nhập,Giá bán,Số lượng\nA,100,abc,1\nB,1,2,1.5")).toThrow(ProductCsvError);
    expect(() => parseProductCsv("Tên,Giá nhập,Giá bán,Số lượng\nA,100,200,1.5")).toThrow("Dòng 2");
  });

  it("đọc số tiền kiểu Việt Nam", () => {
    expect(parseVietnameseNumber("1,5 triệu")).toBe(1_500_000);
    expect(parseVietnameseNumber("1.250.000đ")).toBe(1_250_000);
    expect(parseVietnameseNumber("")).toBeNull();
    expect(parseVietnameseNumber("abc")).toBeNull();
  });

  it("ghi CSV có BOM, tên có dấu phẩy không lệch cột", () => {
    expect(toCsv([["Áo, quần", 1]])).toBe('﻿"Áo, quần","1"');
  });
});

describe("lookupProductFee", () => {
  it("khớp đúng một ngành thì dùng phí chính thức", () => {
    expect(lookupProductFee("áo khoác nữ", "shopee", bundledCatalog)).toMatchObject({ rate: 0.155, label: "chinh_thuc" });
  });

  it("không khớp bừa chỉ vì trùng một từ phụ", () => {
    for (const name of ["Sổ tay", "Bình giữ nhiệt", "Túi tote"]) {
      expect(lookupProductFee(name, "shopee", bundledCatalog).label, name).toBe("mac_dinh");
    }
    expect(lookupProductFee("Áo thun nam", "shopee", bundledCatalog)).toMatchObject({ label: "uoc_tinh" });
  });

  it("không khớp: TikTok dùng 14% theo tài liệu, Shopee dùng mức phổ biến và ghi là mặc định", () => {
    const fees = lookupPlatformFees("Máy khoan pin", bundledCatalog);
    expect(fees.tiktok).toEqual({ rate: 0.14, label: "mac_dinh", matchedLabel: null });
    const shopeeRepresentative = summarizeRates(findCatalogRows(bundledCatalog, { platform: "shopee" }))!.representative;
    expect(fees.shopee).toEqual({ rate: shopeeRepresentative, label: "mac_dinh", matchedLabel: null });
  });
});

describe("analyzePortfolio", () => {
  it("tính mỗi món là một đơn riêng: phí cố định trừ cho từng món", () => {
    const analysis = analyzePortfolio(
      [{ name: "Áo", cost: 100_000, price: 200_000, quantity: 10, targetMargin: null }],
      [fee(0.155, 0.1)],
    );
    const shopee = analysis.products[0].results.shopee!;
    // 200.000 − 31.000 phí ngành − 12.000 thanh toán − 3.000 phí đơn − 3.000 thuế − 100.000 vốn.
    expect(shopee.unitProfit).toBe(51_000);
    expect(shopee.totalProfit).toBe(510_000);
    expect(shopee.unit).toEqual({ cost: 100_000, platformFee: 31_000, paymentFee: 12_000, fixedFee: 3_000, voucherXtra: 0, piShip: 0, tax: 3_000, advertising: 0, shippingAndCod: 0, profit: 51_000 });
    expect(analysis.products[0].best).toBe("tiktok");
    expect(analysis.products[0].bestAdvantage).toBe(110_000);
    expect(analysis.capital).toBe(1_000_000);
  });

  it("không có giá bán: tính giá để đạt lãi mong muốn, sàn tốt hơn là sàn bán được rẻ hơn", () => {
    const analysis = analyzePortfolio(
      [{ name: "Túi", cost: 45_000, price: null, quantity: 2, targetMargin: 0.3 }],
      [fee(0.2, 0.1)],
    );
    const product = analysis.products[0];
    expect(product.priceSource).toBe("target");
    expect(product.results.shopee!.margin).toBeGreaterThanOrEqual(0.3);
    expect(product.results.tiktok!.price).toBeLessThan(product.results.shopee!.price);
    expect(product.best).toBe("tiktok");
    // Lợi thế là giá rẻ hơn, không phải lãi nhiều hơn.
    expect(product.bestAdvantage).toBe(product.results.shopee!.price - product.results.tiktok!.price);
  });

  it("nhận xét: món lỗ kèm giá hoà vốn, lợi ích chia sàn, lãi tập trung", () => {
    const analysis = analyzePortfolio(
      [
        { name: "Lỗ", cost: 100_000, price: 90_000, quantity: 5, targetMargin: null },
        { name: "Hợp TikTok", cost: 50_000, price: 150_000, quantity: 20, targetMargin: null },
        { name: "Hợp Shopee", cost: 50_000, price: 150_000, quantity: 10, targetMargin: null },
        { name: "Nhỏ", cost: 10_000, price: 30_000, quantity: 1, targetMargin: null },
      ],
      [fee(0.1, 0.1), fee(0.2, 0.05), fee(0.05, 0.2), fee(0.1, 0.1)],
    );
    const byId = Object.fromEntries(analysis.insights.map((insight) => [insight.id, insight]));
    expect(byId.loss.title).toContain("1 món đang lỗ");
    expect(byId.loss.detail).toContain("Lỗ: lỗ");
    expect(byId.mix.tone).toBe("good");
    expect(analysis.bestMix.profit).toBeGreaterThan(Math.max(analysis.totals.shopee.profit, analysis.totals.tiktok.profit));
    expect(byId.pareto.title).toMatch(/^\d\/4 món/);
    expect(byId.take.detail).toContain("100.000đ doanh thu");
  });

  it("CSV kết quả có đủ cột hai sàn", () => {
    const analysis = analyzePortfolio([{ name: "Áo", cost: 100_000, price: 200_000, quantity: 1, targetMargin: null }], [fee(0.155, 0.1)], DEFAULT_ASSUMPTIONS);
    const [header, row] = resultCsvRows(analysis);
    expect(header).toContain("Tổng lãi Shopee");
    expect(header).toContain("Nên bán ở");
    expect(row[0]).toBe("Áo");
    expect(row[header.indexOf("Lãi/món Shopee")]).toBe(51_000);
    expect(row[header.indexOf("Nên bán ở")]).toBe("TikTok Shop");
  });
});
