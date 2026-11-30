import { z } from "zod";

const place = z.string().trim().min(2).max(80);

/** Một kiện hàng Facebook: gửi từ đâu, tới đâu, nặng bao nhiêu. Tên tỉnh/phường viết như trên địa chỉ. */
export const ShippingQuoteRequestSchema = z.object({
  pickProvince: place,
  pickWard: place,
  province: place,
  ward: place,
  /** Gram. */
  weightGrams: z.number().int().min(1).max(50_000),
  /** Giá trị hàng (đồng), dùng cho phí khai giá/bảo hiểm. */
  value: z.number().int().nonnegative().max(1_000_000_000).default(0),
});
export type ShippingQuoteRequest = z.infer<typeof ShippingQuoteRequestSchema>;

export interface ShippingQuote {
  /** Phí giao hàng (đồng). */
  fee: number;
  /** Phí khai giá/bảo hiểm (đồng). */
  insuranceFee: number;
  total: number;
  /** "ghtk": giá thật từ API GHTK. "estimate": giá tạm tính trong app. */
  source: "ghtk" | "estimate";
  note: string;
}
