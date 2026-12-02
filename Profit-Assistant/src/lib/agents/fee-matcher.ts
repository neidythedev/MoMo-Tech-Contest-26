/**
 * Fee matcher agent: maps a seller's product description to a fee catalog row.
 *
 * "áo khoác nữ" on Shopee → sp-0577 (15.5%).
 * 1. Score catalog rows by keyword overlap (no AI call).
 * 2. All keywords found and the best rows share one rate → return it.
 * 3. Best rows have different rates (e.g. "áo khoác": men 16.5%, women 15.5%) → ask the seller.
 * 4. Partial keyword match → the AI picks among the top candidates.
 * 5. No keyword match → the AI picks a level-2 group first, then a row inside it.
 * 6. Nothing usable → estimate from the category, or the default for products outside the catalog.
 *
 * The AI only returns a row id; the rate always comes from the catalog, and an id that is
 * not in the candidate list is ignored. Labels follow the product spec:
 * chinh_thuc (catalog row), uoc_tinh (category estimate), mac_dinh (default).
 */
import { z } from "zod";
import {
  CatalogCategorySchema,
  CatalogPlatformSchema,
  catalogRowLabel,
  findCatalogRows,
  summarizeRates,
  type CatalogCategory,
  type CatalogPlatform,
  type FeeCatalogRow,
  type RateSummary,
} from "@/lib/fees/catalog";
import { hasDiacritics, tokenize } from "@/lib/fees/text";

export const FeeMatchRequestSchema = z.object({
  platform: CatalogPlatformSchema,
  query: z.string().trim().min(1).max(200),
  category: CatalogCategorySchema.optional(),
});
export type FeeMatchRequest = z.infer<typeof FeeMatchRequestSchema>;

export type FeeMatchResult =
  | {
      status: "matched";
      label: "chinh_thuc";
      method: "keyword" | "ai";
      row: FeeCatalogRow;
      /** Other rows that matched equally well with the same rate. */
      alternatives: FeeCatalogRow[];
    }
  | { status: "ambiguous"; question: string; candidates: FeeCatalogRow[] }
  | { status: "estimate"; label: "uoc_tinh"; category: CatalogCategory; summary: RateSummary }
  | { status: "unknown"; label: "mac_dinh"; defaultRate: number | null; message: string };

/** Chooses one row id from the candidates, or null. Injected so tests run without network. */
export type RowPicker = (input: {
  query: string;
  candidates: readonly FeeCatalogRow[];
}) => Promise<string | null>;

/** Product spec: outside the catalog, TikTok Shop uses 14%; Shopee asks the seller. */
const DEFAULT_RATE_OUTSIDE_CATALOG: Record<CatalogPlatform, number | null> = {
  shopee: null,
  tiktok: 0.14,
};

const MAX_AI_CANDIDATES = 30;
const MAX_QUESTION_OPTIONS = 5;
// Gemini credential/config errors are permanent for this server process. Keep using the
// deterministic catalog fallback instead of repeating a failing call for every CSV row.
let aiDisabled = false;
let aiFailureLogged = false;

interface ScoredRow {
  row: FeeCatalogRow;
  /** Share of query words found in the row label. */
  recall: number;
  /** Share of row label words found in the query (tighter rows score higher). */
  precision: number;
}

/**
 * Keyword scoring. Accented queries are compared with accents ("bút bi" must not match
 * "thiết bị"); unaccented queries are compared without accents.
 */
export function scoreRows(query: string, rows: readonly FeeCatalogRow[]): ScoredRow[] {
  const keepDiacritics = hasDiacritics(query);
  const queryWords = new Set(tokenize(query, keepDiacritics));
  if (queryWords.size === 0) return [];

  return rows
    .map((row) => {
      const rowWords = new Set(tokenize(catalogRowLabel(row), keepDiacritics));
      const hits = [...queryWords].filter((word) => rowWords.has(word)).length;
      return {
        row,
        recall: hits / queryWords.size,
        precision: rowWords.size === 0 ? 0 : hits / rowWords.size,
      };
    })
    .filter((scored) => scored.recall > 0)
    .sort((a, b) => b.recall - a.recall || b.precision - a.precision);
}

/** `catalog`: bảng phí đang dùng (đã duyệt), xem fees/store.ts. */
export async function matchFeeRow(
  request: FeeMatchRequest,
  catalog: readonly FeeCatalogRow[],
  pickRow: RowPicker,
): Promise<FeeMatchResult> {
  const pool = findCatalogRows(catalog, { platform: request.platform, category: request.category });
  const scored = scoreRows(request.query, pool);
  if (scored.length === 0) return matchByGroup(request, pool, pickRow);

  const [best] = scored;
  const top = scored.filter(
    (scoredRow) => scoredRow.recall === best.recall && scoredRow.precision === best.precision,
  );

  if (best.recall === 1) {
    const topRows = top.map((scoredRow) => scoredRow.row);
    return hasSingleRate(topRows) ? matched("keyword", topRows) : ambiguous(topRows);
  }

  const candidates = scored.slice(0, MAX_AI_CANDIDATES).map((scoredRow) => scoredRow.row);
  const picked = await safePick(pickRow, request.query, candidates);
  return picked ? matched("ai", [picked]) : fallback(request, pool);
}

/** No keyword hit: let the AI choose a level-2 group, then a row if the group has several rates. */
async function matchByGroup(
  request: FeeMatchRequest,
  pool: readonly FeeCatalogRow[],
  pickRow: RowPicker,
): Promise<FeeMatchResult> {
  const groups = Map.groupBy(pool, (row) => `${row.level1}|${row.level2}`);
  const representatives = [...groups.values()].map((rows) => ({ ...rows[0], level3: "" }));
  const pickedGroup = await safePick(pickRow, request.query, representatives);
  if (!pickedGroup) return fallback(request, pool);

  const groupRows = groups.get(`${pickedGroup.level1}|${pickedGroup.level2}`) ?? [];
  if (hasSingleRate(groupRows)) return matched("ai", groupRows);

  const pickedRow = await safePick(pickRow, request.query, groupRows);
  return pickedRow ? matched("ai", [pickedRow]) : ambiguous(groupRows);
}

/** Calls the AI and accepts only an id from the candidate list. AI errors count as no pick. */
async function safePick(
  pickRow: RowPicker,
  query: string,
  candidates: readonly FeeCatalogRow[],
): Promise<FeeCatalogRow | null> {
  if (candidates.length === 0 || aiDisabled) return null;
  try {
    const id = await pickRow({ query, candidates });
    return candidates.find((row) => row.id === id) ?? null;
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
    const message = error instanceof Error ? error.message : String(error);
    if (status === 401 || status === 403) aiDisabled = true;
    if (!aiFailureLogged) {
      aiFailureLogged = true;
      console.warn(`fee-matcher: AI unavailable${aiDisabled ? "; catalog fallback enabled" : ""}: ${message}`);
    }
    return null;
  }
}

function hasSingleRate(rows: readonly FeeCatalogRow[]): boolean {
  return new Set(rows.map((row) => row.rate)).size === 1;
}

function matched(method: "keyword" | "ai", rows: readonly FeeCatalogRow[]): FeeMatchResult {
  const [row, ...alternatives] = rows;
  return { status: "matched", label: "chinh_thuc", method, row, alternatives };
}

function ambiguous(rows: readonly FeeCatalogRow[]): FeeMatchResult {
  const options = rows
    .slice(0, MAX_QUESTION_OPTIONS)
    .map((row) => `${catalogRowLabel(row)} (${(row.rate * 100).toFixed(1)}%)`);
  return {
    status: "ambiguous",
    question: `Sản phẩm thuộc nhóm nào? ${options.join("; ")}`,
    candidates: [...rows],
  };
}

/** `pool`: các dòng của đúng sàn (và ngành, nếu biết) đã dùng để khớp. */
function fallback(request: FeeMatchRequest, pool: readonly FeeCatalogRow[]): FeeMatchResult {
  if (request.category) {
    const summary = summarizeRates(pool);
    if (summary) {
      return { status: "estimate", label: "uoc_tinh", category: request.category, summary };
    }
  }
  const defaultRate = DEFAULT_RATE_OUTSIDE_CATALOG[request.platform];
  return {
    status: "unknown",
    label: "mac_dinh",
    defaultRate,
    message:
      defaultRate === null
        ? "Không xác định được ngành hàng. Vui lòng nhập tỉ lệ phí sàn của sản phẩm."
        : `Không xác định được ngành hàng, tạm dùng ${(defaultRate * 100).toFixed(0)}%.`,
  };
}
