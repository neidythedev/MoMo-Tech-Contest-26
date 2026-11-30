import { describe, expect, it } from "vitest";
import { findTiktokFeePdfLink } from "./tiktok-source";

describe("findTiktokFeePdfLink", () => {
  it("chọn file Phí suất, bỏ qua file chương trình hỗ trợ", () => {
    const html = `
      <a href="https://cdn.example/ho-tro.pdf?a=1">Chương trình hỗ trợ <b>Phí suất</b>.pdf</a>
      <a href="https://cdn.example/ban-tin.html">Phí suất</a>
      <a class="x" href="https://cdn.example/phi.pdf?x=1&amp;y=2"><span>TikTok Shop - Phí suất từ ngày 20.pdf</span></a>`;
    expect(findTiktokFeePdfLink(html)).toBe("https://cdn.example/phi.pdf?x=1&y=2");
  });

  it("nhận cả chữ tiếng Việt dạng tổ hợp (NFD) như trang TikTok thật", () => {
    const html = `<a href="https://cdn.example/phi.pdf">${"TikTok Shop - Phí suất.pdf".normalize("NFD")}</a>`;
    expect(findTiktokFeePdfLink(html)).toBe("https://cdn.example/phi.pdf");
  });

  it("trả null khi trang không có file biểu phí", () => {
    expect(findTiktokFeePdfLink(`<a href="https://cdn.example/khac.pdf">Hướng dẫn</a>`)).toBeNull();
  });
});
