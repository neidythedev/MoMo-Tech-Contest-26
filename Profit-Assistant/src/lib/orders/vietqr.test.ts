import { describe, expect, it } from "vitest";
import { amountOf, crc16, isVietQr, parseFields, sanitizeNote, withAmount } from "./vietqr";

/** Mã tĩnh dạng MoMo (số tài khoản giả), dựng đúng cấu trúc rồi tính mã kiểm tra. */
const STATIC = (() => {
  const body =
    "000201010211" +
    "3863" + "0010A000000727" + "0133" + "0006971025" + "0119PSP2600000000000001" + "0208QRIBFTTA" +
    "5303704" + "5802VN" +
    "6245" + "0515MOMOW2W00000001" + "0622TESTTOKEN-000000000000" +
    "6304";
  return body + crc16(body);
})();

describe("VietQR", () => {
  it("tính mã kiểm tra CRC-16 đúng chuẩn (giá trị kiểm chứng 123456789 → 29B1)", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("nhận mã VietQR hợp lệ, từ chối mã sai mã kiểm tra hoặc không phải NAPAS", () => {
    expect(isVietQr(STATIC)).toBe(true);
    expect(isVietQr(STATIC.slice(0, -1) + (STATIC.endsWith("0") ? "1" : "0"))).toBe(false);
    expect(isVietQr("https://example.com")).toBe(false);
    const notNapas = STATIC.replace("A000000727", "A000000999");
    expect(isVietQr(notNapas.slice(0, -4) + crc16(notNapas.slice(0, -4)))).toBe(false);
  });

  it("gắn số tiền và nội dung, giữ tài khoản và trường riêng của ví, mã mới vẫn hợp lệ", () => {
    const dynamic = withAmount(STATIC, 631_905, "DH 3011 1435 Áo khoác nữ màu be");
    expect(isVietQr(dynamic)).toBe(true);
    expect(amountOf(dynamic)).toBe(631_905);
    const fields = parseFields(dynamic)!;
    const get = (tag: string) => fields.find((field) => field.tag === tag)?.value;
    expect(get("01")).toBe("12");
    expect(get("38")).toBe(parseFields(STATIC)!.find((field) => field.tag === "38")!.value);
    const extra = parseFields(get("62")!)!;
    expect(extra.find((field) => field.tag === "05")?.value).toBe("MOMOW2W00000001");
    expect(extra.find((field) => field.tag === "08")?.value).toBe("DH 3011 1435 Ao khoac nu");
    expect(fields.at(-1)?.tag).toBe("63");
  });

  it("tạo lại từ mã đã có số tiền thì thay số tiền cũ", () => {
    const first = withAmount(STATIC, 100_000, "A");
    expect(amountOf(withAmount(first, 250_000, "B"))).toBe(250_000);
  });

  it("từ chối số tiền không hợp lệ", () => {
    expect(() => withAmount(STATIC, 0, "x")).toThrow();
    expect(() => withAmount(STATIC, 1.5, "x")).toThrow();
  });

  it("nội dung bỏ dấu và ký tự lạ, tối đa 25 ký tự", () => {
    expect(sanitizeNote("Đơn #12 – áo!")).toBe("Don 12 ao");
    expect(sanitizeNote("x".repeat(40))).toHaveLength(25);
  });
});
