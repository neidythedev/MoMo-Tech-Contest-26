/**
 * Đọc bảng Phí Hoa Hồng Nền Tảng từ file PDF TikTok Shop công bố (xuất từ Excel).
 *
 * Cột: Nhóm ngành hàng | Ngành hàng cấp độ 1 | cấp độ 2 | cấp độ 3 | Nhà bán hàng Mall | Nhà bán hàng tiêu chuẩn.
 * Chữ trong ô được căn giữa, nên mỗi chữ được xếp vào cột có tâm tiêu đề gần nhất; các chữ cùng hàng ngang
 * thuộc một dòng. Chỉ lấy cột "Nhà bán hàng tiêu chuẩn" (shop thường) và ngày áp dụng ghi dưới cột đó.
 * Ngành cấp 1 được ghép với nhóm ngành ("Thời trang › Trang phục nữ & Đồ lót") giống bảng phí của app.
 */
import {
  FeeTableFormatError,
  parseRate,
  readPdfText,
  type PdfFeeRow,
  type PdfFeeTable,
  type TextCell,
} from "./pdf-table";

const HEADERS = {
  group: "Nhóm ngành hàng",
  level1: "Ngành hàng cấp độ 1",
  level2: "Ngành hàng cấp độ 2",
  level3: "Ngành hàng cấp độ 3",
  mall: "Nhà bán hàng Mall",
  standard: "Nhà bán hàng tiêu chuẩn",
} as const;
type Column = keyof typeof HEADERS;

const HEADER_LABELS = new Set<string>(Object.values(HEADERS));
const DATE_TEXT = /^Từ (\d{1,2})-(\d{1,2})-(\d{4})$/;
/** Chữ cùng một dòng lệch nhau tối đa vài điểm theo chiều dọc. */
const SAME_ROW_TOLERANCE = 3;

export async function readTiktokFeePdf(bytes: Uint8Array): Promise<PdfFeeTable> {
  const { pages } = await readPdfText(bytes);
  let centers: Record<Column, number> | null = null;
  let effectiveFrom: string | null = null;
  const rows: PdfFeeRow[] = [];

  pages.forEach((cells, index) => {
    const header = readHeader(cells);
    if (header) {
      centers = header.centers;
      effectiveFrom ??= header.effectiveFrom;
    }
    if (!centers) {
      throw new FeeTableFormatError(`Trang ${index + 1}: chưa gặp hàng tiêu đề cột của bảng phí.`);
    }
    const body = cells.filter((cell) => !HEADER_LABELS.has(cell.text) && !DATE_TEXT.test(cell.text));
    for (const line of groupLines(body)) {
      const row = readLine(line, centers, index + 1);
      if (row) rows.push({ ...row, stt: rows.length + 1 });
    }
  });

  if (!effectiveFrom) throw new FeeTableFormatError("Không tìm thấy ngày áp dụng của nhà bán hàng tiêu chuẩn.");
  return {
    title: `TikTok Shop – Phí suất nhà bán hàng tiêu chuẩn từ ${formatDate(effectiveFrom)}`,
    effectiveFrom,
    isStandardSeller: true,
    rows,
  };
}

function readHeader(cells: TextCell[]) {
  const found = Object.fromEntries(
    Object.entries(HEADERS).map(([column, label]) => [column, cells.find((cell) => cell.text === label)]),
  ) as Record<Column, TextCell | undefined>;
  if (Object.values(found).some((cell) => !cell)) return null;
  const centers = Object.fromEntries(
    Object.entries(found).map(([column, cell]) => [column, cell!.centerX]),
  ) as Record<Column, number>;

  // Ngày áp dụng nằm ngay dưới tiêu đề "Nhà bán hàng tiêu chuẩn".
  const standard = found.standard!;
  const date = cells
    .filter((cell) => DATE_TEXT.test(cell.text) && cell.y < standard.y)
    .sort((a, b) => Math.abs(a.centerX - standard.centerX) - Math.abs(b.centerX - standard.centerX) || b.y - a.y)[0];
  const match = date ? DATE_TEXT.exec(date.text) : null;
  const effectiveFrom = match
    ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`
    : null;
  return { centers, effectiveFrom };
}

function groupLines(cells: TextCell[]): TextCell[][] {
  const lines: { y: number; cells: TextCell[] }[] = [];
  for (const cell of [...cells].sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - cell.y) <= SAME_ROW_TOLERANCE) line.cells.push(cell);
    else lines.push({ y: cell.y, cells: [cell] });
  }
  return lines.map((line) => line.cells);
}

function nearestColumn(cell: TextCell, centers: Record<Column, number>): Column {
  return (Object.entries(centers) as [Column, number][]).reduce((best, current) =>
    Math.abs(current[1] - cell.centerX) < Math.abs(best[1] - cell.centerX) ? current : best,
  )[0];
}

/** Một hàng ngang → một dòng phí; trả null với hàng không phải dữ liệu (ví dụ "Phí suất mặc định"). */
function readLine(line: TextCell[], centers: Record<Column, number>, pageNumber: number) {
  const text = (column: Column) =>
    line
      .filter((cell) => nearestColumn(cell, centers) === column)
      .sort((a, b) => a.x - b.x)
      .map((cell) => cell.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  const group = text("group");
  const level1 = text("level1");
  if (!group || !level1) return null;
  const rate = parseRate(text("standard"));
  if (rate === null) {
    throw new FeeTableFormatError(`Trang ${pageNumber}: dòng "${group} › ${level1}" không có phí shop thường.`);
  }
  return { level1: `${group} › ${level1}`, level2: text("level2"), level3: text("level3"), rate };
}

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}
