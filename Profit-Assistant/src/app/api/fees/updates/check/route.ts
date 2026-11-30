import { z } from "zod";
import { CatalogPlatformSchema } from "@/lib/fees/catalog";
import { errorResponse, readJson, requireAdmin } from "@/lib/http";
import { runFeeCheck } from "@/lib/fees/updates/service";

/** Tải và đọc PDF vài chục trang có thể mất vài chục giây. */
export const maxDuration = 60;

const CheckRequestSchema = z.object({
  platform: CatalogPlatformSchema,
  /** Link PDF người duyệt dán vào; bỏ trống thì agent tự chọn nguồn (xem runFeeCheck). */
  url: z.url().optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const { platform, url } = CheckRequestSchema.parse(await readJson(request));
    return Response.json(await runFeeCheck(platform, url));
  } catch (error) {
    return errorResponse(error);
  }
}
