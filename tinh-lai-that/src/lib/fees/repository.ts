import "server-only";
import { z } from "zod";
import { FeeRowSchema, type FeeRow, type Platform } from "@/lib/contracts";
import { getSupabase } from "@/lib/db/supabase";
import sampleTable from "./fee-table.sample.json";

/** Dòng trong bảng `fees` của Supabase (snake_case, numeric có thể về dạng chuỗi). */
const FeeDbRowSchema = z
  .object({
    platform: z.string(),
    category: z.string(),
    commission_rate: z.coerce.number(),
    transaction_rate: z.coerce.number(),
    other_rate: z.coerce.number(),
    updated_at: z.string(),
    source_url: z.string(),
  })
  .transform((row) =>
    FeeRowSchema.parse({
      platform: row.platform,
      category: row.category,
      commissionRate: row.commission_rate,
      transactionRate: row.transaction_rate,
      otherRate: row.other_rate,
      updatedAt: row.updated_at,
      sourceUrl: row.source_url,
    }),
  );

const sampleRows: FeeRow[] = z.array(FeeRowSchema).parse(sampleTable);

/**
 * Lấy dòng phí ĐÃ DUYỆT cho một sàn + ngành. Chỉ đọc bảng `fees`, không đọc đề xuất.
 * Chưa cấu hình Supabase thì dùng bảng JSON mẫu (số minh họa, không phải phí thật).
 */
export async function getFeeRow(platform: Platform, category: string): Promise<FeeRow | null> {
  const supabase = getSupabase();
  if (!supabase) {
    return sampleRows.find((row) => row.platform === platform && row.category === category) ?? null;
  }

  const { data, error } = await supabase
    .from("fees")
    .select(
      "platform, category, commission_rate, transaction_rate, other_rate, updated_at, source_url",
    )
    .eq("platform", platform)
    .eq("category", category)
    .maybeSingle();

  if (error) {
    throw new Error(`Không đọc được bảng phí: ${error.message}`);
  }
  return data ? FeeDbRowSchema.parse(data) : null;
}
