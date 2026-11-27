import { z } from "zod";

/** Tỉ lệ dạng phân số: 0.15 nghĩa là 15%. */
export const RateSchema = z.number().min(0).max(1);

export const PlatformSchema = z.enum(["shopee", "tiktok"]);
export type Platform = z.infer<typeof PlatformSchema>;

/**
 * Chỗ nối 1 (Trân → Bách): một dòng bảng phí đã được người duyệt.
 * Mọi phí ở đây tính theo % giá bán.
 */
export const FeeRowSchema = z.object({
  platform: PlatformSchema,
  /** Slug ngành hàng, ví dụ "fashion". */
  category: z.string().min(1),
  commissionRate: RateSchema,
  transactionRate: RateSchema,
  /** Phí khác tính theo % giá bán (phí chương trình, dịch vụ...). */
  otherRate: RateSchema,
  /** Ngày bảng phí được kiểm tra, dạng YYYY-MM-DD. */
  updatedAt: z.iso.date(),
  sourceUrl: z.url(),
});
export type FeeRow = z.infer<typeof FeeRowSchema>;

export function totalFeeRate(row: FeeRow): number {
  return row.commissionRate + row.transactionRate + row.otherRate;
}
