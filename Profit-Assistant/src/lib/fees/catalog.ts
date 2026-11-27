/**
 * Typed access to fee-catalog.json (platform fee rate per product category row).
 * The JSON is maintained from docs/data/fees_day_du.csv; this module only reads it.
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

const catalog: readonly FeeCatalogRow[] = z.array(FeeCatalogRowSchema).parse(rawCatalog);
const byId = new Map(catalog.map((row) => [row.id, row]));

export function getCatalogRow(id: string): FeeCatalogRow | null {
  return byId.get(id) ?? null;
}

export function findCatalogRows(filter: {
  platform: CatalogPlatform;
  category?: CatalogCategory;
}): FeeCatalogRow[] {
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
