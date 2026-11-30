import { z } from "zod";
import { CatalogPlatformSchema } from "@/lib/fees/catalog";
import { errorResponse, readJson, requireAdmin } from "@/lib/http";
import { requireDatabase } from "@/lib/fees/updates/service";
import { reviewFeeProposals } from "@/lib/fees/updates/store";

const ReviewRequestSchema = z
  .object({
    platform: CatalogPlatformSchema,
    approve: z.array(z.number().int().positive()).max(5_000).default([]),
    reject: z.array(z.number().int().positive()).max(5_000).default([]),
  })
  .refine(({ approve, reject }) => !approve.some((id) => reject.includes(id)), {
    message: "Một đề xuất không thể vừa duyệt vừa bỏ qua.",
  });

/** Duyệt hoặc bỏ qua đề xuất thay đổi phí. Chỉ đề xuất được duyệt mới vào bảng phí. */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const { platform, ...decision } = ReviewRequestSchema.parse(await readJson(request));
    return Response.json(await reviewFeeProposals(requireDatabase(), platform, decision));
  } catch (error) {
    return errorResponse(error);
  }
}
