/** Phần dùng chung cho các bộ đọc bảng phí trong PDF của sàn. */
import { getDocumentProxy, getMeta } from "unpdf";

export interface PdfFeeRow {
  /** Thứ tự dòng trong file (1, 2, 3...). */
  stt: number;
  level1: string;
  level2: string;
  /** Rỗng khi phí áp dụng ở cấp 2. */
  level3: string;
  /** Phân số: 0.155 = 15,5%. */
  rate: number;
}

export interface PdfFeeTable {
  /** Tên mô tả file (tiêu đề trong file, hoặc do bộ đọc ghép từ tiêu đề cột). */
  title: string;
  /** Ngày áp dụng của mức phí đã đọc, dạng YYYY-MM-DD. */
  effectiveFrom: string;
  /** Bảng đọc ra là phí của shop thường (không phải Mall). */
  isStandardSeller: boolean;
  rows: PdfFeeRow[];
}

/** File không có cấu trúc bảng phí như mong đợi. */
export class FeeTableFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeeTableFormatError";
  }
}

export interface TextCell {
  /** Mép trái của chữ. */
  x: number;
  /** Tâm theo chiều ngang (dùng cho bảng căn giữa). */
  centerX: number;
  /** Đường chân chữ, tính từ đáy trang (càng lớn càng ở trên). */
  y: number;
  text: string;
}

export interface PdfText {
  title: string;
  pages: TextCell[][];
}

export const RATE_TEXT = /^(\d+(?:\.\d+)?)%$/;

/** Lấy chữ và vị trí trên từng trang. Không ném lỗi với file trống; bộ đọc tự kiểm tra cấu trúc. */
export async function readPdfText(bytes: Uint8Array): Promise<PdfText> {
  // pdf.js chiếm (detach) vùng nhớ được truyền vào; dùng bản sao để dữ liệu của người gọi còn nguyên.
  const pdf = await getDocumentProxy(bytes.slice(), { verbosity: 0 });
  const { info } = await getMeta(pdf);
  const pages: TextCell[][] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const { items } = await (await pdf.getPage(pageNumber)).getTextContent();
    pages.push(
      items
        .filter((item) => "str" in item && item.str.trim() !== "")
        .map((item) => {
          const { str, transform, width } = item as { str: string; transform: number[]; width: number };
          return { x: transform[4], centerX: transform[4] + width / 2, y: transform[5], text: str.trim() };
        }),
    );
  }
  return { title: typeof info?.Title === "string" ? info.Title : "", pages };
}

/** "15.50%" → 0.155 (làm tròn để tránh sai số dấu phẩy động). */
export function parseRate(text: string): number | null {
  const match = RATE_TEXT.exec(text);
  return match ? Number((Number(match[1]) / 100).toFixed(6)) : null;
}
