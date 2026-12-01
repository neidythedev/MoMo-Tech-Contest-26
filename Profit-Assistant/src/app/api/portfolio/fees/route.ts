import { z } from "zod";
import { matchFeeRow } from "@/lib/agents/fee-matcher";
import { pickRowWithGemini } from "@/lib/agents/fee-matcher-ai";
import { getServerEnv } from "@/lib/env";
import { catalogRowLabel, CatalogPlatformSchema, type CatalogPlatform, type FeeCatalogRow } from "@/lib/fees/catalog";
import { errorResponse, readJson } from "@/lib/http";
import { loadFeeCatalog } from "@/lib/fees/updates/store";
import { MAX_PRODUCTS } from "@/lib/portfolio/csv";
import { lookupPlatformFees, type PlatformFees, type ProductFee } from "@/lib/portfolio/fee-lookup";

/** Có thể gọi AI cho vài món chưa khớp; mỗi lần gọi đã giới hạn thời gian. */
export const maxDuration = 60;

/** Số món tối đa nhờ AI dò ngành mỗi lần, để file lớn không dùng hết lượt Gemini. */
const MAX_AI_LOOKUPS = 24;

const RequestSchema = z.object({
  names: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_PRODUCTS),
});

/** Món từ khoá không khớp chắc chắn: nhờ AI chọn dòng phí như trang So sánh và trợ lý chat. */
async function lookupWithAi(name: string, platform: CatalogPlatform, rows: readonly FeeCatalogRow[]): Promise<ProductFee | null> {
  const match = await matchFeeRow({ platform, query: name }, rows, pickRowWithGemini);
  if (match.status === "matched") {
    return { rate: match.row.rate, label: "chinh_thuc", matchedLabel: catalogRowLabel(match.row) };
  }
  if (match.status === "ambiguous" && match.candidates.length > 0) {
    // Nhiều nhóm khác mức phí: lấy mức cao nhất để không báo lãi cao hơn thực tế.
    const highest = match.candidates.reduce((max, row) => (row.rate > max.rate ? row : max));
    return { rate: highest.rate, label: "uoc_tinh", matchedLabel: catalogRowLabel(highest) };
  }
  return null;
}

/** Phí sàn Shopee và TikTok cho từng tên món, theo bảng phí đã duyệt. */
export async function POST(request: Request): Promise<Response> {
  try {
    const { names } = RequestSchema.parse(await readJson(request));
    const { rows } = await loadFeeCatalog();
    const fees: PlatformFees[] = names.map((name) => lookupPlatformFees(name, rows));

    if (getServerEnv().GEMINI_API_KEY) {
      const pending = names
        .flatMap((name, index) =>
          CatalogPlatformSchema.options.map((platform) => ({ name, index, platform })),
        )
        .filter(({ index, platform }) => fees[index][platform].label !== "chinh_thuc")
        .slice(0, MAX_AI_LOOKUPS);
      const found = await Promise.all(
        pending.map(({ name, platform }) => lookupWithAi(name, platform, rows).catch(() => null)),
      );
      pending.forEach(({ index, platform }, i) => {
        if (found[i]) fees[index] = { ...fees[index], [platform]: found[i] };
      });
    }
    return Response.json({ fees });
  } catch (error) {
    return errorResponse(error);
  }
}
