/**
 * Bảng phí theo ngành (mỗi dòng: sàn, ngành cấp 1–2–3, tỉ lệ phí).
 * `bundledCatalog` là bản đóng gói sẵn trong code (fee-catalog.json, lập từ docs/data/fees_day_du.csv);
 * khi có database thì bảng đã duyệt nằm trong database (xem fees/store.ts). Các hàm ở đây nhận bảng
 * làm tham số để dùng được với cả hai nguồn.
 */
import { z } from "zod";
import { getRepresentativeRate } from "@/lib/calc/order";
import rawCatalog from "./fee-catalog.json";

export const CatalogPlatformSchema = z.enum(["shopee", "tiktok"]);
export type CatalogPlatform = z.infer<typeof CatalogPlatformSchema>;

export const CatalogCategorySchema = z.enum(["thoi_trang", "van_phong_pham", "sac_dep"]);
export type CatalogCategory = z.infer<typeof CatalogCategorySchema>;

export const FeeCatalogRowSchema = z.object({
  /** Row code, e.g. "sp-0577" (Shopee) or "tt-1092" (TikTok Shop). */
  id: z.string().regex(/^(sp|tt)-\d{4}$/),
  platform: CatalogPlatformSchema,
  category: CatalogCategorySchema,
  level1: z.string().min(1),
  level2: z.string().min(1),
  /** Empty when the rate applies at level 2. */
  level3: z.string(),
  rate: z.number().min(0).lt(1),
  effectiveFrom: z.iso.date(),
  sourceDocument: z.string().min(1),
  sourceUrl: z.url(),
  reliability: z.literal("chinh_thuc"),
});
export type FeeCatalogRow = z.infer<typeof FeeCatalogRowSchema>;

export const bundledCatalog: readonly FeeCatalogRow[] = z.array(FeeCatalogRowSchema).parse(rawCatalog);

export function getCatalogRow(catalog: readonly FeeCatalogRow[], id: string): FeeCatalogRow | null {
  return catalog.find((row) => row.id === id) ?? null;
}

export function findCatalogRows(
  catalog: readonly FeeCatalogRow[],
  filter: { platform: CatalogPlatform; category?: CatalogCategory },
): FeeCatalogRow[] {
  return catalog.filter(
    (row) =>
      row.platform === filter.platform &&
      (filter.category === undefined || row.category === filter.category),
  );
}

/** "Level 1 › Level 2 › Level 3" without empty levels. */
export function catalogRowLabel(row: Pick<FeeCatalogRow, "level1" | "level2" | "level3">): string {
  return [row.level1, row.level2, row.level3].filter(Boolean).join(" › ");
}

export interface RateSummary {
  count: number;
  min: number;
  max: number;
  /** Same rule as the calculator: most frequent rate, higher rate on ties. */
  representative: number;
}

export type CategoryRates = Record<CatalogPlatform, Partial<Record<CatalogCategory, RateSummary>>>;

/** Tóm tắt phí theo từng sàn và ngành (ngành không có dòng nào thì bỏ trống). */
export function summarizeCategories(catalog: readonly FeeCatalogRow[]): CategoryRates {
  const result: CategoryRates = { shopee: {}, tiktok: {} };
  for (const platform of CatalogPlatformSchema.options) {
    for (const category of CatalogCategorySchema.options) {
      const summary = summarizeRates(findCatalogRows(catalog, { platform, category }));
      if (summary) result[platform][category] = summary;
    }
  }
  return result;
}

export function summarizeRates(rows: readonly FeeCatalogRow[]): RateSummary | null {
  if (rows.length === 0) return null;
  const rates = rows.map((row) => row.rate);
  return {
    count: rows.length,
    min: Math.min(...rates),
    max: Math.max(...rates),
    representative: getRepresentativeRate(rates),
  };
}
