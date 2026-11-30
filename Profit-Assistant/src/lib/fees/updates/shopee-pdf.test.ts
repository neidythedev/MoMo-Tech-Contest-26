import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledCatalog, findCatalogRows } from "@/lib/fees/catalog";
import { FeeTableFormatError } from "./pdf-table";
import { readShopeeFeePdf } from "./shopee-pdf";

const fixture = () =>
  new Uint8Array(
    readFileSync(new URL("./__fixtures__/shopee-non-mall-2026-05-23.pdf", import.meta.url)),
  );

describe("readShopeeFeePdf", () => {
  it("đọc đủ 1.439 dòng, tiêu đề và ngày áp dụng của file chính thức", async () => {
    const table = await readShopeeFeePdf(fixture());
    expect(table.title).toBe("Shopee non-Mall_Phi Co Dinh tu 23.05.2026");
    expect(table.effectiveFrom).toBe("2026-05-23");
    expect(table.rows).toHaveLength(1_439);
    expect(table.rows[0]).toEqual({
      stt: 1,
      level1: "Máy tính & Laptop",
      level2: "Máy Tính Bàn",
      level3: "Máy Tính All in one",
      rate: 0.025,
    });
    expect(table.rows[5]).toMatchObject({ level2: "Laptop", level3: "", rate: 0.02 });
  });

  it("khớp từng dòng Shopee trong bảng phí hiện tại (mã sp-XXXX = số thứ tự)", async () => {
    const byStt = new Map((await readShopeeFeePdf(fixture())).rows.map((row) => [row.stt, row]));
    const catalog = findCatalogRows(bundledCatalog, { platform: "shopee" });
    expect(catalog.length).toBeGreaterThan(200);
    for (const row of catalog) {
      const fromPdf = byStt.get(Number(row.id.slice(3)));
      expect(fromPdf, row.id).toEqual({
        stt: Number(row.id.slice(3)),
        level1: row.level1,
        level2: row.level2,
        level3: row.level3,
        rate: row.rate,
      });
    }
  });

  it("từ chối file không phải bảng phí", async () => {
    await expect(readShopeeFeePdf(new TextEncoder().encode("not a pdf"))).rejects.toThrow();
  });

  it("FeeTableFormatError có tên riêng để API phân biệt", () => {
    expect(new FeeTableFormatError("x").name).toBe("FeeTableFormatError");
  });
});
