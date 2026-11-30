import { connection } from "next/server";
import { errorResponse, readJson } from "@/lib/http";
import { listOrders, requireOwnerHash, saveOrders } from "@/lib/orders/store";
import { SaveOrdersRequestSchema } from "@/lib/orders/types";
import { requireDatabase } from "@/lib/fees/updates/service";

/** Đơn đã lưu của mã ẩn danh trong header x-order-key. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const ownerHash = requireOwnerHash(request);
    return Response.json({ orders: await listOrders(requireDatabase(), ownerHash) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Lưu một hoặc nhiều đơn đã chốt. Body: { orders: [{ input, productName, closedAt? }] }. */
export async function POST(request: Request): Promise<Response> {
  try {
    const ownerHash = requireOwnerHash(request);
    const { orders } = SaveOrdersRequestSchema.parse(await readJson(request));
    return Response.json({ orders: await saveOrders(requireDatabase(), ownerHash, orders) });
  } catch (error) {
    return errorResponse(error);
  }
}
