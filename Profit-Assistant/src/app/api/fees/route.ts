import { NextResponse } from "next/server";
import feeCatalog from "@/lib/fees/fee-catalog.json";
import { getFeeRows } from "@/lib/fees/repository";
import { getServerEnv } from "@/lib/env";

export async function GET() {
  const env = getServerEnv();
  const feeData = await getFeeRows();

  return NextResponse.json({
    catalog: feeCatalog,
    industryRates: feeData.storage === "supabase" ? feeData.rows : [],
    storage: feeData.storage,
    aiAvailable: Boolean(env.GEMINI_API_KEY),
  });
}
