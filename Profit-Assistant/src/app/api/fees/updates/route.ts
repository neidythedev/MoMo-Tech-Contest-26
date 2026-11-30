import { connection } from "next/server";
import { getDatabase } from "@/lib/db/neon";
import { CatalogPlatformSchema } from "@/lib/fees/catalog";
import { errorResponse } from "@/lib/http";
import { getFeeUpdateStatus } from "@/lib/fees/updates/store";

/** Tình trạng cập nhật phí của một sàn (?platform=shopee|tiktok). Ai cũng xem được; duyệt mới cần quyền admin. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  try {
    const platform = CatalogPlatformSchema.parse(new URL(request.url).searchParams.get("platform") ?? "shopee");
    const sql = getDatabase();
    if (!sql) return Response.json({ configured: false });
    return Response.json({ configured: true, ...(await getFeeUpdateStatus(sql, platform)) });
  } catch (error) {
    return errorResponse(error);
  }
}
