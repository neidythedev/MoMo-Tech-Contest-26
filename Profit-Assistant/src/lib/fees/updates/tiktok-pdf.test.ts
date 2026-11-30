import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledCatalog, findCatalogRows } from "@/lib/fees/catalog";
import { rowKey } from "./diff";
import { readTiktokFeePdf } from "./tiktok-pdf";

const fixture = () =>
  new Uint8Array(readFileSync(new URL("./__fixtures__/tiktok-2026-10-20.pdf", import.meta.url)));

describe("readTiktokFeePdf", () => {
  it("đọc cột nhà bán hàng tiêu chuẩn và ngày áp dụng của cột đó", async () => {
    const table = await readTiktokFeePdf(fixture());
    expect(table.isStandardSeller).toBe(true);
    expect(table.effectiveFrom).toBe("2026-07-03");
    expect(table.rows.length).toBeGreaterThan(2_000);
    expect(table.rows.map((row) => row.stt)).toEqual(table.rows.map((_, index) => index + 1));
    expect(table.rows.every((row) => row.level1.includes(" › ") && row.rate > 0 && row.rate < 1)).toBe(true);
  });

  it("khớp từng dòng TikTok trong bảng phí hiện tại", async () => {
    const byKey = new Map((await readTiktokFeePdf(fixture())).rows.map((row) => [rowKey(row), row.rate]));
    const catalog = findCatalogRows(bundledCatalog, { platform: "tiktok" });
    expect(catalog).toHaveLength(231);
    for (const row of catalog) expect(byKey.get(rowKey(row)), row.id).toBe(row.rate);
  });
});
