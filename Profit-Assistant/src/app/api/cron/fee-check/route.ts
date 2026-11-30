import { connection } from "next/server";
import { errorResponse, requireCron } from "@/lib/http";
import { runFeeCheck } from "@/lib/fees/updates/service";

export const maxDuration = 60;

/**
 * Lịch hằng ngày (vercel.json): Shopee kiểm tra lại file đang dùng, TikTok tìm file mới nhất trên trang chính thức.
 * File không đổi thì dừng sau bước so dấu vân tay, không tốn lượt Gemini.
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    requireCron(request);
    const [shopee, tiktok] = await Promise.all([runFeeCheck("shopee"), runFeeCheck("tiktok")]);
    return Response.json({ shopee, tiktok });
  } catch (error) {
    return errorResponse(error);
  }
}
