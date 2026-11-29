import { connection } from "next/server";
import { getDatabase } from "@/lib/db/neon";
import { errorResponse } from "@/lib/http";
import { getFeeUpdateStatus } from "@/lib/fees/updates/store";

/** Tình trạng cập nhật phí Shopee cho trang duyệt (ai cũng xem được; duyệt mới cần quyền admin). */
export async function GET(): Promise<Response> {
  await connection();
  try {
    const sql = getDatabase();
    if (!sql) return Response.json({ configured: false });
    return Response.json({ configured: true, ...(await getFeeUpdateStatus(sql, "shopee")) });
  } catch (error) {
    return errorResponse(error);
  }
}
