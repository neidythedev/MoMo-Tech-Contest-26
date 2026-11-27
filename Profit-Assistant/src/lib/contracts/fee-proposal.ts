import { z } from "zod";
import { PlatformSchema, RateSchema } from "./fee";

export const FeeFieldSchema = z.enum(["commissionRate", "transactionRate", "otherRate"]);
export type FeeField = z.infer<typeof FeeFieldSchema>;

/**
 * Chỗ nối 3 (Thiện → Bách/Trân): một đề xuất cập nhật phí do agent search tìm được.
 * Đề xuất KHÔNG được dùng để tính cho tới khi người duyệt.
 */
export const FeeProposalSchema = z.object({
  platform: PlatformSchema,
  category: z.string().min(1),
  field: FeeFieldSchema,
  proposedRate: RateSchema,
  /** Giá trị đang có trong bảng phí, null nếu chưa có dòng nào. */
  currentRate: RateSchema.nullable(),
  sourceUrl: z.url(),
  /** Ngày bài nguồn đăng, nếu agent tìm được. */
  sourcePublishedAt: z.iso.date().nullable(),
  foundAt: z.iso.datetime(),
});
export type FeeProposal = z.infer<typeof FeeProposalSchema>;
