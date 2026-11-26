import "server-only";
import type { FeeProposal, Platform } from "@/lib/contracts";
import { NotImplementedError } from "@/lib/errors";

export type ResearchTopic = "platform-fee" | "logistics";

export interface ResearchTarget {
  topic: ResearchTopic;
  platform: Platform;
  category: string;
}

/**
 * M2 + M3 – Agent cập nhật phí (Thiện). Chạy nền từ trang admin, không chạy khi người bán hỏi.
 *
 * Luồng dự kiến:
 * 1. Gọi Gemini với công cụ Google Search (`tools: [{ googleSearch: {} }]`),
 *    hỏi phí hiện tại của `target`, yêu cầu kèm link nguồn.
 * 2. Lấy link từ grounding metadata của câu trả lời, không tin link AI tự viết.
 * 3. Chuẩn hóa về FeeProposalSchema, so với bảng `fees` để điền `currentRate`.
 * 4. Ghi vào bảng `fee_proposals` với trạng thái "pending" để Trân duyệt.
 */
export async function researchFees(target: ResearchTarget): Promise<FeeProposal[]> {
  void target;
  throw new NotImplementedError("M2/M3 – agent cập nhật phí");
}
