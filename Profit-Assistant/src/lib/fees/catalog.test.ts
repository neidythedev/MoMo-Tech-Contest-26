import { describe, expect, it } from "vitest";
import {
  bundledCatalog,
  catalogRowLabel,
  findCatalogRows,
  getCatalogRow,
  summarizeRates,
} from "./catalog";
import { hasDiacritics, normalizeVi, tokenize } from "./text";

describe("fee catalog", () => {
  it("looks up a row by id: Shopee women's jackets 15.5%", () => {
    const row = getCatalogRow(bundledCatalog, "sp-0577");
    expect(row).toMatchObject({ platform: "shopee", category: "thoi_trang", rate: 0.155 });
    expect(row && catalogRowLabel(row)).toBe("Thời Trang Nữ › Áo khoác › Áo Khoác");
    expect(getCatalogRow(bundledCatalog, "sp-9999")).toBeNull();
  });

  it("summarizes a category like the product spec", () => {
    expect(summarizeRates(findCatalogRows(bundledCatalog, { platform: "shopee", category: "sac_dep" }))).toEqual({
      count: 55,
      min: 0.17,
      max: 0.17,
      representative: 0.17,
    });
    expect(
      summarizeRates(findCatalogRows(bundledCatalog, { platform: "shopee", category: "thoi_trang" })),
    ).toMatchObject({ count: 113, min: 0.145, max: 0.165, representative: 0.165 });
    expect(
      summarizeRates(findCatalogRows(bundledCatalog, { platform: "tiktok", category: "sac_dep" })),
    ).toMatchObject({ count: 133, representative: 0.155 });
  });

  it("returns null for an empty summary", () => {
    expect(summarizeRates([])).toBeNull();
  });
});

describe("Vietnamese text normalization", () => {
  it("removes accents and punctuation", () => {
    expect(normalizeVi("Đầm, Váy & Áo Khoác Nữ")).toBe("dam vay ao khoac nu");
    expect(tokenize("  Son môi  ")).toEqual(["son", "moi"]);
    expect(tokenize("!!!")).toEqual([]);
  });

  it("keeps accents when asked and detects them", () => {
    expect(tokenize("Bút bi", true)).toEqual(["bút", "bi"]);
    expect(hasDiacritics("bút bi")).toBe(true);
    expect(hasDiacritics("but bi")).toBe(false);
  });
});
