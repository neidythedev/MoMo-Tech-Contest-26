/**
 * Tìm link file biểu phí mới nhất trên trang chính thức "Phí Hoa Hồng Nền Tảng" của TikTok Shop.
 * Trang trả sẵn link PDF trong HTML nên không cần trình duyệt. Chỉ nhận link có tên file "Phí suất…",
 * bỏ qua các file khác trên cùng trang (ví dụ "Chương trình hỗ trợ phí hoa hồng").
 */
export const TIKTOK_FEE_PAGE_URL = "https://seller-vn.tiktok.com/university/essay?knowledge_id=3396736626312961";

const PAGE_TIMEOUT_MS = 15_000;
const PDF_LINK = /<a\b[^>]*href="(https:\/\/[^"]+\.pdf[^"]*)"[^>]*>([\s\S]*?)<\/a>/g;

/** Link PDF biểu phí đầu tiên trong HTML, hoặc null. Hàm thuần để test được. */
export function findTiktokFeePdfLink(html: string): string | null {
  for (const [, href, body] of html.matchAll(PDF_LINK)) {
    // Trang TikTok viết tiếng Việt dạng tổ hợp (NFD), phải chuẩn hoá trước khi so chữ.
    const label = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().normalize("NFC");
    if (/Phí suất/i.test(label) && !/Chương trình/i.test(label)) return href.replaceAll("&amp;", "&");
  }
  return null;
}

export async function discoverTiktokFeePdf(): Promise<string> {
  const response = await fetch(TIKTOK_FEE_PAGE_URL, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`trang TikTok trả mã ${response.status}`);
  const link = findTiktokFeePdfLink(await response.text());
  if (!link) throw new Error("không thấy file biểu phí trên trang Phí Hoa Hồng Nền Tảng");
  return link;
}
