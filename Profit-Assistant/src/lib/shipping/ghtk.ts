import { z } from "zod";
import type { ShippingQuote, ShippingQuoteRequest } from "./types";

/** API tính phí GHTK: https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/ */
export const GHTK_FEE_URL = "https://services.giaohangtietkiem.vn/services/shipment/fee";
const TIMEOUT_MS = 10_000;

/**
 * Theo phản hồi thật (30/11/2026): `fee` là tổng đã gồm phụ phí (extFees) và phí khai giá,
 * `ship_fee_only` là cước gốc. Trường `delivery` trả false cả với địa chỉ hợp lệ nên không dùng.
 */
const GhtkFeeResponseSchema = z.looseObject({
  success: z.boolean(),
  message: z.string().optional(),
  fee: z
    .looseObject({
      fee: z.number().nonnegative(),
      ship_fee_only: z.number().nonnegative().optional(),
      insurance_fee: z.number().nonnegative().optional(),
    })
    .nullable()
    .optional(),
});

export interface GhtkCredentials {
  token: string;
  /** Header X-Client-Source (mã shop). Thử thật thì GHTK không bắt buộc. */
  clientSource?: string;
}

/** GHTK trả lời rõ ràng là không tính được (sai địa chỉ...). Không nên thay bằng giá tạm tính. */
export class GhtkRejectedError extends Error {}

export async function fetchGhtkQuote(
  request: ShippingQuoteRequest,
  credentials: GhtkCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<ShippingQuote> {
  const query = new URLSearchParams({
    pick_province: request.pickProvince,
    pick_ward: request.pickWard,
    province: request.province,
    ward: request.ward,
    weight: String(request.weightGrams),
    value: String(request.value),
    transport: "road",
  });
  const headers: Record<string, string> = { Token: credentials.token };
  if (credentials.clientSource) headers["X-Client-Source"] = credentials.clientSource;

  const response = await fetchImpl(`${GHTK_FEE_URL}?${query}`, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401 || response.status === 403) throw new Error("token GHTK không hợp lệ hoặc hết hạn");
  if (!response.ok) throw new Error(`GHTK trả mã ${response.status}`);

  const data = GhtkFeeResponseSchema.parse(await response.json());
  if (!data.success || !data.fee) {
    throw new GhtkRejectedError(data.message || "GHTK không tính được phí: kiểm tra lại tên tỉnh và phường/xã.");
  }

  const total = data.fee.fee;
  const insuranceFee = data.fee.insurance_fee ?? 0;
  const fee = data.fee.ship_fee_only ?? total - insuranceFee;
  return {
    fee,
    surchargeFee: Math.max(0, total - fee - insuranceFee),
    insuranceFee,
    total,
    source: "ghtk",
    note: "Giá từ API Giao Hàng Tiết Kiệm, đi đường bộ.",
  };
}
