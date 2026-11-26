import "server-only";
import type { QuoteRequest, QuoteResponse } from "@/lib/contracts";
import { NotImplementedError } from "@/lib/errors";

/**
 * M4 – Agent tổng hợp (Bách).
 *
 * Luồng dự kiến:
 * 1. Gọi Gemini (getGemini, getGeminiModel) để rút QuoteParams từ `request.message`.
 *    Thiếu trường nào thì trả `{ status: "needs_input" }`, không đoán.
 * 2. Lấy phí đã duyệt bằng getFeeRow(platform, category); không có thì hỏi lại.
 * 3. Vòng lặp function calling với `toolDeclarations`, chạy bằng `executeTool`
 *    và `totalFeeRate(feeRow)`. Giới hạn số lượt để không vượt thời gian request.
 * 4. Gemini viết 2–3 phương án + tin nhắn chỉ từ kết quả công cụ.
 * 5. `findUnverifiedNumbers` (M5): có số lạ thì yêu cầu viết lại, tối đa 2 lần.
 * 6. Kiểm tra kết quả bằng QuoteResponseSchema trước khi trả về.
 */
export async function runQuoteAgent(request: QuoteRequest): Promise<QuoteResponse> {
  void request;
  throw new NotImplementedError("M4 – agent tổng hợp");
}
