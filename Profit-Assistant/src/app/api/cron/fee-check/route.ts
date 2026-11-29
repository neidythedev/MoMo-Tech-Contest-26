import { connection } from "next/server";
import { errorResponse, requireCron } from "@/lib/http";
import { runFeeCheck } from "@/lib/fees/updates/service";

export const maxDuration = 60;

/**
 * Lịch hằng ngày (vercel.json): kiểm tra lại file biểu phí đang dùng.
 * File không đổi thì dừng sau bước so dấu vân tay, không tốn lượt Gemini.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    requireCron(request);
    return Response.json(await runFeeCheck());
  } catch (error) {
    return errorResponse(error);
  }
}
