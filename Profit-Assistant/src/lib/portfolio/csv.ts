/**
 * Đọc file CSV bảng hàng của người bán (tên, giá nhập, giá bán, số lượng, % lãi mong muốn)
 * và ghi file CSV kết quả. Không phụ thuộc trình duyệt hay server nên dùng được ở cả hai nơi.
 */

export type ProductCategory = "thoi_trang" | "van_phong_pham" | "sac_dep";

export interface ProductInput {
  name: string;
  /** Optional declared category; missing categories are classified by Gemini before fee lookup. */
  category?: ProductCategory;
  /** Giá nhập/giá vốn một món (đồng). */
  cost: number;
  /** Giá bán một món; null thì app tính giá để đạt lãi mong muốn. */
  price: number | null;
  quantity: number;
  /** Biên lãi mong muốn (0.2 = 20%); null thì dùng mặc định. */
  targetMargin: number | null;
}

export class ProductCsvError extends Error {}

export const MAX_PRODUCTS = 200;

/** Tách CSV, tự nhận dấu phân cách "," hoặc ";" (Excel tiếng Việt hay dùng ";"). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ",") commas++;
    else if (!quoted && char === ";") semicolons++;
  }
  const delimiter = semicolons > commas ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += char;
  }
  endRow();
  return rows;
}

/** "Giá nhập (đ)" → "gianhapd": bỏ dấu, đ → d, chỉ giữ chữ và số. */
export function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** "150k", "1,5 triệu", "179.000", "20%" → số. Ô trống hoặc không đọc được → null. */
export function parseVietnameseNumber(value: string | undefined): number | null {
  const raw = value?.trim().toLocaleLowerCase("vi");
  if (!raw) return null;
  const multiplier = /(tr|triệu|trieu)\s*$/.test(raw) ? 1_000_000 : /(k|nghìn|ngàn|nghin|ngan)\s*$/.test(raw) ? 1_000 : 1;
  const digits = raw
    .replace(/[%\s]|đ|vnd|vnđ/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".")
    .replace(/[^\d.-]/g, "");
  if (!/\d/.test(digits)) return null;
  const number = Number(digits);
  return Number.isFinite(number) ? number * multiplier : null;
}

const COLUMN_NAMES = {
  name: ["tenmonhang", "mathang", "tensanpham", "sanpham", "tenhang", "product", "productname", "name", "ten"],
  category: ["nganhhang", "nganh", "category", "industry"],
  cost: ["gianhap", "giavon", "giavonmotmon", "cost", "unitcost"],
  price: ["giaban", "giabanmongmuon", "giadexuat", "price", "unitprice", "sellingprice"],
  quantity: ["soluong", "sl", "quantity", "qty", "tonkho"],
  margin: [
    "phantramloilaimongmuon",
    "phantramlaimongmuon",
    "laimongmuon",
    "phantramlai",
    "phantramloinhuan",
    "loilaimongmuon",
    "loinhuanmongmuon",
    "loinhuanmuctieu",
    "muctieuloinhuan",
    "bienloinhuan",
    "targetmargin",
    "margin",
  ],
} as const;

export function parseProductCategory(value: string | undefined): ProductCategory | null {
  const key = value?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
  if (!key) return null;
  if (["thoitrang", "fashion", "quanao"].includes(key)) return "thoi_trang";
  if (["vanphongpham", "office", "officesupplies", "dungcuhoctap"].includes(key)) return "van_phong_pham";
  if (["sacdep", "lamdep", "beauty", "mypham"].includes(key)) return "sac_dep";
  throw new ProductCsvError("Ngành hàng không hợp lệ. Dùng Thời trang, Văn phòng phẩm hoặc Làm đẹp.");
}

/** Bỏ đơn vị trong ngoặc: "Giá nhập (đ)" → "gianhap". */
const headerKey = (header: string) => normalizeHeader(header.replace(/\(.*?\)/g, ""));

export function parseProductCsv(text: string): ProductInput[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length < 2) throw new ProductCsvError("File cần có hàng tiêu đề và ít nhất một món hàng.");
  const headers = rows[0].map(headerKey);
  const column = (names: readonly string[]) => headers.findIndex((header) => names.includes(header));
  const index = {
    name: column(COLUMN_NAMES.name),
    category: column(COLUMN_NAMES.category),
    cost: column(COLUMN_NAMES.cost),
    price: column(COLUMN_NAMES.price),
    quantity: column(COLUMN_NAMES.quantity),
    margin: column(COLUMN_NAMES.margin),
  };
  if (index.cost < 0) throw new ProductCsvError("Không thấy cột giá nhập (ví dụ: “Giá nhập”).");
  if (index.price < 0 && index.margin < 0) {
    throw new ProductCsvError("Cần cột giá bán hoặc cột % lãi mong muốn.");
  }
  const items = rows.slice(1);
  if (items.length > MAX_PRODUCTS) throw new ProductCsvError(`Tối đa ${MAX_PRODUCTS} món mỗi file.`);

  return items.map((row, i) => {
    const line = i + 2;
    const cost = parseVietnameseNumber(row[index.cost]);
    if (cost === null || cost < 0) throw new ProductCsvError(`Dòng ${line}: giá nhập không hợp lệ.`);
    const price = index.price < 0 ? null : parseVietnameseNumber(row[index.price]);
    if (price !== null && price <= 0) throw new ProductCsvError(`Dòng ${line}: giá bán phải lớn hơn 0.`);
    const quantity = index.quantity < 0 ? 1 : parseVietnameseNumber(row[index.quantity]) ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) {
      throw new ProductCsvError(`Dòng ${line}: số lượng phải là số nguyên dương.`);
    }
    const rawMargin = index.margin < 0 ? null : parseVietnameseNumber(row[index.margin]);
    const targetMargin = rawMargin === null ? null : rawMargin > 1 ? rawMargin / 100 : rawMargin;
    if (targetMargin !== null && (targetMargin < 0 || targetMargin > 0.8)) {
      throw new ProductCsvError(`Dòng ${line}: % lãi mong muốn phải từ 0 đến 80%.`);
    }
    let category: ProductCategory | null;
    try {
      category = index.category < 0 ? null : parseProductCategory(row[index.category]);
    } catch {
      throw new ProductCsvError(`Dòng ${line}: ngành hàng không hợp lệ. Dùng Thời trang, Văn phòng phẩm hoặc Làm đẹp.`);
    }
    return { name: row[index.name]?.trim() || `Món hàng ${i + 1}`, ...(category ? { category } : {}), cost, price, quantity, targetMargin };
  });
}

/** Ô CSV luôn đặt trong ngoặc kép để tên có dấu phẩy không làm lệch cột. */
export function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

/** Thêm BOM để Excel mở đúng tiếng Việt. */
export function toCsv(lines: (string | number | null)[][]): string {
  return "﻿" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
}
