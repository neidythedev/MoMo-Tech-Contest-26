import { BadRequestError } from "@/lib/errors";
import { estimateShipping } from "./estimate";
import { fetchGhtkQuote, GhtkRejectedError, type GhtkCredentials } from "./ghtk";
import type { ShippingQuote, ShippingQuoteRequest } from "./types";

export interface ShippingQuoteDeps {
  /** null khi chưa đặt GHTK_API_TOKEN. */
  ghtk: GhtkCredentials | null;
  fetchGhtk?: typeof fetchGhtkQuote;
}

/**
 * Báo giá ship cho đơn Facebook.
 * - Có token GHTK: lấy giá thật. GHTK nói không giao được thì báo lỗi cho người bán, không đoán.
 * - Chưa có token, hoặc GHTK lỗi mạng/token: dùng giá tạm tính và ghi rõ lý do.
 */
export async function quoteShipping(request: ShippingQuoteRequest, deps: ShippingQuoteDeps): Promise<ShippingQuote> {
  if (!deps.ghtk) return estimateShipping(request);
  try {
    return await (deps.fetchGhtk ?? fetchGhtkQuote)(request, deps.ghtk);
  } catch (error) {
    if (error instanceof GhtkRejectedError) throw new BadRequestError(error.message);
    const estimate = estimateShipping(request);
    const reason = error instanceof Error ? error.message : String(error);
    return { ...estimate, note: `Không lấy được giá GHTK (${reason}). ${estimate.note}` };
  }
}
