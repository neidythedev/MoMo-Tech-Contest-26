import { findFeeAnnouncements } from "@/lib/agents/fee-announcements";
import { errorResponse, requireAdmin } from "@/lib/http";
import { requireDatabase } from "@/lib/fees/updates/service";
import { createFeeUpdateStore } from "@/lib/fees/updates/store";

export const maxDuration = 60;

/** Nhờ Gemini + Google Search tìm thông báo đổi phí mới hơn bảng đang dùng (chỉ là gợi ý). */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAdmin(request);
    const store = createFeeUpdateStore(requireDatabase());
    const source = await store.getSource("shopee");
    const effectiveFrom =
      source?.effectiveFrom ??
      (await store.getCatalog("shopee")).map((row) => row.effectiveFrom).sort().at(-1) ??
      "";
    return Response.json(await findFeeAnnouncements(effectiveFrom));
  } catch (error) {
    return errorResponse(error);
  }
}
