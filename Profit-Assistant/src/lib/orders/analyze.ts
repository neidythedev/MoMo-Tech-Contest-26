/** Phân tích lịch sử đơn đã chốt: tổng, theo ngày, theo sàn, theo món, và nhận xét bằng số liệu. */
import type { InsightTone } from "@/lib/portfolio/analyze";
import type { Platform, SavedOrder } from "./types";

export const ORDER_PLATFORM_NAMES: Record<Platform, string> = { shopee: "Shopee", tiktok: "TikTok Shop", facebook: "Facebook" };
const TIME_ZONE = "Asia/Ho_Chi_Minh";
const DAY_MS = 24 * 60 * 60 * 1000;
export const HISTORY_DAYS = 30;

export interface Totals {
  orders: number;
  units: number;
  revenue: number;
  cost: number;
  fees: number;
  profit: number;
  margin: number;
}
export interface DayTotal {
  /** YYYY-MM-DD theo giờ Việt Nam. */
  date: string;
  orders: number;
  profit: number;
  revenue: number;
}
export interface GroupTotal extends Totals {
  key: string;
  label: string;
}
export interface HistoryInsight {
  id: string;
  tone: InsightTone;
  title: string;
  detail: string;
}
export interface OrderHistory {
  totals: Totals;
  days: DayTotal[];
  platforms: GroupTotal[];
  products: GroupTotal[];
  lossOrders: SavedOrder[];
  insights: HistoryInsight[];
}

const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")}đ`;
const percent = (value: number) => `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

/** Ngày theo giờ Việt Nam, để đơn chốt lúc 23h không rơi sang ngày hôm sau. */
export const vnDate = (time: number | string) => new Date(time).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });

function sum(orders: readonly SavedOrder[]): Totals {
  const totals = orders.reduce(
    (acc, order) => ({
      orders: acc.orders + 1,
      units: acc.units + order.quantity,
      revenue: acc.revenue + order.revenue,
      cost: acc.cost + order.cost,
      fees: acc.fees + order.fees,
      profit: acc.profit + order.profit,
    }),
    { orders: 0, units: 0, revenue: 0, cost: 0, fees: 0, profit: 0 },
  );
  return { ...totals, margin: totals.revenue > 0 ? totals.profit / totals.revenue : 0 };
}

function groupBy(orders: readonly SavedOrder[], keyOf: (order: SavedOrder) => string, labelOf: (order: SavedOrder) => string): GroupTotal[] {
  const groups = Map.groupBy(orders, keyOf);
  return [...groups.entries()]
    .map(([key, items]) => ({ key, label: labelOf(items[0]), ...sum(items) }))
    .sort((a, b) => b.profit - a.profit);
}

export function analyzeOrders(orders: readonly SavedOrder[], now = Date.now()): OrderHistory {
  const totals = sum(orders);
  const today = vnDate(now);
  const days: DayTotal[] = Array.from({ length: HISTORY_DAYS }, (_, index) => {
    const date = vnDate(now - (HISTORY_DAYS - 1 - index) * DAY_MS);
    return { date, orders: 0, profit: 0, revenue: 0 };
  });
  const dayIndex = new Map(days.map((day, index) => [day.date, index]));
  for (const order of orders) {
    const index = dayIndex.get(vnDate(order.closedAt));
    if (index === undefined) continue;
    days[index].orders++;
    days[index].profit += order.profit;
    days[index].revenue += order.revenue;
  }

  const platforms = groupBy(orders, (order) => order.platform, (order) => ORDER_PLATFORM_NAMES[order.platform]);
  const products = groupBy(
    orders,
    (order) => order.productName.normalize("NFC").trim().toLocaleLowerCase("vi"),
    (order) => order.productName.trim(),
  );
  const lossOrders = orders.filter((order) => order.profit < 0);
  const insights: HistoryInsight[] = [];

  // 1. Xu hướng 7 ngày gần nhất so với 7 ngày trước đó.
  const lastWeek = days.slice(-7);
  const prevWeek = days.slice(-14, -7);
  const lastProfit = lastWeek.reduce((acc, day) => acc + day.profit, 0);
  const prevProfit = prevWeek.reduce((acc, day) => acc + day.profit, 0);
  const lastCount = lastWeek.reduce((acc, day) => acc + day.orders, 0);
  const prevCount = prevWeek.reduce((acc, day) => acc + day.orders, 0);
  if (lastCount > 0 && prevCount > 0 && prevProfit > 0) {
    const change = (lastProfit - prevProfit) / prevProfit;
    insights.push({
      id: "trend",
      tone: change >= 0 ? "good" : "warning",
      title: `Lãi 7 ngày qua ${change >= 0 ? "tăng" : "giảm"} ${percent(Math.abs(change))}`,
      detail: `${money(lastProfit)} từ ${lastCount} đơn, so với ${money(prevProfit)} từ ${prevCount} đơn ở 7 ngày trước đó (tính đến ${today}).`,
    });
  }

  // 2. Đơn lỗ.
  if (lossOrders.length > 0) {
    const lost = lossOrders.reduce((acc, order) => acc + order.profit, 0);
    const byProduct = groupBy(lossOrders, (order) => order.productName.toLocaleLowerCase("vi"), (order) => order.productName);
    const worst = [...byProduct].sort((a, b) => a.profit - b.profit)[0];
    insights.push({
      id: "loss",
      tone: "warning",
      title: `${lossOrders.length}/${orders.length} đơn bị lỗ, mất ${money(-lost)}`,
      detail: `Lỗ nhiều nhất ở ${worst.label} (${worst.orders} đơn, ${money(-worst.profit)}). Xem lại giá bán, giảm giá hoặc ship bù của món này.`,
    });
  }

  // 3. So sánh sàn theo biên lãi.
  const active = platforms.filter((platform) => platform.orders >= 2 && platform.revenue > 0);
  if (active.length >= 2) {
    const sorted = [...active].sort((a, b) => b.margin - a.margin);
    const [best, worst] = [sorted[0], sorted.at(-1)!];
    insights.push({
      id: "platform",
      tone: "info",
      title: `${best.label} giữ lại nhiều lãi nhất: ${percent(best.margin)} doanh thu`,
      detail: `${sorted.map((platform) => `${platform.label} ${percent(platform.margin)} (${platform.orders} đơn)`).join(", ")}. Mỗi 100.000đ bán trên ${best.label} lãi hơn ${worst.label} ${money((best.margin - worst.margin) * 100_000)}.`,
    });
  }

  // 4. Phí ăn bao nhiêu.
  if (totals.revenue > 0) {
    insights.push({
      id: "fees",
      tone: "info",
      title: `Phí và chi phí bán hàng chiếm ${percent(totals.fees / totals.revenue)} doanh thu`,
      detail: `Đã trả ${money(totals.fees)} cho ship shop bù, phí thu hộ COD và quảng cáo, so với ${money(totals.profit)} lãi ròng. Trung bình mỗi đơn lãi ${money(totals.profit / Math.max(totals.orders, 1))}.`,
    });
  }

  // 5. Món chủ lực.
  const positive = products.filter((product) => product.profit > 0);
  const positiveProfit = positive.reduce((acc, product) => acc + product.profit, 0);
  if (positive.length >= 2 && positiveProfit > 0) {
    const top = positive[0];
    insights.push({
      id: "top",
      tone: "good",
      title: `${top.label} mang về ${percent(top.profit / positiveProfit)} tiền lãi`,
      detail: `${top.orders} đơn, lãi ${money(top.profit)}, biên ${percent(top.margin)}. Giữ đủ hàng và ưu tiên quảng cáo cho món này.`,
    });
  }
  return { totals, days, platforms, products, lossOrders, insights };
}
