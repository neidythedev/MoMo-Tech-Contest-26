import { z } from "zod";

export const SalesChannelSchema = z.enum(["shopee", "tiktok", "facebook"]);
export const OrderCalculationInputSchema = z.object({
  platform: SalesChannelSchema,
  category: z.enum(["thoi_trang", "van_phong_pham", "sac_dep", "khac"]),
  unitPrice: z.number().positive().max(1_000_000_000),
  customerOffer: z.number().nonnegative().max(1_000_000_000),
  unitCost: z.number().nonnegative().max(1_000_000_000),
  quantity: z.number().int().min(1).max(10_000),
  shopDiscount: z.number().nonnegative().max(1_000_000_000),
  platformFeeRate: z.number().min(0).max(0.9),
  transactionRate: z.number().min(0).max(0.5),
  taxRate: z.number().min(0).max(0.5),
  orderFee: z.number().nonnegative().max(10_000_000),
  customerShipping: z.number().nonnegative().max(10_000_000),
  shopShipping: z.number().nonnegative().max(10_000_000),
  codFee: z.number().nonnegative().max(10_000_000),
  adRate: z.number().min(0).max(0.9),
  adPerOrder: z.number().nonnegative().max(10_000_000),
  voucherXtra: z.boolean(),
  piShip: z.boolean(),
  targetMargin: z.number().min(0).max(0.8),
});

export type OrderCalculationInput = z.infer<typeof OrderCalculationInputSchema>;

export interface OrderCalculation {
  salePricePerUnit: number;
  revenue: number;
  cost: number;
  totalDeductions: number;
  unitProfit: number;
  totalProfit: number;
  margin: number;
  breakEvenPrice: number | null;
  targetPrice: number | null;
  deductions: { label: string; amount: number }[];
}

const roundMoney = (value: number) => Math.round(value);
const ceilMoney = (value: number) => Math.ceil(value);

function calculateTargetPrice(input: OrderCalculationInput, margin: number): number | null {
  const platformConfig = getPlatformConfig(input.platform);
  const xtraRate = input.platform === "tiktok" ? 0.05 : 0.055;
  const xtraCap = 50_000;
  const fixedPerOrder =
    (platformConfig.hasPlatformFees ? input.orderFee : 0) +
    input.shopShipping +
    input.codFee +
    input.adPerOrder +
    (input.piShip && input.platform === "shopee" ? 2_700 : 0);

  const solve = (xtraIsCapped: boolean) => {
    const variableRate =
      (platformConfig.hasPlatformFees
        ? input.platformFeeRate + input.transactionRate + input.taxRate
        : 0) +
      input.adRate +
      (input.voucherXtra && platformConfig.hasXtra && !xtraIsCapped ? xtraRate : 0);
    const denominator = 1 - variableRate - margin;
    if (denominator <= 0) return null;
    const cappedVoucherCost =
      input.voucherXtra && platformConfig.hasXtra && xtraIsCapped
        ? xtraCap * input.quantity
        : 0;
    const unitAfterDiscount =
      (input.unitCost * input.quantity + fixedPerOrder + cappedVoucherCost) /
      (input.quantity * denominator);
    return ceilMoney(unitAfterDiscount + input.shopDiscount);
  };

  const uncapped = solve(false);
  if (uncapped === null) return null;
  if (input.voucherXtra && platformConfig.hasXtra && (uncapped - input.shopDiscount) * xtraRate > xtraCap) {
    return solve(true);
  }
  return uncapped;
}

function getPlatformConfig(platform: OrderCalculationInput["platform"]) {
  return {
    hasXtra: platform !== "facebook",
    hasTax: platform !== "facebook",
    hasPlatformFees: platform !== "facebook",
  };
}

export function calculateOrder(rawInput: OrderCalculationInput): OrderCalculation {
  const input = OrderCalculationInputSchema.parse(rawInput);
  if (input.platform !== "facebook" && input.shopDiscount >= input.unitPrice) {
    throw new RangeError("Khuyến mãi của shop phải thấp hơn giá niêm yết.");
  }

  const config = getPlatformConfig(input.platform);
  const salePricePerUnit = input.platform === "facebook" && input.customerOffer > 0
    ? input.customerOffer
    : input.unitPrice - input.shopDiscount;
  const revenue = salePricePerUnit * input.quantity;
  const cost = input.unitCost * input.quantity;
  const voucherRate = input.platform === "tiktok" ? 0.05 : 0.055;
  const deductions = [
    {
      label: "Phí sàn theo ngành",
      amount: config.hasPlatformFees ? roundMoney(revenue * input.platformFeeRate) : 0,
    },
    {
      label: "Phí thanh toán",
      amount: config.hasPlatformFees
        ? roundMoney(revenue * input.transactionRate)
        : 0,
    },
    { label: "Phí cố định theo đơn", amount: config.hasPlatformFees ? input.orderFee : 0 },
    {
      label: "Voucher Xtra",
      amount:
        config.hasPlatformFees && input.voucherXtra
          ? roundMoney(Math.min(salePricePerUnit * voucherRate, 50_000)) * input.quantity
          : 0,
    },
    {
      label: "PiShip",
      amount: input.platform === "shopee" && input.piShip ? 2_700 : 0,
    },
    {
      label: "Quảng cáo",
      amount: roundMoney(revenue * input.adRate) + input.adPerOrder,
    },
    { label: "Ship shop chịu và COD", amount: input.shopShipping + input.codFee },
    {
      label: "Thuế sàn khấu trừ",
      amount: config.hasTax ? roundMoney(revenue * input.taxRate) : 0,
    },
    { label: "Giá vốn", amount: cost },
  ];

  const totalDeductions = deductions.reduce((total, line) => total + line.amount, 0);
  const totalProfit = revenue - totalDeductions;
  return {
    salePricePerUnit,
    revenue,
    cost,
    totalDeductions,
    unitProfit: totalProfit / input.quantity,
    totalProfit,
    margin: revenue > 0 ? totalProfit / revenue : 0,
    breakEvenPrice: calculateTargetPrice(input, 0),
    targetPrice: calculateTargetPrice(input, input.targetMargin),
    deductions,
  };
}

/** Find the lowest whole-dong selling price that reaches a requested net profit per item. */
export function priceForUnitProfit(rawInput: OrderCalculationInput, targetUnitProfit: number): number | null {
  const input = OrderCalculationInputSchema.parse(rawInput);
  if (!Number.isFinite(targetUnitProfit) || targetUnitProfit < 0) return null;

  const profitAt = (salePrice: number) => calculateOrder({
    ...input,
    ...(input.platform === "facebook"
      ? { customerOffer: salePrice }
      : { unitPrice: salePrice + input.shopDiscount }),
  }).unitProfit;

  const maxPrice = 1_000_000_000;
  if (profitAt(maxPrice) < targetUnitProfit) return null;
  let low = 1;
  let high = maxPrice;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (profitAt(middle) >= targetUnitProfit) high = middle;
    else low = middle + 1;
  }
  return low;
}

export function getRepresentativeRate(rates: number[]): number {
  if (rates.length === 0) return 0;
  const counts = new Map<number, number>();
  for (const rate of rates) counts.set(rate, (counts.get(rate) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}
