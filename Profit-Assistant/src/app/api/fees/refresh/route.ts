import { z } from "zod";
import { researchFees } from "@/lib/agents/fee-research";
import { PlatformSchema } from "@/lib/contracts";
import { errorResponse, requireAdmin } from "@/lib/http";

export const maxDuration = 60;

const RefreshRequestSchema = z.object({
  topic: z.enum(["platform-fee", "logistics"]),
  platform: PlatformSchema,
  category: z.string().min(1),
});

/** Chạy agent cập nhật phí cho một sàn + ngành. Chỉ admin gọi được. */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const target = RefreshRequestSchema.parse(await request.json());
    return Response.json({ proposals: await researchFees(target) });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Body phải là JSON" }, { status: 400 });
    }
    return errorResponse(error);
  }
}
