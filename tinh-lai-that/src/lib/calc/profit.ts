/**
 * M1 – Lớp tính toán (Bách). Hàm thuần, không gọi AI, không gọi mạng.
 *
 * Với P = giá bán, C = giá vốn, g = chi phí cố định mỗi sản phẩm,
 * f = tổng phí sàn, r = dự phòng hoàn hàng, t = thuế người bán tự khai
 * (f, r, t đều tính theo % giá bán):
 *
 *   Lãi ròng      = P − C − g − P·(f + r + t)
 *   Giá hòa vốn   = (C + g) / (1 − f − r − t)
 *   Giá cho lãi m = (C + g) / (1 − f − r − t − m)
 */

export interface CostInputs {
  unitCost: number;
  fixedCostPerUnit: number;
  feeRate: number;
  returnReserveRate: number;
  taxRate: number;
}

export interface ProfitInputs extends CostInputs {
  unitPrice: number;
}

export interface ProfitBreakdown {
  unitPrice: number;
  unitCost: number;
  fixedCostPerUnit: number;
  platformFee: number;
  returnReserve: number;
  tax: number;
  unitProfit: number;
  /** Lãi ròng / giá bán; 0 khi giá bán bằng 0. */
  margin: number;
  quantity: number;
  totalProfit: number;
}

function assertMoney(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} phải là số không âm, nhận được ${value}`);
  }
}

function assertRate(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError(`${name} phải nằm trong [0, 1), nhận được ${value}`);
  }
}

function validateCosts(input: CostInputs): void {
  assertMoney("unitCost", input.unitCost);
  assertMoney("fixedCostPerUnit", input.fixedCostPerUnit);
  assertRate("feeRate", input.feeRate);
  assertRate("returnReserveRate", input.returnReserveRate);
  assertRate("taxRate", input.taxRate);
}

/** Tổng các khoản tính theo % giá bán. */
export function variableRate(input: CostInputs): number {
  return input.feeRate + input.returnReserveRate + input.taxRate;
}

export function profitBreakdown(input: ProfitInputs, quantity = 1): ProfitBreakdown {
  validateCosts(input);
  assertMoney("unitPrice", input.unitPrice);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError(`quantity phải là số nguyên dương, nhận được ${quantity}`);
  }

  const platformFee = input.unitPrice * input.feeRate;
  const returnReserve = input.unitPrice * input.returnReserveRate;
  const tax = input.unitPrice * input.taxRate;
  const unitProfit =
    input.unitPrice - input.unitCost - input.fixedCostPerUnit - platformFee - returnReserve - tax;

  return {
    unitPrice: input.unitPrice,
    unitCost: input.unitCost,
    fixedCostPerUnit: input.fixedCostPerUnit,
    platformFee,
    returnReserve,
    tax,
    unitProfit,
    margin: input.unitPrice === 0 ? 0 : unitProfit / input.unitPrice,
    quantity,
    totalProfit: unitProfit * quantity,
  };
}

/** Giá bán để lãi ròng đạt đúng `targetMargin` (0.1 = 10% giá bán). */
export function priceForMargin(input: CostInputs, targetMargin: number): number {
  validateCosts(input);
  if (!Number.isFinite(targetMargin) || targetMargin < 0) {
    throw new RangeError(`targetMargin phải là số không âm, nhận được ${targetMargin}`);
  }
  const denominator = 1 - variableRate(input) - targetMargin;
  if (denominator <= 0) {
    throw new RangeError("Tổng phí, thuế, hoàn hàng và biên lãi mục tiêu phải nhỏ hơn 100%");
  }
  return (input.unitCost + input.fixedCostPerUnit) / denominator;
}

/** Giá bán thấp nhất để không lỗ. */
export function breakEvenPrice(input: CostInputs): number {
  return priceForMargin(input, 0);
}
