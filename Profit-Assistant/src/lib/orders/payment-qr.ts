/**
 * Mã QR nhận tiền MoMo của shop: kiểm tra ảnh, tạo nội dung chuyển khoản và tin nhắn mời khách trả trước.
 * Dùng chung cho trình duyệt và server.
 */

/** Chỉ nhận ảnh PNG/JPEG/WebP dạng data URL, khớp ràng buộc trong db/orders.sql. */
export const QR_IMAGE_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
/** Ảnh đã thu nhỏ trên trình duyệt thường dưới 150 KB; giới hạn để không ai đẩy file lớn vào database. */
export const MAX_QR_IMAGE_LENGTH = 400_000;
/** Cạnh dài nhất sau khi thu nhỏ: đủ nét để điện thoại quét. */
export const QR_IMAGE_MAX_SIDE = 720;

export function isValidQrImage(image: string): boolean {
  return image.length <= MAX_QR_IMAGE_LENGTH && QR_IMAGE_PATTERN.test(image);
}

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;

/** Bỏ dấu và ký tự lạ: nhiều app ngân hàng/ví cắt hoặc đổi chữ có dấu trong nội dung chuyển khoản. */
function toAscii(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, (char) => (char === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nội dung chuyển khoản để shop đối chiếu đơn: "DH 3011 1435 Ao khoac nu", tối đa 40 ký tự. */
export function buildTransferNote(productName: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  const code = `DH ${part("day")}${part("month")} ${part("hour")}${part("minute")}`;
  return `${code} ${toAscii(productName)}`.slice(0, 40).trim();
}

/** Tin nhắn shop gửi khách kèm ảnh QR. */
export function buildPrepayMessage(amount: number, note: string): string {
  return `Dạ, chị/anh chuyển khoản trước giúp shop ${money(amount)} qua MoMo bằng mã QR shop gửi kèm, nội dung: ${note}. Shop nhận tiền là gửi hàng ngay ạ.`;
}
