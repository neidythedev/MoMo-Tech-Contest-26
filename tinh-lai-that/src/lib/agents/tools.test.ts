import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { executeTool, isToolName, toolDeclarations } from "./tools";

const costs = { unitCost: 140_000, fixedCostPerUnit: 3_000, returnReserveRate: 0.02, taxRate: 0.015 };

describe("tools", () => {
  it("khai báo đủ 4 công cụ kèm JSON schema", () => {
    expect(toolDeclarations.map((tool) => tool.name)).toEqual([
      "calculate_profit",
      "break_even_price",
      "price_for_margin",
      "simulate_prices",
    ]);
    for (const tool of toolDeclarations) {
      expect(tool.parametersJsonSchema).toMatchObject({ type: "object" });
    }
  });

  it("dùng phí sàn do server truyền vào, không lấy từ tham số AI", () => {
    const result = executeTool(
      "calculate_profit",
      { ...costs, unitPrice: 185_000, quantity: 30, feeRate: 0 },
      0.15,
    ) as { unitProfit: number };
    expect(result.unitProfit).toBeCloseTo(7_775, 6);
  });

  it("tính giá cho biên lãi mục tiêu", () => {
    const result = executeTool("price_for_margin", { ...costs, targetMargin: 0.1 }, 0.15) as {
      unitPrice: number;
    };
    expect(result.unitPrice).toBeCloseTo(200_000, 6);
  });

  it("so sánh nhiều mức giá", () => {
    const result = executeTool(
      "simulate_prices",
      { ...costs, unitPrices: [185_000, 195_000], quantity: 1 },
      0.15,
    ) as Array<{ unitProfit: number }>;
    expect(result.map((row) => Math.round(row.unitProfit))).toEqual([7_775, 15_925]);
  });

  it("ném ZodError khi tham số sai", () => {
    expect(() => executeTool("break_even_price", { unitCost: -1 }, 0.15)).toThrow(ZodError);
  });

  it("nhận diện tên công cụ", () => {
    expect(isToolName("calculate_profit")).toBe(true);
    expect(isToolName("toString")).toBe(false);
  });
});
