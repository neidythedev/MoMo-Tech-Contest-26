import { z } from "zod";
import { errorResponse, readJson, requireAdmin } from "@/lib/http";
import { runFeeCheck } from "@/lib/fees/updates/service";

/** Tải và đọc PDF 47 trang có thể mất vài chục giây. */
export const maxDuration = 60;

const CheckRequestSchema = z.object({
  /** Link PDF người duyệt dán vào; bỏ trống thì kiểm tra lại file đang dùng. */
  url: z.url().optional(),
});

export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const { url } = CheckRequestSchema.parse(await readJson(request));
    return Response.json(await runFeeCheck(url));
  } catch (error) {
    return errorResponse(error);
  }
}
