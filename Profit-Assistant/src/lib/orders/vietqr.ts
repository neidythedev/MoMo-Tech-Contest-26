/**
 * Mã QR chuyển khoản theo chuẩn VietQR (EMVCo, NAPAS). Mã nhận tiền mới của MoMo cũng theo chuẩn này
 * (logo VietQR / napas247), nên app đọc mã tĩnh của shop rồi tạo mã riêng cho từng đơn, có sẵn số tiền.
 *
 * Cấu trúc: chuỗi các trường "mã 2 số + độ dài 2 số + giá trị". Trường dùng ở đây:
 * 01 = 11 (mã tĩnh) / 12 (mã có số tiền), 38 = tài khoản nhận (GUID NAPAS A000000727),
 * 54 = số tiền (đồng), 62 = thông tin thêm (08 = nội dung chuyển khoản), 63 = mã kiểm tra CRC-16.
 */

export const NAPAS_GUID = "A000000727";
/** Nội dung trong trường 62/08: các app ngân hàng/ví thường hiển thị tối đa 25 ký tự. */
export const MAX_NOTE_LENGTH = 25;
export const MAX_PAYLOAD_LENGTH = 512;

type Field = { tag: string; value: string };

export function parseFields(payload: string): Field[] | null {
  const fields: Field[] = [];
  let index = 0;
  while (index < payload.length) {
    const tag = payload.slice(index, index + 2);
    const length = Number(payload.slice(index + 2, index + 4));
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(payload.slice(index + 2, index + 4))) return null;
    const value = payload.slice(index + 4, index + 4 + length);
    if (value.length !== length) return null;
    fields.push({ tag, value });
    index += 4 + length;
  }
  return fields;
}

const encode = (fields: readonly Field[]) =>
  fields.map(({ tag, value }) => `${tag}${String(value.length).padStart(2, "0")}${value}`).join("");

/** CRC-16/CCITT-FALSE theo EMVCo, tính trên toàn chuỗi đến hết "6304". */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Mã hợp lệ: đúng cấu trúc, mã kiểm tra khớp, có tài khoản nhận qua NAPAS (VietQR). */
export function isVietQr(payload: string): boolean {
  if (payload.length > MAX_PAYLOAD_LENGTH || !/^[\x20-\x7e]+$/.test(payload)) return false;
  const fields = parseFields(payload);
  const last = fields?.at(-1);
  if (!fields || last?.tag !== "63" || crc16(payload.slice(0, -4)) !== last.value) return false;
  const account = fields.find((field) => field.tag === "38");
  return Boolean(account && parseFields(account.value)?.some((sub) => sub.tag === "00" && sub.value === NAPAS_GUID));
}

/** Nội dung chuyển khoản an toàn cho mọi app: chữ không dấu, số, khoảng trắng; tối đa 25 ký tự. */
export function sanitizeNote(note: string): string {
  return note
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, (char) => (char === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NOTE_LENGTH)
    .trim();
}

/**
 * Từ mã tĩnh của shop, tạo mã cho một đơn: gắn số tiền và nội dung, giữ nguyên tài khoản nhận
 * và các trường riêng của ví (62/05, 62/06...), rồi tính lại mã kiểm tra.
 */
export function withAmount(payload: string, amount: number, note: string): string {
  if (!isVietQr(payload)) throw new Error("Không phải mã VietQR hợp lệ.");
  if (!Number.isInteger(amount) || amount <= 0 || amount > 9_999_999_999) throw new Error("Số tiền không hợp lệ.");
  const fields = parseFields(payload)!.filter((field) => field.tag !== "63");
  const set = (tag: string, value: string) => {
    const existing = fields.find((field) => field.tag === tag);
    if (existing) existing.value = value;
    else fields.push({ tag, value });
  };
  set("01", "12");
  set("54", String(amount));

  const cleanNote = sanitizeNote(note);
  const extra = parseFields(fields.find((field) => field.tag === "62")?.value ?? "") ?? [];
  const otherExtra = extra.filter((field) => field.tag !== "08");
  const newExtra = cleanNote ? [...otherExtra, { tag: "08", value: cleanNote }] : otherExtra;
  if (newExtra.length > 0) set("62", encode(newExtra.sort((a, b) => a.tag.localeCompare(b.tag))));

  // Các trường theo thứ tự số tăng dần như chuẩn EMVCo; mã kiểm tra luôn ở cuối.
  const body = encode(fields.sort((a, b) => a.tag.localeCompare(b.tag))) + "6304";
  return body + crc16(body);
}

/** Số tiền gắn trong mã (trường 54), hoặc null. */
export function amountOf(payload: string): number | null {
  const value = parseFields(payload)?.find((field) => field.tag === "54")?.value;
  return value ? Number(value) : null;
}
