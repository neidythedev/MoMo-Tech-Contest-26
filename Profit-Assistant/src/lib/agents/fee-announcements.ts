import "server-only";
import { generateContent } from "@/lib/ai/gemini";

/** Trang hướng dẫn người bán chính thức của Shopee (nơi đăng thông báo đổi phí). */
const ANNOUNCEMENT_HOST = "banhang.shopee.vn";
const REDIRECT_TIMEOUT_MS = 8_000;
const MAX_LINKS = 5;

export interface FeeAnnouncementSearch {
  /** Gemini tóm tắt điều tìm được (chỉ để người duyệt tham khảo). */
  summary: string;
  /** Link thông báo trên trang chính thức, lấy từ nguồn Google Search thật (không lấy link AI tự viết). */
  links: string[];
}

/**
 * Tìm thông báo đổi Phí Cố Định mới của Shopee bằng Gemini + Google Search.
 * Kết quả chỉ là gợi ý: người duyệt mở thông báo, lấy link PDF rồi dán vào để agent kiểm tra.
 */
export async function findFeeAnnouncements(currentEffectiveFrom: string): Promise<FeeAnnouncementSearch> {
  const response = await generateContent({
    contents:
      "Tìm thông báo chính thức của Shopee Việt Nam (trang banhang.shopee.vn) về thay đổi Phí Cố Định " +
      `cho người bán không thuộc Shopee Mall, áp dụng sau ngày ${currentEffectiveFrom}. ` +
      "Trả lời ngắn gọn bằng tiếng Việt: tiêu đề thông báo và ngày áp dụng. Nếu không có thông báo mới hơn thì nói rõ.",
    config: { tools: [{ googleSearch: {} }], temperature: 0 },
  });

  const chunkUrls = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
    .map((chunk) => chunk.web?.uri)
    .filter((uri): uri is string => Boolean(uri));
  const resolved = await Promise.all(chunkUrls.map(resolveRedirect));
  const links = [...new Set(resolved.filter((url): url is string => url !== null && isAnnouncementUrl(url)))];

  return { summary: response.text?.trim() ?? "", links: links.slice(0, MAX_LINKS) };
}

/** Link nguồn của Google Search là link chuyển hướng; lấy địa chỉ thật mà không tải trang. */
async function resolveRedirect(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(REDIRECT_TIMEOUT_MS) });
    return response.headers.get("location") ?? url;
  } catch {
    return null;
  }
}

function isAnnouncementUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === ANNOUNCEMENT_HOST;
  } catch {
    return false;
  }
}
