import { getServerEnv } from "@/lib/env";
import { errorResponse, readJson } from "@/lib/http";
import { quoteShipping } from "@/lib/shipping/quote";
import { fetchGhtkQuote } from "@/lib/shipping/ghtk";
import { ShippingQuoteRequestSchema } from "@/lib/shipping/types";

/** Báo giá ship cho đơn Facebook: GHTK nếu đã có token, không thì giá tạm tính. */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJson(request);
    const liveOnly = typeof body === "object" && body !== null && "liveOnly" in body && body.liveOnly === true;
    const shipment = ShippingQuoteRequestSchema.parse(body);
    const env = getServerEnv();
    const ghtk = env.GHTK_API_TOKEN ? { token: env.GHTK_API_TOKEN, clientSource: env.GHTK_CLIENT_SOURCE } : null;
    if (liveOnly) {
      if (!ghtk) return Response.json({ error: "Chưa cấu hình GHTK_API_TOKEN nên chưa thể báo phí ship thật." }, { status: 503 });
      try {
        return Response.json(await fetchGhtkQuote(shipment, ghtk));
      } catch (error) {
        const message = error instanceof Error ? error.message : "GHTK chưa báo được phí ship.";
        return Response.json({ error: `Không lấy được phí GHTK: ${message}. Kiểm tra lại địa chỉ và thử lại.` }, { status: 502 });
      }
    }
    return Response.json(await quoteShipping(shipment, { ghtk }));
  } catch (error) {
    return errorResponse(error);
  }
}
