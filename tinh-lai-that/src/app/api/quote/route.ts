import { runQuoteAgent } from "@/lib/agents/orchestrator";
import { QuoteRequestSchema } from "@/lib/contracts";
import { errorResponse } from "@/lib/http";

/** Agent gọi AI nhiều lượt; giới hạn thực tế còn tùy gói Vercel. */
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  try {
    const body = QuoteRequestSchema.parse(await request.json());
    return Response.json(await runQuoteAgent(body));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Body phải là JSON" }, { status: 400 });
    }
    return errorResponse(error);
  }
}
