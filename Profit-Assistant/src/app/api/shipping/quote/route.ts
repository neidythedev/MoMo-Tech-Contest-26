import { getServerEnv } from "@/lib/env";
import { errorResponse, readJson } from "@/lib/http";
import { quoteShipping } from "@/lib/shipping/quote";
import { ShippingQuoteRequestSchema } from "@/lib/shipping/types";

/** Báo giá ship cho đơn Facebook: GHTK nếu đã có token, không thì giá tạm tính. */
export async function POST(request: Request): Promise<Response> {
  try {
    const shipment = ShippingQuoteRequestSchema.parse(await readJson(request));
    const env = getServerEnv();
    const ghtk = env.GHTK_API_TOKEN ? { token: env.GHTK_API_TOKEN, clientSource: env.GHTK_CLIENT_SOURCE } : null;
    return Response.json(await quoteShipping(shipment, { ghtk }));
  } catch (error) {
    return errorResponse(error);
  }
}
