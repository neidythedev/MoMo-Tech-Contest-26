import { describe, expect, it } from "vitest";
import { buildPrepayMessage, buildTransferNote, isValidQrImage, MAX_QR_IMAGE_LENGTH } from "./payment-qr";

describe("ảnh QR", () => {
  it("chỉ nhận ảnh PNG/JPEG/WebP dạng data URL, không quá lớn", () => {
    expect(isValidQrImage("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isValidQrImage("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isValidQrImage("javascript:alert(1)")).toBe(false);
    expect(isValidQrImage("data:image/png;base64,<script>")).toBe(false);
    expect(isValidQrImage(`data:image/png;base64,${"A".repeat(MAX_QR_IMAGE_LENGTH)}`)).toBe(false);
  });
});

describe("nội dung chuyển khoản", () => {
  it("không dấu, có ngày giờ Việt Nam để shop đối chiếu, tối đa 40 ký tự", () => {
    const note = buildTransferNote("Áo khoác nữ màu be (size M)", new Date("2026-11-30T07:35:00Z"));
    expect(note).toBe("DH 3011 1435 Ao khoac nu mau be size M");
    expect(buildTransferNote("Đầm".repeat(30), new Date("2026-11-30T07:35:00Z")).length).toBeLessThanOrEqual(40);
  });

  it("tin nhắn mời khách có số tiền và nội dung", () => {
    const message = buildPrepayMessage(631_905, "DH 3011 1435 Ao khoac");
    expect(message).toContain("631.905đ");
    expect(message).toContain("nội dung: DH 3011 1435 Ao khoac");
  });
});
