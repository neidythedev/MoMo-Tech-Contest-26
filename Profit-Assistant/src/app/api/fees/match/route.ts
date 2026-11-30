import { FeeMatchRequestSchema, matchFeeRow } from "@/lib/agents/fee-matcher";
import { pickRowWithGemini } from "@/lib/agents/fee-matcher-ai";
import { errorResponse, readJson } from "@/lib/http";
import { loadFeeCatalog } from "@/lib/fees/updates/store";

/** Có thể gọi AI 2 lần (chọn nhóm rồi chọn dòng), mỗi lần đã giới hạn thời gian. */
export const maxDuration = 60;

/** Khớp mô tả sản phẩm với dòng trong bảng phí đã duyệt. Body: { platform, query, category? }. */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = FeeMatchRequestSchema.parse(await readJson(request));
    const { rows } = await loadFeeCatalog();
    return Response.json(await matchFeeRow(body, rows, pickRowWithGemini));
  } catch (error) {
    return errorResponse(error);
  }
}
