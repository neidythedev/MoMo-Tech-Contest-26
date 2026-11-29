/**
 * Đọc bảng Phí Cố Định từ file PDF Shopee công bố (người bán không thuộc Mall).
 *
 * Mỗi trang PDF có hàng tiêu đề "STT | Ngành hàng cấp 1 | cấp 2 | cấp 3 | Phí cố định áp dụng từ <ngày>",
 * mỗi dòng dữ liệu bắt đầu bằng số thứ tự. Cột được xác định theo vị trí chữ "Ngành hàng cấp 2/3"
 * trên trang, ô chữ xuống dòng được gộp theo khoảng giữa hai số thứ tự liền nhau.
 */
import { getDocumentProxy, getMeta } from "unpdf";

export interface PdfFeeRow {
  /** Số thứ tự trong file (1, 2, 3...). */
  stt: number;
  level1: string;
  level2: string;
  /** Rỗng khi phí áp dụng ở cấp 2. */
  level3: string;
  /** Phân số: 0.155 = 15,5%. */
  rate: number;
}

export interface PdfFeeTable {
  /** Tiêu đề trong thông tin file, ví dụ "Shopee non-Mall_Phi Co Dinh tu 23.05.2026". */
  title: string;
  /** Ngày áp dụng ghi ở tiêu đề cột, dạng YYYY-MM-DD. */
  effectiveFrom: string;
  rows: PdfFeeRow[];
}

/** File không có cấu trúc bảng phí như mong đợi. */
export class FeeTableFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeeTableFormatError";
  }
}

interface TextCell {
  x: number;
  y: number;
  text: string;
}

const LEVEL2_HEADER = "Ngành hàng cấp 2";
const LEVEL3_HEADER = "Ngành hàng cấp 3";
const HEADER_TEXT = /STT|Ngành hàng|Phí cố định|áp dụng|thuế|GTGT|\d{2}\/\d{2}\/\d{4}/;
const DATE_TEXT = /(\d{2})\/(\d{2})\/(\d{4})/;
const ROW_START = /^(\d+)\s*(.*)$/;
const RATE_TEXT = /^(\d+(?:\.\d+)?)%$/;
/** Khoảng đệm khi so vị trí cột (đơn vị điểm PDF). */
const COLUMN_TOLERANCE = 5;

export async function readShopeeFeePdf(bytes: Uint8Array): Promise<PdfFeeTable> {
  // pdf.js chiếm (detach) vùng nhớ được truyền vào; dùng bản sao để dữ liệu của người gọi còn nguyên.
  const pdf = await getDocumentProxy(bytes.slice());
  const { info } = await getMeta(pdf);
  const title = typeof info?.Title === "string" ? info.Title : "";

  const rows: PdfFeeRow[] = [];
  let effectiveFrom: string | null = null;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const { items } = await page.getTextContent();
    const cells: TextCell[] = items
      .filter((item) => "str" in item && item.str.trim() !== "")
      .map((item) => {
        const { str, transform } = item as { str: string; transform: number[] };
        return { x: transform[4], y: transform[5], text: str.trim() };
      });

    const page_ = readPage(cells, pageNumber);
    effectiveFrom ??= page_.effectiveFrom;
    rows.push(...page_.rows);
  }

  if (!effectiveFrom) throw new FeeTableFormatError("Không tìm thấy ngày áp dụng trong tiêu đề bảng.");
  assertSequential(rows);
  return { title, effectiveFrom, rows };
}

function readPage(cells: TextCell[], pageNumber: number) {
  const level2Header = cells.find((cell) => cell.text === LEVEL2_HEADER);
  const level3Header = cells.find((cell) => cell.text === LEVEL3_HEADER);
  if (!level2Header || !level3Header) {
    throw new FeeTableFormatError(`Trang ${pageNumber} không có tiêu đề cột ngành hàng cấp 2/3.`);
  }

  const headerCells = cells.filter((cell) => cell.y >= level2Header.y - 40 && HEADER_TEXT.test(cell.text));
  const headerBottom = Math.min(...headerCells.map((cell) => cell.y));
  const dateMatch = headerCells.map((cell) => DATE_TEXT.exec(cell.text)).find(Boolean);
  const effectiveFrom = dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : null;

  const body = cells.filter((cell) => cell.y < headerBottom - 1);
  const level2X = level2Header.x - COLUMN_TOLERANCE;
  const level3X = level3Header.x - COLUMN_TOLERANCE;
  const rateCells = body.filter((cell) => RATE_TEXT.test(cell.text));
  if (rateCells.length === 0) return { effectiveFrom, rows: [] };
  const rateX = Math.min(...rateCells.map((cell) => cell.x)) - COLUMN_TOLERANCE;

  // Mỗi dòng dữ liệu bắt đầu bằng số thứ tự ở cột đầu; sắp từ trên xuống.
  const anchors = body
    .filter((cell) => cell.x < level2X && ROW_START.test(cell.text) && /^\d/.test(cell.text))
    .sort((a, b) => b.y - a.y);

  const rows = anchors.map((anchor, index) => {
    const top = index === 0 ? Infinity : (anchors[index - 1].y + anchor.y) / 2;
    const bottom = index === anchors.length - 1 ? -Infinity : (anchors[index + 1].y + anchor.y) / 2;
    const rowCells = body
      .filter((cell) => cell.y < top && cell.y >= bottom)
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const column = (from: number, to: number) =>
      rowCells
        .filter((cell) => cell.x >= from && cell.x < to)
        .map((cell) => cell.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

    const first = ROW_START.exec(column(-Infinity, level2X));
    const rate = RATE_TEXT.exec(column(rateX, Infinity));
    if (!first || !rate) {
      throw new FeeTableFormatError(`Trang ${pageNumber}: không đọc được dòng bắt đầu "${anchor.text}".`);
    }
    return {
      stt: Number(first[1]),
      level1: first[2],
      level2: column(level2X, level3X),
      level3: column(level3X, rateX),
      rate: Number((Number(rate[1]) / 100).toFixed(6)),
    };
  });

  return { effectiveFrom, rows };
}

function assertSequential(rows: PdfFeeRow[]): void {
  rows.forEach((row, index) => {
    if (row.stt !== index + 1) {
      throw new FeeTableFormatError(`Số thứ tự không liên tục tại dòng ${index + 1} (đọc được ${row.stt}).`);
    }
  });
}
