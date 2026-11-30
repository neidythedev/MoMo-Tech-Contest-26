/**
 * Đọc bảng Phí Cố Định từ file PDF Shopee công bố (người bán không thuộc Mall).
 *
 * Mỗi trang PDF có hàng tiêu đề "STT | Ngành hàng cấp 1 | cấp 2 | cấp 3 | Phí cố định áp dụng từ <ngày>",
 * mỗi dòng dữ liệu bắt đầu bằng số thứ tự. Cột được xác định theo vị trí chữ "Ngành hàng cấp 2/3"
 * trên trang, ô chữ xuống dòng được gộp theo khoảng giữa hai số thứ tự liền nhau.
 */
import {
  FeeTableFormatError,
  parseRate,
  RATE_TEXT,
  readPdfText,
  type PdfFeeRow,
  type PdfFeeTable,
  type TextCell,
} from "./pdf-table";

const LEVEL2_HEADER = "Ngành hàng cấp 2";
const LEVEL3_HEADER = "Ngành hàng cấp 3";
const HEADER_TEXT = /STT|Ngành hàng|Phí cố định|áp dụng|thuế|GTGT|\d{2}\/\d{2}\/\d{4}/;
const DATE_TEXT = /(\d{2})\/(\d{2})\/(\d{4})/;
const ROW_START = /^(\d+)\s*(.*)$/;
/** Khoảng đệm khi so vị trí cột (đơn vị điểm PDF). */
const COLUMN_TOLERANCE = 5;

export async function readShopeeFeePdf(bytes: Uint8Array): Promise<PdfFeeTable> {
  const { title, pages } = await readPdfText(bytes);
  const rows: PdfFeeRow[] = [];
  let effectiveFrom: string | null = null;

  pages.forEach((cells, index) => {
    const page = readPage(cells, index + 1);
    effectiveFrom ??= page.effectiveFrom;
    rows.push(...page.rows);
  });

  if (!effectiveFrom) throw new FeeTableFormatError("Không tìm thấy ngày áp dụng trong tiêu đề bảng.");
  assertSequential(rows);
  return { title, effectiveFrom, isStandardSeller: /non[\s_-]?mall/i.test(title), rows };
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
    const rate = parseRate(column(rateX, Infinity));
    if (!first || rate === null) {
      throw new FeeTableFormatError(`Trang ${pageNumber}: không đọc được dòng bắt đầu "${anchor.text}".`);
    }
    return {
      stt: Number(first[1]),
      level1: first[2],
      level2: column(level2X, level3X),
      level3: column(level3X, rateX),
      rate,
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
