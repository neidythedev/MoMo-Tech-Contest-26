import "server-only";
import { z } from "zod";
import { getGemini, getGeminiModel } from "@/lib/ai/gemini";
import { catalogRowLabel } from "@/lib/fees/catalog";
import type { RowPicker } from "./fee-matcher";

const PickSchema = z.object({
  id: z.string().nullable().describe("Id of the best matching row, or null if none fits"),
});

const SYSTEM_INSTRUCTION =
  "Bạn phân loại sản phẩm vào đúng ngành hàng của sàn thương mại điện tử. " +
  "Chỉ chọn một id có trong danh sách. Không chắc chắn thì trả id = null. " +
  "Không đoán tỉ lệ phí.";

/** Gemini picks one catalog row id for the product description. It never returns a rate. */
export const pickRowWithGemini: RowPicker = async ({ query, candidates }) => {
  const list = candidates.map((row) => `${row.id}: ${catalogRowLabel(row)}`).join("\n");
  const response = await getGemini().models.generateContent({
    model: getGeminiModel(),
    contents: `Sản phẩm người bán mô tả: "${query}"\n\nDanh sách ngành hàng:\n${list}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(PickSchema),
      temperature: 0,
    },
  });
  const parsed = PickSchema.safeParse(JSON.parse(response.text ?? "null"));
  return parsed.success ? parsed.data.id : null;
};
