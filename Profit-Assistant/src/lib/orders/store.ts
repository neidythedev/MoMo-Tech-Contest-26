import "server-only";
import { createHash } from "node:crypto";
import { calculateOrder } from "@/lib/calc/order";
import type { Sql } from "@/lib/db/neon";
import { BadRequestError, UnauthorizedError } from "@/lib/errors";
import { normalizeOrderKey, ORDER_KEY_HEADER } from "./key";
import { MAX_ORDERS_PER_OWNER, type SaveOrder, type SavedOrder } from "./types";

const YEAR_MS = 366 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Đọc mã ẩn danh từ header, trả về SHA-256 để tra database. Database không bao giờ thấy mã gốc. */
export function requireOwnerHash(request: Request): string {
  const key = normalizeOrderKey(request.headers.get(ORDER_KEY_HEADER) ?? "");
  if (!key) throw new UnauthorizedError();
  return createHash("sha256").update(key).digest("hex");
}

interface OrderRow {
  id: string;
  closed_at: Date;
  platform: SavedOrder["platform"];
  category: string;
  product_name: string;
  quantity: number;
  revenue: string;
  cost: string;
  fees: string;
  profit: string;
}

const toSavedOrder = (row: OrderRow): SavedOrder => ({
  id: Number(row.id),
  closedAt: new Date(row.closed_at).toISOString(),
  platform: row.platform,
  category: row.category,
  productName: row.product_name,
  quantity: row.quantity,
  revenue: Number(row.revenue),
  cost: Number(row.cost),
  fees: Number(row.fees),
  profit: Number(row.profit),
});

/** Số tiền tính lại trên server từ thông số đơn, không tin số trình duyệt gửi lên. */
export function summarizeOrder(order: SaveOrder) {
  let calculation;
  try {
    calculation = calculateOrder(order.input);
  } catch (error) {
    throw new BadRequestError(error instanceof Error ? error.message : "Thông số đơn không hợp lệ.");
  }
  return {
    revenue: Math.round(calculation.revenue),
    cost: Math.round(calculation.cost),
    fees: Math.round(calculation.totalDeductions - calculation.cost),
    profit: Math.round(calculation.totalProfit),
  };
}

function checkClosedAt(closedAt: string | undefined, now: number): Date {
  if (!closedAt) return new Date(now);
  const time = Date.parse(closedAt);
  if (time > now + CLOCK_SKEW_MS || time < now - YEAR_MS) {
    throw new BadRequestError("Ngày chốt đơn phải trong vòng một năm trở lại.");
  }
  return new Date(time);
}

export async function saveOrders(sql: Sql, ownerHash: string, orders: readonly SaveOrder[], now = Date.now()): Promise<SavedOrder[]> {
  const rows = orders.map((order) => ({ order, closedAt: checkClosedAt(order.closedAt, now), ...summarizeOrder(order) }));
  const [{ count }] = (await sql`select count(*)::int as count from saved_orders where owner_hash = ${ownerHash}`) as { count: number }[];
  if (count + rows.length > MAX_ORDERS_PER_OWNER) {
    throw new BadRequestError(`Mỗi mã lưu tối đa ${MAX_ORDERS_PER_OWNER} đơn. Xoá bớt đơn cũ trước.`);
  }
  const inserted = await sql.transaction((txn) =>
    rows.map(
      (row) => txn`insert into saved_orders (owner_hash, closed_at, platform, category, product_name, quantity,
          revenue, cost, fees, profit, input)
        values (${ownerHash}, ${row.closedAt.toISOString()}, ${row.order.input.platform}, ${row.order.input.category},
          ${row.order.productName}, ${row.order.input.quantity}, ${row.revenue}, ${row.cost}, ${row.fees}, ${row.profit},
          ${JSON.stringify(row.order.input)})
        returning id, closed_at, platform, category, product_name, quantity, revenue, cost, fees, profit`,
    ),
  );
  return (inserted as OrderRow[][]).map(([row]) => toSavedOrder(row));
}

export async function listOrders(sql: Sql, ownerHash: string): Promise<SavedOrder[]> {
  const rows = await sql`select id, closed_at, platform, category, product_name, quantity, revenue, cost, fees, profit
    from saved_orders where owner_hash = ${ownerHash} order by closed_at desc limit ${MAX_ORDERS_PER_OWNER}`;
  return (rows as OrderRow[]).map(toSavedOrder);
}

/** Chỉ xoá được đơn của chính mã đó. */
export async function deleteOrder(sql: Sql, ownerHash: string, id: number): Promise<boolean> {
  const rows = await sql`delete from saved_orders where id = ${id} and owner_hash = ${ownerHash} returning id`;
  return rows.length > 0;
}
