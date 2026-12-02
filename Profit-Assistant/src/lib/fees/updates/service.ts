import "server-only";
import { checkFeeSource, checkUploadedFeeFile, downloadFeeFile } from "@/lib/agents/fee-update";
import { getDatabase, type Sql } from "@/lib/db/neon";
import { DatabaseNotConfiguredError } from "@/lib/errors";
import type { CatalogPlatform } from "@/lib/fees/catalog";
import type { PdfFeeTable } from "./pdf-table";
import { readShopeeFeePdf } from "./shopee-pdf";
import { createFeeUpdateStore } from "./store";
import { discoverTiktokFeePdf, TIKTOK_FEE_PAGE_URL } from "./tiktok-source";
import { readTiktokFeePdf } from "./tiktok-pdf";
import type { FeeCheckReport } from "./types";

/** File Phí Cố Định Shopee (không thuộc Mall) từ 23/05/2026, xem docs/data/shopee-fee-sources.json. */
export const SHOPEE_FEE_PDF_URL =
  "https://mms.file.susercontent.com/api/v4/11195002/mms/vn-11195002-bmlg2-mrk2735xcsg73b?app_type=shopee";

const READERS: Record<CatalogPlatform, (bytes: Uint8Array) => Promise<PdfFeeTable>> = {
  shopee: readShopeeFeePdf,
  tiktok: readTiktokFeePdf,
};

export function requireDatabase(): Sql {
  const sql = getDatabase();
  if (!sql) throw new DatabaseNotConfiguredError();
  return sql;
}

/**
 * Chạy agent cập nhật phí cho một sàn.
 * - Có `url` (người duyệt dán vào): kiểm tra link đó.
 * - TikTok: tự tìm file biểu phí mới nhất trên trang chính thức.
 * - Shopee: kiểm tra lại file đang dùng (trang Shopee không cho đọc link bằng code).
 */
export async function runFeeCheck(platform: CatalogPlatform, url?: string): Promise<FeeCheckReport> {
  const store = createFeeUpdateStore(requireDatabase());
  let target = url;
  if (!target && platform === "tiktok") {
    try {
      target = await discoverTiktokFeePdf();
    } catch (error) {
      const report: FeeCheckReport = {
        platform,
        url: TIKTOK_FEE_PAGE_URL,
        status: "error",
        message: `Không tìm được file biểu phí: ${error instanceof Error ? error.message : String(error)}`,
        checks: [],
        changeCount: 0,
      };
      await store.recordCheck(report);
      return report;
    }
  }
  target ??= (await store.getSource(platform))?.url ?? SHOPEE_FEE_PDF_URL;
  return checkFeeSource(platform, target, { store, download: downloadFeeFile, readTable: READERS[platform] });
}

/** Trang chính thức ghi làm nguồn cho file tải lên (file tải lên không có link riêng). */
const OFFICIAL_FEE_PAGES: Record<CatalogPlatform, string> = {
  shopee: "https://banhang.shopee.vn/edu",
  tiktok: TIKTOK_FEE_PAGE_URL,
};

/** Kiểm tra file PDF biểu phí người duyệt tải lên, qua cùng các lớp kiểm tra như file tải từ link. */
export async function runUploadedFeeCheck(
  platform: CatalogPlatform,
  fileName: string,
  bytes: Uint8Array,
): Promise<FeeCheckReport> {
  const store = createFeeUpdateStore(requireDatabase());
  return checkUploadedFeeFile(
    platform,
    { fileName, bytes, sourcePage: OFFICIAL_FEE_PAGES[platform] },
    { store, readTable: READERS[platform] },
  );
}
