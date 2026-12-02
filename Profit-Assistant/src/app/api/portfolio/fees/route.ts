import { z } from "zod";
import { matchFeeRow } from "@/lib/agents/fee-matcher";
import { pickRowWithGemini } from "@/lib/agents/fee-matcher-ai";
import { getServerEnv } from "@/lib/env";
import { generateContent } from "@/lib/ai/gemini";
import { catalogRowLabel, CatalogCategorySchema, CatalogPlatformSchema, type CatalogCategory, type CatalogPlatform, type FeeCatalogRow } from "@/lib/fees/catalog";
import { errorResponse, readJson } from "@/lib/http";
import { BadRequestError } from "@/lib/errors";
import { loadFeeCatalog } from "@/lib/fees/updates/store";
import { MAX_PRODUCTS } from "@/lib/portfolio/csv";
import { lookupPlatformFees, type PlatformFees, type ProductFee } from "@/lib/portfolio/fee-lookup";

/** Có thể gọi AI cho vài món chưa khớp; mỗi lần gọi đã giới hạn thời gian. */
export const maxDuration = 60;

/** Số món tối đa nhờ AI dò ngành mỗi lần, để file lớn không dùng hết lượt Gemini. */
const MAX_AI_LOOKUPS = 24;

const RequestSchema = z.object({
  names: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_PRODUCTS),
  categories: z.array(CatalogCategorySchema.nullable()).min(1).max(MAX_PRODUCTS),
});

const ClassificationSchema = z.object({
  items: z.array(z.object({ index: z.number().int().min(0), category: CatalogCategorySchema.nullable() })),
});

const CATEGORY_GUIDE = "Chỉ được chọn một trong ba ngành: thoi_trang (thời trang/quần áo/phụ kiện thời trang), van_phong_pham (văn phòng phẩm/dụng cụ học tập), sac_dep (mỹ phẩm/chăm sóc sắc đẹp). Nếu sản phẩm không thuộc ba ngành hoặc không đủ thông tin, chọn null.";

async function classifyCategories(names: string[]): Promise<(CatalogCategory | null)[]> {
  const response = await generateContent({
    contents: `${CATEGORY_GUIDE}\n\nPhân loại từng sản phẩm theo đúng thứ tự. Chỉ trả JSON theo schema.\n${names.map((name, index) => `${index}: ${name}`).join("\n")}`,
    config: {
      systemInstruction: "Bạn chỉ phân loại tên sản phẩm vào đúng một trong ba ngành được cung cấp. Không suy đoán ngành ngoài danh sách; không rõ thì trả null.",
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(ClassificationSchema),
      temperature: 0,
    },
  });
  const parsed = ClassificationSchema.parse(JSON.parse(response.text ?? "null"));
  const categories: (CatalogCategory | null)[] = names.map(() => null);
  for (const item of parsed.items) if (item.index < categories.length) categories[item.index] = item.category;
  return categories;
}

/** Món từ khoá không khớp chắc chắn: nhờ AI chọn dòng phí như trang So sánh và trợ lý chat. */
async function lookupWithAi(name: string, platform: CatalogPlatform, category: CatalogCategory, rows: readonly FeeCatalogRow[]): Promise<ProductFee | null> {
  const match = await matchFeeRow({ platform, category, query: name }, rows, pickRowWithGemini);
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
    const { names, categories: suppliedCategories } = RequestSchema.parse(await readJson(request));
    if (names.length !== suppliedCategories.length) throw new BadRequestError("Số ngành hàng phải bằng số sản phẩm.");
    const categories = [...suppliedCategories];
    const missing = names.map((_, index) => index).filter((index) => categories[index] === null);
    if (missing.length > 0) {
      if (!getServerEnv().GEMINI_API_KEY) {
        throw new BadRequestError("Một số sản phẩm chưa có ngành hàng. Thêm cột Ngành hàng vào CSV hoặc cấu hình GEMINI_API_KEY để Gemini phân loại.");
      }
      const classified = await classifyCategories(missing.map((index) => names[index]));
      missing.forEach((index, i) => { categories[index] = classified[i]; });
      const unknown = missing.filter((index) => categories[index] === null);
      if (unknown.length > 0) {
        throw new BadRequestError(`Gemini không xếp được vào 3 ngành hiện có: ${unknown.map((index) => names[index]).join(", ")}. Hãy bổ sung ngành hàng hợp lệ trong CSV.`);
      }
    }
    const { rows } = await loadFeeCatalog();
    const fees: PlatformFees[] = names.map((name, index) => lookupPlatformFees(name, rows, categories[index] ?? undefined));

    if (getServerEnv().GEMINI_API_KEY) {
      const pending = names
        .flatMap((name, index) =>
          CatalogPlatformSchema.options.map((platform) => ({ name, index, platform })),
        )
        .filter(({ index, platform }) => fees[index][platform].label !== "chinh_thuc")
        .slice(0, MAX_AI_LOOKUPS);
      const found = await Promise.all(
        pending.map(({ name, index, platform }) => lookupWithAi(name, platform, categories[index]!, rows).catch(() => null)),
      );
      pending.forEach(({ index, platform }, i) => {
        if (found[i]) fees[index] = { ...fees[index], [platform]: found[i] };
      });
    }
    return Response.json({ fees, categories });
  } catch (error) {
    return errorResponse(error);
  }
}
