/**
 * 5 lớp kiểm tra một nguồn bảng phí trước khi tạo đề xuất. Không qua đủ thì không đề xuất gì.
 * Áp dụng cho Shopee và TikTok Shop (phí của shop thường).
 */
import type { CatalogPlatform, FeeCatalogRow } from "@/lib/fees/catalog";
import { rowKey } from "./diff";
import type { PdfFeeTable } from "./pdf-table";

export interface CheckResult {
  label: string;
  passed: boolean;
  detail: string;
}

/** Tên miền chính thức: trang hướng dẫn người bán và nơi sàn để file đính kèm. */
export const ALLOWED_HOSTS: Record<CatalogPlatform, readonly string[]> = {
  shopee: ["banhang.shopee.vn", "mms.file.susercontent.com"],
  tiktok: ["seller-vn.tiktok.com", "p16-oec-university-file-sign-sg.ibyteimg.com"],
};

const MIN_ROWS = 1_000;
const MIN_OVERLAP = 0.8;

export function checkHost(url: string, platform: CatalogPlatform): CheckResult {
  const label = "Tên miền chính thức của sàn";
  let host = "";
  try {
    const parsed = new URL(url);
    host = parsed.protocol === "https:" ? parsed.hostname : "";
  } catch {
    return { label, passed: false, detail: "Link không hợp lệ." };
  }
  const allowed = ALLOWED_HOSTS[platform];
  const passed = allowed.includes(host);
  return {
    label,
    passed,
    detail: passed ? host : `"${host || url}" không thuộc danh sách cho phép (${allowed.join(", ")}).`,
  };
}

export function checkIsPdf(bytes: Uint8Array): CheckResult {
  const signature = new TextDecoder().decode(bytes.slice(0, 5));
  const passed = signature === "%PDF-";
  return {
    label: "Đúng là file PDF",
    passed,
    detail: passed ? `${Math.round(bytes.length / 1024)} KB` : "Nội dung tải về không phải PDF.",
  };
}

export function checkTableShape(table: PdfFeeTable): CheckResult {
  const badRate = table.rows.find((row) => !(row.rate > 0 && row.rate < 1));
  const passed = table.rows.length >= MIN_ROWS && !badRate;
  return {
    label: "Có cấu trúc bảng phí theo ngành",
    passed,
    detail: badRate
      ? `Dòng ${badRate.stt} có tỉ lệ không hợp lệ (${badRate.rate}).`
      : `${table.rows.length} dòng${table.rows.length < MIN_ROWS ? `, cần ít nhất ${MIN_ROWS}` : ""}.`,
  };
}

/** Bảng phí của shop thường (không phải Mall), và không cũ hơn bảng đang dùng. */
export function checkAudienceAndDate(table: PdfFeeTable, currentEffectiveFrom: string): CheckResult {
  const isNotOlder = table.effectiveFrom >= currentEffectiveFrom;
  const problems = [
    !table.isStandardSeller && `"${table.title || "(không có tiêu đề)"}" không phải bảng phí shop thường`,
    !isNotOlder && `áp dụng từ ${table.effectiveFrom}, cũ hơn bảng đang dùng (${currentEffectiveFrom})`,
  ].filter(Boolean);
  return {
    label: "Đúng bảng shop thường, không cũ hơn bảng đang dùng",
    passed: problems.length === 0,
    detail: problems.length === 0 ? `Áp dụng từ ${table.effectiveFrom}.` : problems.join("; ") + ".",
  };
}

/** Phần lớn ngành đang dùng phải còn trong bảng mới (tránh nhầm sang bảng khác). */
export function checkOverlap(table: PdfFeeTable, current: readonly FeeCatalogRow[]): CheckResult {
  const incomingKeys = new Set(table.rows.map(rowKey));
  const found = current.filter((row) => incomingKeys.has(rowKey(row))).length;
  const share = current.length === 0 ? 0 : found / current.length;
  return {
    label: "Phần lớn ngành trùng với bảng đang dùng",
    passed: share >= MIN_OVERLAP,
    detail: `${found}/${current.length} ngành (${Math.round(share * 100)}%), cần từ ${MIN_OVERLAP * 100}%.`,
  };
}
