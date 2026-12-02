/**
 * Dò phí sàn cho cả danh sách hàng mà không gọi AI (nhanh, không tốn lượt Gemini):
 * khớp từ khoá tên món với bảng phí đã duyệt, rồi chọn mức phí cẩn trọng khi chưa chắc.
 */
import { scoreRows } from "@/lib/agents/fee-matcher";
import {
  catalogRowLabel,
  findCatalogRows,
  summarizeRates,
  type CatalogCategory,
  type CatalogPlatform,
  type FeeCatalogRow,
} from "@/lib/fees/catalog";
import { hasDiacritics, tokenize } from "@/lib/fees/text";

export interface ProductFee {
  rate: number;
  /** chinh_thuc: khớp đúng một dòng phí; uoc_tinh: khớp gần đúng/nhiều nhóm; mac_dinh: không khớp. */
  label: "chinh_thuc" | "uoc_tinh" | "mac_dinh";
  /** Ngành phí đã khớp, ví dụ "Thời Trang Nữ › Áo khoác". */
  matchedLabel: string | null;
}
export type PlatformFees = Record<CatalogPlatform, ProductFee>;

/** Khớp ít nhất một nửa số từ trong tên món thì mới coi là gần đúng. */
const MIN_PARTIAL_RECALL = 0.5;
/** Theo tài liệu sản phẩm: ngoài bảng phí, TikTok Shop dùng 14%. */
const TIKTOK_DEFAULT_RATE = 0.14;

function defaultFee(platform: CatalogPlatform, pool: readonly FeeCatalogRow[]): ProductFee {
  if (platform === "tiktok") return { rate: TIKTOK_DEFAULT_RATE, label: "mac_dinh", matchedLabel: null };
  // Shopee không công bố mức mặc định: dùng mức phổ biến nhất trong bảng phí, ghi rõ là mặc định.
  return { rate: summarizeRates(pool)?.representative ?? 0, label: "mac_dinh", matchedLabel: null };
}

export function lookupProductFee(
  name: string,
  platform: CatalogPlatform,
  catalog: readonly FeeCatalogRow[],
  category?: CatalogCategory,
): ProductFee {
  const pool = findCatalogRows(catalog, { platform, category });
  const scored = scoreRows(name, pool);
  if (scored.length === 0) return defaultFee(platform, pool);

  const [best] = scored;
  const top = scored
    .filter((row) => row.recall === best.recall && row.precision === best.precision)
    .map((row) => row.row);
  const rates = new Set(top.map((row) => row.rate));
  if (best.recall === 1 && rates.size === 1) {
    return { rate: top[0].rate, label: "chinh_thuc", matchedLabel: catalogRowLabel(top[0]) };
  }
  if (best.recall >= MIN_PARTIAL_RECALL) {
    // Khớp một phần chỉ đáng tin khi danh từ chính trùng nhau: "Áo thun nam" ~ "Áo Khoác",
    // còn "Sổ tay" không được khớp với "Chăm sóc tay", "Túi tote" không khớp "Quần túi hộp".
    const keepDiacritics = hasDiacritics(name);
    const head = tokenize(name, keepDiacritics)[0];
    const sameHead = top.filter((row) =>
      [row.level3, row.level2].some((level) => tokenize(level, keepDiacritics)[0] === head),
    );
    if (sameHead.length > 0) {
      // Nhiều nhóm phí khác nhau: lấy mức cao nhất để không đánh giá lãi cao hơn thực tế.
      const highest = sameHead.reduce((max, row) => (row.rate > max.rate ? row : max));
      return { rate: highest.rate, label: "uoc_tinh", matchedLabel: catalogRowLabel(highest) };
    }
  }
  return defaultFee(platform, pool);
}

export function lookupPlatformFees(name: string, catalog: readonly FeeCatalogRow[], category?: CatalogCategory): PlatformFees {
  return {
    shopee: lookupProductFee(name, "shopee", catalog, category),
    tiktok: lookupProductFee(name, "tiktok", catalog, category),
  };
}
