import "server-only";
import { checkFeeSource, downloadFeeFile } from "@/lib/agents/fee-update";
import { getDatabase, type Sql } from "@/lib/db/neon";
import { DatabaseNotConfiguredError } from "@/lib/errors";
import { readShopeeFeePdf } from "./shopee-pdf";
import { createFeeUpdateStore } from "./store";
import type { FeeCheckReport } from "./types";

/** File Phí Cố Định Shopee (không thuộc Mall) từ 23/05/2026, xem docs/data/shopee-fee-sources.json. */
export const SHOPEE_FEE_PDF_URL =
  "https://mms.file.susercontent.com/api/v4/11195002/mms/vn-11195002-bmlg2-mrk2735xcsg73b?app_type=shopee";

export function requireDatabase(): Sql {
  const sql = getDatabase();
  if (!sql) throw new DatabaseNotConfiguredError();
  return sql;
}

/** Chạy agent cập nhật phí với link được dán, hoặc kiểm tra lại file đang dùng. */
export async function runFeeCheck(url?: string): Promise<FeeCheckReport> {
  const store = createFeeUpdateStore(requireDatabase());
  const target = url ?? (await store.getSource("shopee"))?.url ?? SHOPEE_FEE_PDF_URL;
  return checkFeeSource(target, { store, download: downloadFeeFile, readTable: readShopeeFeePdf });
}
