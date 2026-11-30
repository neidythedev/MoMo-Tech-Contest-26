import { z } from "zod";
import { errorResponse, readJson } from "@/lib/http";
import { loadFeeCatalog } from "@/lib/fees/updates/store";
import { MAX_PRODUCTS } from "@/lib/portfolio/csv";
import { lookupPlatformFees } from "@/lib/portfolio/fee-lookup";

const RequestSchema = z.object({
  names: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_PRODUCTS),
});

/** Phí sàn Shopee và TikTok cho từng tên món, theo bảng phí đã duyệt. Không gọi AI. */
export async function POST(request: Request): Promise<Response> {
  try {
    const { names } = RequestSchema.parse(await readJson(request));
    const { rows } = await loadFeeCatalog();
    return Response.json({ fees: names.map((name) => lookupPlatformFees(name, rows)) });
  } catch (error) {
    return errorResponse(error);
  }
}
