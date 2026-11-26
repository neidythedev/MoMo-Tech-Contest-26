import { z } from "zod";
import { PlatformSchema, RateSchema } from "./fee";

const MoneySchema = z.number().nonnegative();

/** Yêu cầu từ giao diện: câu hỏi tự nhiên hoặc đoạn chat của khách. */
export const QuoteRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});
export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;

/** Thông số agent rút ra được; người bán sửa được tất cả trên giao diện. */
export const QuoteParamsSchema = z.object({
  platform: PlatformSchema,
  category: z.string().min(1),
  unitCost: MoneySchema,
  unitPrice: MoneySchema,
  quantity: z.number().int().positive(),
  fixedCostPerUnit: MoneySchema,
  returnReserveRate: RateSchema,
  /** Thuế do người bán tự khai; sản phẩm không tư vấn thuế. */
  taxRate: RateSchema,
});
export type QuoteParams = z.infer<typeof QuoteParamsSchema>;

export const ProfitSummarySchema = z.object({
  unitProfit: z.number(),
  margin: z.number(),
  totalProfit: z.number(),
  breakEvenPrice: z.number(),
});

export const QuoteOptionSchema = z.object({
  label: z.string().min(1),
  unitPrice: MoneySchema,
  unitProfit: z.number(),
  margin: z.number(),
  /** Tin nhắn soạn sẵn để người bán copy gửi khách. */
  message: z.string().min(1),
});
export type QuoteOption = z.infer<typeof QuoteOptionSchema>;

/** Một bước agent đã làm, hiện trên giao diện cho minh bạch. */
export const AgentStepSchema = z.object({
  kind: z.enum(["extract", "tool", "verify", "note"]),
  label: z.string().min(1),
});
export type AgentStep = z.infer<typeof AgentStepSchema>;

/** Chỗ nối 2 (Bách → Thiện): kết quả agent tổng hợp trả cho giao diện. */
export const QuoteResponseSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("needs_input"),
    /** Tên các trường trong QuoteParams còn thiếu. */
    missingFields: z.array(QuoteParamsSchema.keyof()).min(1),
    question: z.string().min(1),
    steps: z.array(AgentStepSchema),
  }),
  z.object({
    status: z.literal("ok"),
    params: QuoteParamsSchema,
    feeRate: RateSchema,
    feeUpdatedAt: z.iso.date(),
    feeSourceUrl: z.url(),
    summary: ProfitSummarySchema,
    options: z.array(QuoteOptionSchema).min(1).max(3),
    explanation: z.string().min(1),
    steps: z.array(AgentStepSchema),
  }),
]);
export type QuoteResponse = z.infer<typeof QuoteResponseSchema>;
