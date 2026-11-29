import { describe, expect, it, vi } from "vitest";
import { bundledCatalog, findCatalogRows } from "@/lib/fees/catalog";
import { matchFeeRow, scoreRows, type RowPicker } from "./fee-matcher";

const noPick: RowPicker = async () => null;

/** Fake AI: picks the first candidate whose levels contain `needle`. */
const pickContaining =
  (needle: string): RowPicker =>
  async ({ candidates }) =>
    candidates.find((row) => [row.level1, row.level2, row.level3].join(" ").includes(needle))
      ?.id ?? null;

describe("matchFeeRow – keyword matching", () => {
  it("'áo khoác nữ' → sp-0577 without calling the AI", async () => {
    const picker = vi.fn(noPick);
    const result = await matchFeeRow({ platform: "shopee", query: "áo khoác nữ" }, bundledCatalog, picker);
    expect(result).toMatchObject({
      status: "matched",
      method: "keyword",
      row: { id: "sp-0577", rate: 0.155 },
    });
    expect(picker).not.toHaveBeenCalled();
  });

  it("matches queries typed without accents", async () => {
    const result = await matchFeeRow({ platform: "shopee", query: "ao khoac nu" }, bundledCatalog, noPick);
    expect(result).toMatchObject({ status: "matched", row: { id: "sp-0577" } });
  });

  it("asks the seller when equally good rows have different rates", async () => {
    const result = await matchFeeRow({ platform: "shopee", query: "áo khoác" }, bundledCatalog, noPick);
    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.candidates.map((row) => row.level1).sort()).toEqual([
        "Thời Trang Nam",
        "Thời Trang Nữ",
      ]);
      expect(result.question).toContain("Thời Trang Nữ");
    }
  });

  it("does not treat 'bi' as 'bị' when the query has accents", () => {
    const rows = findCatalogRows(bundledCatalog, { platform: "shopee", category: "van_phong_pham" });
    const [best] = scoreRows("bút bi", rows);
    expect(best.recall).toBeLessThan(1);
  });
});

describe("matchFeeRow – AI assisted", () => {
  const lipstick = { platform: "shopee", query: "son môi lì", category: "sac_dep" } as const;

  it("lets the AI choose among partial matches", async () => {
    const result = await matchFeeRow(lipstick, bundledCatalog, pickContaining("Trang điểm môi"));
    expect(result).toMatchObject({
      status: "matched",
      method: "ai",
      row: { level3: "Trang điểm môi", rate: 0.17 },
    });
  });

  it("ignores an id that is not among the candidates", async () => {
    const result = await matchFeeRow(lipstick, bundledCatalog, async () => "sp-0001");
    expect(result).toMatchObject({ status: "estimate", label: "uoc_tinh", category: "sac_dep" });
  });

  it("falls back to an estimate when the AI fails", async () => {
    const result = await matchFeeRow(lipstick, bundledCatalog, async () => {
      throw new Error("quota exceeded");
    });
    expect(result).toMatchObject({ status: "estimate", summary: { representative: 0.17 } });
  });

  it("picks a level-2 group when no keyword matches", async () => {
    const result = await matchFeeRow(
      { platform: "shopee", query: "lipstick", category: "sac_dep" },
      bundledCatalog,
      pickContaining("Trang điểm"),
    );
    expect(result).toMatchObject({
      status: "matched",
      method: "ai",
      row: { level2: "Trang điểm", rate: 0.17 },
    });
  });
});

describe("matchFeeRow – fallbacks from the product spec", () => {
  it("estimates from the category when no row fits", async () => {
    const result = await matchFeeRow(
      { platform: "tiktok", query: "xyz", category: "sac_dep" },
      bundledCatalog,
      noPick,
    );
    expect(result).toMatchObject({
      status: "estimate",
      label: "uoc_tinh",
      summary: { representative: 0.155 },
    });
  });

  it("uses 14% on TikTok Shop outside the catalog", async () => {
    const result = await matchFeeRow({ platform: "tiktok", query: "xyz" }, bundledCatalog, noPick);
    expect(result).toMatchObject({ status: "unknown", label: "mac_dinh", defaultRate: 0.14 });
  });

  it("asks for the rate on Shopee outside the catalog", async () => {
    const result = await matchFeeRow({ platform: "shopee", query: "xyz" }, bundledCatalog, noPick);
    expect(result).toMatchObject({ status: "unknown", defaultRate: null });
  });
});
