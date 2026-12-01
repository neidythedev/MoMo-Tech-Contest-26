import { z } from "zod";
import { OrderCalculationInputSchema, SalesChannelSchema } from "@/lib/calc/order";

export const MAX_ORDERS_PER_SAVE = 50;
export const MAX_ORDERS_PER_OWNER = 2_000;

/** Chỉ lưu đơn Facebook: trên Shopee/TikTok người bán niêm yết giá, đơn nằm trong báo cáo của sàn. */
export const SaveOrderSchema = z.object({
  input: OrderCalculationInputSchema.refine((input) => input.platform === "facebook", "Chỉ lưu đơn Facebook."),
  productName: z.string().trim().min(1).max(120),
  /** Ngày chốt đơn; bỏ trống là bây giờ. Không nhận ngày tương lai hoặc quá một năm trước. */
  closedAt: z.iso.datetime({ offset: true }).optional(),
});
export type SaveOrder = z.infer<typeof SaveOrderSchema>;

export const SaveOrdersRequestSchema = z.object({
  orders: z.array(SaveOrderSchema).min(1).max(MAX_ORDERS_PER_SAVE),
});

export type Platform = z.infer<typeof SalesChannelSchema>;

/** Một đơn đã lưu. Số tiền là của cả đơn (đồng). */
export interface SavedOrder {
  id: number;
  /** ISO 8601. */
  closedAt: string;
  platform: Platform;
  category: string;
  productName: string;
  quantity: number;
  revenue: number;
  /** Giá vốn cả đơn. */
  cost: number;
  /** Mọi khoản trừ ngoài giá vốn: phí sàn, thanh toán, ship, quảng cáo, thuế. */
  fees: number;
  profit: number;
}
