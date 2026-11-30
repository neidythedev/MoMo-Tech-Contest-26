/**
 * Mã ẩn danh để lưu đơn không cần tài khoản: "TLT-XXXX-XXXX-XXXX-XXXX-XXXX".
 * 20 ký tự Crockford base32 = 100 bit ngẫu nhiên, đủ để không đoán được.
 * Ai có mã thì xem được đơn, nên mã chỉ nằm trong trình duyệt và do người bán tự chép đi.
 */

/** Crockford base32: bỏ I, L, O, U để khỏi đọc nhầm. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY_LENGTH = 20;
export const ORDER_KEY_PATTERN = /^TLT(-[0-9A-HJKMNP-TV-Z]{4}){5}$/;
/** localStorage giữ mã trong trình duyệt của người bán. */
export const ORDER_KEY_STORAGE = "tinh-lai-that-order-key";
/** Header gửi mã lên API. */
export const ORDER_KEY_HEADER = "x-order-key";

export function generateOrderKey(randomBytes: (size: number) => Uint8Array = (size) => crypto.getRandomValues(new Uint8Array(size))): string {
  // 32 ký tự là luỹ thừa của 2, lấy 5 bit thấp của mỗi byte nên không lệch phân phối.
  const body = [...randomBytes(BODY_LENGTH)].map((byte) => ALPHABET[byte & 31]).join("");
  return formatBody(body);
}

function formatBody(body: string): string {
  return `TLT-${body.match(/.{4}/g)!.join("-")}`;
}

/** Chuẩn hoá mã người bán gõ lại: chữ thường, thiếu gạch, O/I/L gõ nhầm. Sai thì trả null. */
export function normalizeOrderKey(input: string): string | null {
  const compact = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/^TLT/, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (compact.length !== BODY_LENGTH || [...compact].some((char) => !ALPHABET.includes(char))) return null;
  return formatBody(compact);
}
