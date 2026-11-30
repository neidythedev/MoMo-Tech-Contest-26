import { describe, expect, it } from "vitest";
import type { FeeCatalogRow } from "@/lib/fees/catalog";
import {
  checkAudienceAndDate,
  checkHost,
  checkIsPdf,
  checkOverlap,
  checkTableShape,
} from "./checks";
import { diffFeeRows, rowKey } from "./diff";
import type { PdfFeeRow, PdfFeeTable } from "./pdf-table";

const catalogRow = (id: string, level2: string, level3: string, rate: number): FeeCatalogRow => ({
  id,
  platform: "shopee",
  category: "thoi_trang",
  level1: "Thời Trang Nữ",
  level2,
  level3,
  rate,
  effectiveFrom: "2026-05-23",
  sourceDocument: "x.pdf",
  sourceUrl: "https://banhang.shopee.vn/edu/article/2139",
  reliability: "chinh_thuc",
});
const pdfRow = (stt: number, level1: string, level2: string, level3: string, rate: number): PdfFeeRow => ({
  stt,
  level1,
  level2,
  level3,
  rate,
});
const table = (rows: PdfFeeRow[], isStandardSeller = true, effectiveFrom = "2026-12-01"): PdfFeeTable => ({
  title: "Biểu phí",
  effectiveFrom,
  isStandardSeller,
  rows,
});

const current = [
  catalogRow("sp-0577", "Áo khoác", "Áo Khoác", 0.155),
  catalogRow("sp-0562", "Đầm", "", 0.165),
  catalogRow("sp-0600", "Áo len", "", 0.165),
];

describe("diffFeeRows", () => {
  it("ra đủ 3 loại thay đổi, bỏ qua ngành ngoài phạm vi app", () => {
    const changes = diffFeeRows(current, [
      pdfRow(1, "Thời Trang Nữ", "Áo khoác", "Áo Khoác", 0.16),
      pdfRow(2, "Thời Trang Nữ", "Đầm", "", 0.165),
      pdfRow(3, "Thời Trang Nữ", "Áo blazer", "", 0.165),
      pdfRow(4, "Máy tính & Laptop", "Laptop", "", 0.02),
    ]);
    expect(changes).toEqual([
      expect.objectContaining({ kind: "changed", currentId: "sp-0577", oldRate: 0.155, newRate: 0.16 }),
      expect.objectContaining({ kind: "added", level2: "Áo blazer", category: "thoi_trang", currentId: null, newRate: 0.165 }),
      expect.objectContaining({ kind: "removed", currentId: "sp-0600", oldRate: 0.165, newRate: null }),
    ]);
  });

  it("không ra thay đổi khi chỉ khác hoa thường hoặc khoảng trắng", () => {
    expect(
      diffFeeRows(current, [
        pdfRow(1, "Thời Trang Nữ", "áo  khoác", "ÁO KHOÁC", 0.155),
        pdfRow(2, "Thời Trang Nữ", "Đầm", "", 0.165),
        pdfRow(3, "Thời Trang Nữ", "Áo len", "", 0.165),
      ]),
    ).toEqual([]);
    expect(rowKey({ level1: "A", level2: " B ", level3: "" })).toBe("a|b|");
  });
});

describe("checks", () => {
  it("chỉ nhận link https của tên miền chính thức đúng sàn", () => {
    expect(checkHost("https://mms.file.susercontent.com/api/v4/x", "shopee").passed).toBe(true);
    expect(checkHost("http://mms.file.susercontent.com/x", "shopee").passed).toBe(false);
    expect(checkHost("https://blog.example.com/phi-shopee.pdf", "shopee").passed).toBe(false);
    expect(checkHost("không phải link", "shopee").passed).toBe(false);
    expect(checkHost("https://p16-oec-university-file-sign-sg.ibyteimg.com/x.pdf", "tiktok").passed).toBe(true);
    expect(checkHost("https://mms.file.susercontent.com/api/v4/x", "tiktok").passed).toBe(false);
  });

  it("nhận diện PDF theo chữ ký đầu file", () => {
    expect(checkIsPdf(new TextEncoder().encode("%PDF-1.4 ...")).passed).toBe(true);
    expect(checkIsPdf(new TextEncoder().encode("<html>")).passed).toBe(false);
  });

  it("đòi đủ số dòng và tỉ lệ hợp lệ", () => {
    const many = Array.from({ length: 1_000 }, (_, i) => pdfRow(i + 1, "A", "B", String(i), 0.1));
    expect(checkTableShape(table(many)).passed).toBe(true);
    expect(checkTableShape(table(many.slice(0, 10))).passed).toBe(false);
    expect(checkTableShape(table([...many, pdfRow(1_001, "A", "B", "x", 1.2)])).passed).toBe(false);
  });

  it("chỉ nhận bảng shop thường và không cũ hơn bảng đang dùng", () => {
    expect(checkAudienceAndDate(table([]), "2026-05-23").passed).toBe(true);
    expect(checkAudienceAndDate(table([], false), "2026-05-23").passed).toBe(false);
    expect(checkAudienceAndDate(table([], true, "2026-01-01"), "2026-05-23").passed).toBe(false);
  });

  it("đòi ít nhất 80% ngành đang dùng còn trong bảng mới", () => {
    const two = [pdfRow(1, "Thời Trang Nữ", "Áo khoác", "Áo Khoác", 0.16), pdfRow(2, "Thời Trang Nữ", "Đầm", "", 0.165)];
    expect(checkOverlap(table(two), current)).toMatchObject({ passed: false, detail: expect.stringContaining("2/3") });
    expect(checkOverlap(table([...two, pdfRow(3, "Thời Trang Nữ", "Áo len", "", 0.1)]), current).passed).toBe(true);
  });
});
