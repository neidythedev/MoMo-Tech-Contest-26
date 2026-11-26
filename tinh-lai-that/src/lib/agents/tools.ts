/**
 * Công cụ (function calling) mà agent tổng hợp được gọi. Mỗi công cụ bọc một hàm
 * trong lớp tính toán; agent không bao giờ tự tính số.
 */
import { z } from "zod";
import type { FunctionDeclaration } from "@google/genai";
import { breakEvenPrice, priceForMargin, profitBreakdown, type CostInputs } from "@/lib/calc";
import { RateSchema } from "@/lib/contracts";

const MoneySchema = z.number().nonnegative();

/** Thông số chung; phí sàn KHÔNG nằm ở đây mà lấy từ bảng phí đã duyệt. */
const CostArgsSchema = z.object({
  unitCost: MoneySchema.describe("Giá vốn mỗi sản phẩm (đồng)"),
  fixedCostPerUnit: MoneySchema.describe("Chi phí cố định mỗi sản phẩm, ví dụ đóng gói (đồng)"),
  returnReserveRate: RateSchema.describe("Dự phòng hoàn hàng, phân số của giá bán"),
  taxRate: RateSchema.describe("Thuế người bán tự khai, phân số của giá bán"),
});

const toolSchemas = {
  calculate_profit: CostArgsSchema.extend({
    unitPrice: MoneySchema.describe("Giá bán mỗi sản phẩm (đồng)"),
    quantity: z.number().int().positive().describe("Số lượng"),
  }),
  break_even_price: CostArgsSchema,
  price_for_margin: CostArgsSchema.extend({
    targetMargin: z.number().min(0).max(0.9).describe("Biên lãi ròng mục tiêu, ví dụ 0.1"),
  }),
  simulate_prices: CostArgsSchema.extend({
    unitPrices: z.array(MoneySchema).min(1).max(5).describe("Các mức giá cần so sánh"),
    quantity: z.number().int().positive(),
  }),
} as const;

export type ToolName = keyof typeof toolSchemas;

const descriptions: Record<ToolName, string> = {
  calculate_profit: "Tính lãi ròng, biên lãi và tổng lãi cho một mức giá bán.",
  break_even_price: "Tính giá bán thấp nhất để không lỗ.",
  price_for_margin: "Tính giá bán cần thiết để đạt một biên lãi ròng mục tiêu.",
  simulate_prices: "So sánh lãi ròng giữa nhiều mức giá bán.",
};

export const toolDeclarations: FunctionDeclaration[] = (
  Object.keys(toolSchemas) as ToolName[]
).map((name) => ({
  name,
  description: descriptions[name],
  parametersJsonSchema: z.toJSONSchema(toolSchemas[name]),
}));

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(toolSchemas, name);
}

/**
 * Chạy một công cụ với tham số AI đưa ra. `feeRate` do server truyền vào từ bảng phí,
 * không lấy từ AI. Tham số sai sẽ ném ZodError để agent sửa lại.
 */
export function executeTool(name: ToolName, rawArgs: unknown, feeRate: number): unknown {
  const withFee = <T extends z.infer<typeof CostArgsSchema>>(args: T): CostInputs & T => ({
    ...args,
    feeRate,
  });

  switch (name) {
    case "calculate_profit": {
      const args = withFee(toolSchemas.calculate_profit.parse(rawArgs));
      return profitBreakdown(args, args.quantity);
    }
    case "break_even_price":
      return { breakEvenPrice: breakEvenPrice(withFee(toolSchemas.break_even_price.parse(rawArgs))) };
    case "price_for_margin": {
      const args = withFee(toolSchemas.price_for_margin.parse(rawArgs));
      return { targetMargin: args.targetMargin, unitPrice: priceForMargin(args, args.targetMargin) };
    }
    case "simulate_prices": {
      const args = withFee(toolSchemas.simulate_prices.parse(rawArgs));
      return args.unitPrices.map((unitPrice) =>
        profitBreakdown({ ...args, unitPrice }, args.quantity),
      );
    }
  }
}
