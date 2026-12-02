/** Dùng chung cho ô chat và trang phân tích: đọc CSV → hỏi phí từng món → phân tích. */
import { analyzePortfolio, DEFAULT_ASSUMPTIONS, PLATFORM_NAMES, type Assumptions, type PortfolioAnalysis } from "./analyze";
import { parseProductCsv, type ProductInput } from "./csv";
import type { PlatformFees } from "./fee-lookup";

/** Ô chat lưu file CSV vừa gửi ở đây để trang /phan-tich mở lại (chỉ trong tab hiện tại). */
export const PORTFOLIO_STORAGE_KEY = "portfolio-csv";
export interface StoredPortfolio {
  fileName: string;
  text: string;
}

export async function fetchPortfolioFees(products: readonly ProductInput[]): Promise<{ fees: PlatformFees[]; categories: NonNullable<ProductInput["category"]>[] }> {
  const response = await fetch("/api/portfolio/fees", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ names: products.map((product) => product.name), categories: products.map((product) => product.category ?? null) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Không lấy được phí sàn cho các món hàng.");
  return { fees: data.fees as PlatformFees[], categories: data.categories as NonNullable<ProductInput["category"]>[] };
}

export async function analyzeCsvText(
  text: string,
  assumptions: Assumptions = DEFAULT_ASSUMPTIONS,
): Promise<{ products: ProductInput[]; fees: PlatformFees[]; analysis: PortfolioAnalysis }> {
  const products = parseProductCsv(text);
  const { fees, categories } = await fetchPortfolioFees(products);
  products.forEach((product, index) => { product.category = categories[index]; });
  return { products, fees, analysis: analyzePortfolio(products, fees, assumptions) };
}

/** Tóm tắt số liệu để Gemini viết kế hoạch bán hàng (chỉ được dùng các con số này). */
export function analysisSummary(analysis: PortfolioAnalysis): string {
  const money = (value: number) => `${Math.round(value)} đồng`;
  return [
    `Số mặt hàng: ${analysis.products.length}; tổng số món: ${analysis.units}; vốn nhập: ${money(analysis.capital)}.`,
    ...(["shopee", "tiktok"] as const).map(
      (platform) =>
        `Bán hết trên ${PLATFORM_NAMES[platform]}: doanh thu ${money(analysis.totals[platform].revenue)}, lãi ròng ${money(analysis.totals[platform].profit)}, ${analysis.totals[platform].lossCount} món lỗ.`,
    ),
    `Bán mỗi món ở sàn tốt hơn (món có giá bán: sàn lãi hơn; món chưa có giá bán: sàn bán được rẻ hơn mà vẫn đạt lãi mong muốn): lãi ròng ${money(analysis.bestMix.profit)}. Đây là con số lãi dự kiến chính; số "bán hết trên một sàn" chỉ để so sánh.`,
    ...analysis.insights.map((insight) => `${insight.title}. ${insight.detail}`),
  ].join("\n");
}
