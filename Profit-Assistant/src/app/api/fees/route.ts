import { NextResponse, connection } from "next/server";
import { getFeeRows } from "@/lib/fees/repository";
import { loadFeeCatalog } from "@/lib/fees/updates/store";
import { getServerEnv } from "@/lib/env";

export async function GET() {
  // Đọc lúc có request: bảng phí đã duyệt có thể đổi bất cứ lúc nào.
  await connection();
  const env = getServerEnv();
  const [feeData, catalog] = await Promise.all([getFeeRows(), loadFeeCatalog()]);

  return NextResponse.json({
    catalog: catalog.rows,
    /** "database": bảng đã duyệt trong Neon; "bundled": bản đóng gói sẵn trong code. */
    catalogStorage: catalog.storage,
    industryRates: feeData.storage === "supabase" ? feeData.rows : [],
    storage: feeData.storage,
    aiAvailable: Boolean(env.GEMINI_API_KEY),
  });
}
