/**
 * Phân tích cả bảng hàng trên Shopee và TikTok Shop.
 *
 * Mỗi món được tính như một đơn 1 sản phẩm (bán lẻ từng món), rồi nhân số lượng, nên phí cố định
 * mỗi đơn được trừ cho từng món chứ không chia đều cho cả lô. Mọi con số đến từ công thức
 * calculateOrder; phần nhận xét chỉ diễn giải các con số đó.
 */
import { calculateOrder, type OrderCalculation } from "@/lib/calc/order";
import type { CatalogPlatform } from "@/lib/fees/catalog";
import type { ProductInput } from "./csv";
import type { PlatformFees } from "./fee-lookup";

export const PLATFORMS: readonly CatalogPlatform[] = ["shopee", "tiktok"];
export const PLATFORM_NAMES: Record<CatalogPlatform, string> = { shopee: "Shopee", tiktok: "TikTok Shop" };

export interface Assumptions {
  /** Phí thanh toán (tỉ lệ trên doanh thu). */
  transactionRate: number;
  /** Phí cố định mỗi đơn (đồng). */
  orderFee: number;
  /** Thuế sàn khấu trừ. */
  taxRate: number;
  /** Quảng cáo/affiliate (tỉ lệ trên doanh thu). */
  adRate: number;
  /** Ship shop bù mỗi đơn (đồng). */
  shopShipping: number;
  /** Lãi mong muốn khi file không ghi. */
  targetMargin: number;
}

/** Cùng mặc định với máy tính lãi (calculator.tsx). */
export const DEFAULT_ASSUMPTIONS: Assumptions = {
  transactionRate: 0.06,
  orderFee: 3_000,
  taxRate: 0.015,
  adRate: 0,
  shopShipping: 0,
  targetMargin: 0.2,
};

/** Doanh thu một món đi về đâu (đồng). Cộng lại bằng giá bán. */
export interface MoneyBreakdown {
  cost: number;
  platformFee: number;
  paymentFee: number;
  fixedFee: number;
  voucherXtra: number;
  piShip: number;
  tax: number;
  advertising: number;
  shippingAndCod: number;
  profit: number;
}
export const BREAKDOWN_KEYS = ["cost", "platformFee", "paymentFee", "fixedFee", "voucherXtra", "piShip", "tax", "advertising", "shippingAndCod", "profit"] as const;
export const BREAKDOWN_LABELS: Record<keyof MoneyBreakdown, string> = {
  cost: "Giá vốn",
  platformFee: "Phí sàn theo ngành",
  paymentFee: "Phí thanh toán",
  fixedFee: "Phí cố định mỗi đơn",
  voucherXtra: "Voucher Xtra",
  piShip: "PiShip",
  tax: "Thuế sàn khấu trừ",
  advertising: "Quảng cáo / affiliate",
  shippingAndCod: "Ship shop chịu và COD",
  profit: "Lãi ròng",
};

export interface PlatformResult {
  /** Giá bán một món: giá trong file, hoặc giá app tính để đạt lãi mong muốn. */
  price: number;
  unitProfit: number;
  margin: number;
  totalProfit: number;
  revenue: number;
  breakEvenPrice: number | null;
  /** Giá cần bán để đạt lãi mong muốn. */
  targetPrice: number | null;
  meetsTarget: boolean;
  unit: MoneyBreakdown;
}

export interface ProductResult {
  input: ProductInput;
  targetMargin: number;
  priceSource: "file" | "target";
  fees: PlatformFees;
  results: Record<CatalogPlatform, PlatformResult | null>;
  /** Sàn lãi tổng cao hơn; null khi không sàn nào tính được. */
  best: CatalogPlatform | null;
  /**
   * Có giá trong file: lãi tổng hơn sàn kia (đồng, ≥ 0).
   * Chưa có giá: giá bán mỗi món rẻ hơn sàn kia mà vẫn đạt lãi mong muốn (đồng, ≥ 0).
   */
  bestAdvantage: number;
}

export interface PlatformTotals {
  revenue: number;
  profit: number;
  margin: number;
  breakdown: MoneyBreakdown;
  lossCount: number;
}

export type InsightTone = "good" | "warning" | "info";
export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  detail: string;
}

export interface PortfolioAnalysis {
  products: ProductResult[];
  capital: number;
  units: number;
  totals: Record<CatalogPlatform, PlatformTotals>;
  /** Bán mỗi món ở sàn lãi hơn. */
  bestMix: { revenue: number; profit: number; margin: number };
  insights: Insight[];
}

const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")}đ`;
const percent = (value: number) => `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const emptyBreakdown = (): MoneyBreakdown => ({ cost: 0, platformFee: 0, paymentFee: 0, fixedFee: 0, voucherXtra: 0, piShip: 0, tax: 0, advertising: 0, shippingAndCod: 0, profit: 0 });

function toBreakdown(calculation: OrderCalculation): MoneyBreakdown {
  const amount = (label: string) => calculation.deductions.find((line) => line.label === label)?.amount ?? 0;
  return {
    cost: amount("Giá vốn"),
    platformFee: amount("Phí sàn theo ngành"),
    paymentFee: amount("Phí thanh toán"),
    fixedFee: amount("Phí cố định theo đơn"),
    voucherXtra: amount("Voucher Xtra"),
    piShip: amount("PiShip"),
    tax: amount("Thuế sàn khấu trừ"),
    advertising: amount("Quảng cáo"),
    shippingAndCod: amount("Ship shop chịu và COD"),
    profit: calculation.totalProfit,
  };
}

function analyzeOnPlatform(
  product: ProductInput,
  platform: CatalogPlatform,
  feeRate: number,
  targetMargin: number,
  assumptions: Assumptions,
): PlatformResult | null {
  const base = {
    platform,
    category: "khac" as const,
    customerOffer: 0,
    unitCost: product.cost,
    quantity: 1,
    shopDiscount: 0,
    platformFeeRate: feeRate,
    transactionRate: assumptions.transactionRate,
    taxRate: assumptions.taxRate,
    orderFee: assumptions.orderFee,
    customerShipping: 0,
    shopShipping: assumptions.shopShipping,
    codFee: 0,
    adRate: assumptions.adRate,
    adPerOrder: 0,
    voucherXtra: false,
    piShip: false,
    targetMargin,
  };
  const targetPrice = calculateOrder({ ...base, unitPrice: Math.max(product.cost, 1) }).targetPrice;
  const price = product.price ?? targetPrice;
  if (price === null) return null;

  const calculation = calculateOrder({ ...base, unitPrice: price });
  return {
    price,
    unitProfit: calculation.unitProfit,
    margin: calculation.margin,
    totalProfit: calculation.unitProfit * product.quantity,
    revenue: price * product.quantity,
    breakEvenPrice: calculation.breakEvenPrice,
    targetPrice,
    meetsTarget: calculation.margin >= targetMargin - 1e-9,
    unit: toBreakdown(calculation),
  };
}

function analyzeProduct(product: ProductInput, fees: PlatformFees, assumptions: Assumptions): ProductResult {
  const targetMargin = product.targetMargin ?? assumptions.targetMargin;
  const results = {
    shopee: analyzeOnPlatform(product, "shopee", fees.shopee.rate, targetMargin, assumptions),
    tiktok: analyzeOnPlatform(product, "tiktok", fees.tiktok.rate, targetMargin, assumptions),
  };
  // Không có giá bán: hai sàn cùng đạt lãi mong muốn, nên sàn tốt hơn là sàn cho phép bán rẻ hơn.
  const score = (result: PlatformResult | null) =>
    result === null ? -Infinity : product.price === null ? -result.price : result.totalProfit;
  const [first, second] = [...PLATFORMS].sort((a, b) => score(results[b]) - score(results[a]));
  const best = results[first] ? first : null;
  const bestAdvantage =
    results[first] && results[second]
      ? Math.abs(product.price === null ? results[second].price - results[first].price : results[first].totalProfit - results[second].totalProfit)
      : 0;
  return { input: product, targetMargin, priceSource: product.price === null ? "target" : "file", fees, results, best, bestAdvantage };
}

function sumTotals(products: ProductResult[], pick: (product: ProductResult) => PlatformResult | null): PlatformTotals {
  const breakdown = emptyBreakdown();
  let revenue = 0;
  let lossCount = 0;
  for (const product of products) {
    const result = pick(product);
    if (!result) continue;
    revenue += result.revenue;
    if (result.unitProfit < 0) lossCount++;
    for (const key of BREAKDOWN_KEYS) breakdown[key] += result.unit[key] * product.input.quantity;
  }
  return { revenue, profit: breakdown.profit, margin: revenue > 0 ? breakdown.profit / revenue : 0, breakdown, lossCount };
}

function buildInsights(analysis: Omit<PortfolioAnalysis, "insights">): Insight[] {
  const { products, totals, bestMix, capital } = analysis;
  const insights: Insight[] = [];
  const withBest = products.filter((product) => product.best !== null);
  const bestResult = (product: ProductResult) => (product.best ? product.results[product.best] : null);

  // 1. Món đang lỗ ngay cả ở sàn tốt nhất.
  const losing = withBest.filter((product) => (bestResult(product)?.unitProfit ?? 0) < 0);
  if (losing.length > 0) {
    const worst = [...losing].sort((a, b) => bestResult(a)!.totalProfit - bestResult(b)!.totalProfit);
    insights.push({
      id: "loss",
      tone: "warning",
      title: `${losing.length} món đang lỗ trên cả hai sàn`,
      detail: worst
        .slice(0, 3)
        .map((product) => {
          const result = bestResult(product)!;
          return `${product.input.name}: lỗ ${money(-result.unitProfit)}/món, cần bán ít nhất ${money(result.breakEvenPrice ?? 0)} để hoà vốn`;
        })
        .join("; ") + ".",
    });
  }

  // 2. Bán đúng sàn cho từng món.
  const priced = withBest.filter((product) => product.priceSource === "file");
  const shopeeWins = priced.filter((product) => product.best === "shopee" && product.bestAdvantage > 0);
  const tiktokWins = priced.filter((product) => product.best === "tiktok" && product.bestAdvantage > 0);
  const singleBest = totals.shopee.profit >= totals.tiktok.profit ? "shopee" : "tiktok";
  const uplift = bestMix.profit - totals[singleBest].profit;
  const other = singleBest === "shopee" ? tiktokWins : shopeeWins;
  // Chênh dưới 1% tổng lãi thì không đáng tách sàn.
  if (uplift > Math.abs(totals[singleBest].profit) * 0.01 && other.length > 0) {
    const top = [...other].sort((a, b) => b.bestAdvantage - a.bestAdvantage)[0];
    insights.push({
      id: "mix",
      tone: "good",
      title: `Chia sàn theo từng món: thêm ${money(uplift)} lãi`,
      detail: `Nếu bán hết trên ${PLATFORM_NAMES[singleBest]}, tổng lãi là ${money(totals[singleBest].profit)}. Chuyển ${other.length} món sang ${PLATFORM_NAMES[singleBest === "shopee" ? "tiktok" : "shopee"]} (nhiều nhất là ${top.input.name}, +${money(top.bestAdvantage)}) thì tổng lãi lên ${money(bestMix.profit)}.`,
    });
  } else if (withBest.length > 0) {
    insights.push({
      id: "mix",
      tone: "info",
      title: `Bán cả lô trên ${PLATFORM_NAMES[singleBest]} là lãi nhất`,
      detail: `Bán toàn bộ trên ${PLATFORM_NAMES[singleBest]} cho tổng lãi ${money(totals[singleBest].profit)}, hơn ${PLATFORM_NAMES[singleBest === "shopee" ? "tiktok" : "shopee"]} ${money(totals[singleBest].profit - totals[singleBest === "shopee" ? "tiktok" : "shopee"].profit)}.`,
    });
  }

  // 3. Sàn lấy bao nhiêu trên mỗi 100.000đ doanh thu.
  const take = (platform: CatalogPlatform) => {
    const b = totals[platform].breakdown;
    return b.platformFee + b.paymentFee + b.fixedFee + b.tax;
  };
  const shopeeShare = totals.shopee.revenue > 0 ? take("shopee") / totals.shopee.revenue : 0;
  const tiktokShare = totals.tiktok.revenue > 0 ? take("tiktok") / totals.tiktok.revenue : 0;
  if (totals.shopee.revenue > 0 || totals.tiktok.revenue > 0) {
    insights.push({
      id: "take",
      tone: "info",
      title: `Phí và thuế sàn lấy ${percent(Math.max(shopeeShare, tiktokShare))} doanh thu`,
      detail: `Cứ 100.000đ doanh thu, Shopee giữ lại ${money(shopeeShare * 100_000)}, TikTok Shop giữ lại ${money(tiktokShare * 100_000)} (phí ngành, thanh toán, phí mỗi đơn và thuế). Cả lô hàng: ${money(take("shopee"))} trên Shopee, ${money(take("tiktok"))} trên TikTok Shop.`,
    });
  }

  // 4. Chưa đạt lãi mong muốn (chỉ món có giá trong file và chưa lỗ).
  const belowTarget = withBest.filter((product) => {
    const result = bestResult(product);
    return product.priceSource === "file" && result && result.unitProfit >= 0 && !result.meetsTarget && result.targetPrice;
  });
  if (belowTarget.length > 0) {
    insights.push({
      id: "target",
      tone: "warning",
      title: `${belowTarget.length} món chưa đạt lãi mong muốn`,
      detail: belowTarget
        .slice(0, 3)
        .map((product) => {
          const result = bestResult(product)!;
          const increase = (result.targetPrice! - result.price) / result.price;
          return `${product.input.name}: đang lãi ${percent(result.margin)}, muốn ${percent(product.targetMargin)} thì bán ${money(result.targetPrice!)} (tăng ${percent(increase)})`;
        })
        .join("; ") + ".",
    });
  }

  // 5. Lãi tập trung vào ít món.
  const profitable = withBest
    .map((product) => ({ product, profit: bestResult(product)!.totalProfit }))
    .filter((item) => item.profit > 0)
    .sort((a, b) => b.profit - a.profit);
  const positiveProfit = profitable.reduce((sum, item) => sum + item.profit, 0);
  if (profitable.length >= 3 && positiveProfit > 0) {
    let running = 0;
    let count = 0;
    while (running < positiveProfit * 0.8) running += profitable[count++].profit;
    insights.push({
      id: "pareto",
      tone: "info",
      title: `${count}/${products.length} món tạo ra ${percent(running / positiveProfit)} tiền lãi`,
      detail: `Tập trung hàng và quảng cáo vào ${profitable
        .slice(0, count)
        .map((item) => item.product.input.name)
        .join(", ")}. Các món còn lại góp ít lãi, nên xem lại giá hoặc lượng nhập.`,
    });
  }

  // 6. Vốn quay vòng.
  if (capital > 0 && profitable.length > 0) {
    const byReturn = withBest
      .filter((product) => product.input.cost > 0)
      .map((product) => ({ product, roi: bestResult(product)!.unitProfit / product.input.cost }))
      .sort((a, b) => b.roi - a.roi);
    const top = byReturn[0];
    insights.push({
      id: "roi",
      tone: "good",
      title: `Bỏ ${money(capital)} vốn, lãi ${money(bestMix.profit)} (${percent(bestMix.profit / capital)})`,
      detail: top
        ? `Vốn sinh lãi tốt nhất ở ${top.product.input.name}: mỗi 100.000đ vốn lãi ${money(top.roi * 100_000)} khi bán ở ${PLATFORM_NAMES[top.product.best!]}.`
        : "",
    });
  }

  // 7. Phí chưa chắc chắn.
  const uncertain = products.filter((product) => PLATFORMS.some((platform) => product.fees[platform].label !== "chinh_thuc"));
  if (uncertain.length > 0) {
    insights.push({
      id: "fees",
      tone: "info",
      title: `${uncertain.length} món dùng phí sàn ước tính`,
      detail: `Tên món chưa khớp đúng một ngành trong bảng phí chính thức (${uncertain
        .slice(0, 3)
        .map((product) => product.input.name)
        .join(", ")}${uncertain.length > 3 ? "..." : ""}). Kiểm tra ngành trên trang người bán để có phí chính xác.`,
    });
  }
  return insights;
}

/** `fees[i]` là phí của `products[i]`. */
export function analyzePortfolio(
  products: readonly ProductInput[],
  fees: readonly PlatformFees[],
  assumptions: Assumptions = DEFAULT_ASSUMPTIONS,
): PortfolioAnalysis {
  if (products.length !== fees.length) throw new Error("Số dòng phí phải bằng số món hàng.");
  const results = products.map((product, index) => analyzeProduct(product, fees[index], assumptions));
  const totals = {
    shopee: sumTotals(results, (product) => product.results.shopee),
    tiktok: sumTotals(results, (product) => product.results.tiktok),
  };
  const mix = sumTotals(results, (product) => (product.best ? product.results[product.best] : null));
  const base = {
    products: results,
    capital: products.reduce((sum, product) => sum + product.cost * product.quantity, 0),
    units: products.reduce((sum, product) => sum + product.quantity, 0),
    totals,
    bestMix: { revenue: mix.revenue, profit: mix.profit, margin: mix.margin },
  };
  return { ...base, insights: buildInsights(base) };
}

/** Ghi rõ dòng phí đã dùng và mức chắc chắn, để người bán biết dòng nào cần kiểm tra. */
function feeSourceText(fee: PlatformFees[CatalogPlatform]): string {
  if (fee.label === "mac_dinh" || !fee.matchedLabel) return "Chưa khớp ngành, dùng phí mặc định";
  return fee.label === "uoc_tinh" ? `Ước tính: ${fee.matchedLabel}` : fee.matchedLabel;
}

/** File CSV kết quả: mỗi món một dòng, lãi trên cả hai sàn và sàn nên bán. */
export function resultCsvRows(analysis: PortfolioAnalysis): (string | number | null)[][] {
  const header = [
    "Tên món hàng",
    "Ngành hàng",
    "Giá nhập",
    "Số lượng",
    "Lãi mong muốn",
    "Giá bán Shopee",
    "Phí sàn Shopee",
    "Lãi/món Shopee",
    "Tổng lãi Shopee",
    "Biên lãi Shopee",
    "Giá bán TikTok",
    "Phí sàn TikTok",
    "Lãi/món TikTok",
    "Tổng lãi TikTok",
    "Biên lãi TikTok",
    "Nên bán ở",
    "Giá hoà vốn (sàn nên bán)",
    "Giá để đạt lãi mong muốn (sàn nên bán)",
    "Ngành phí Shopee",
    "Ngành phí TikTok",
  ];
  const cells = (result: PlatformResult | null, rate: number) =>
    result
      ? [Math.round(result.price), percent(rate), Math.round(result.unitProfit), Math.round(result.totalProfit), percent(result.margin)]
      : [null, percent(rate), null, null, null];
  return [
    header,
    ...analysis.products.map((product) => {
      const best = product.best ? product.results[product.best] : null;
      return [
        product.input.name,
        product.input.category === "thoi_trang" ? "Thời trang" : product.input.category === "van_phong_pham" ? "Văn phòng phẩm" : product.input.category === "sac_dep" ? "Làm đẹp" : null,
        product.input.cost,
        product.input.quantity,
        percent(product.targetMargin),
        ...cells(product.results.shopee, product.fees.shopee.rate),
        ...cells(product.results.tiktok, product.fees.tiktok.rate),
        product.best ? PLATFORM_NAMES[product.best] : null,
        best?.breakEvenPrice ?? null,
        best?.targetPrice ?? null,
        feeSourceText(product.fees.shopee),
        feeSourceText(product.fees.tiktok),
      ];
    }),
  ];
}
