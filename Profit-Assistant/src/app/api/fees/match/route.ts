import { FeeMatchRequestSchema, matchFeeRow } from "@/lib/agents/fee-matcher";
import { pickRowWithGemini } from "@/lib/agents/fee-matcher-ai";
import { errorResponse } from "@/lib/http";

/** Có thể gọi AI 2 lần (chọn nhóm rồi chọn dòng), mỗi lần đã giới hạn thời gian. */
export const maxDuration = 60;

/** Match a product description to a fee catalog row. Body: { platform, query, category? }. */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = FeeMatchRequestSchema.parse(await request.json());
    return Response.json(await matchFeeRow(body, pickRowWithGemini));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Body phải là JSON" }, { status: 400 });
    }
    return errorResponse(error);
  }
}
