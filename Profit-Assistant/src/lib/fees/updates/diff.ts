/**
 * So bảng phí mới (đọc từ PDF) với bảng phí đang dùng, ra danh sách thay đổi để người duyệt.
 * Chỉ xét các ngành cấp 1 mà bảng phí đang dùng có (3 ngành của app); so theo tên ngành cấp 1–2–3,
 * không theo số thứ tự vì sàn có thể đánh số lại.
 */
import type { CatalogCategory, FeeCatalogRow } from "@/lib/fees/catalog";
import type { PdfFeeRow } from "./shopee-pdf";

export type FeeChangeKind = "changed" | "added" | "removed";

export interface FeeChange {
  kind: FeeChangeKind;
  category: CatalogCategory;
  level1: string;
  level2: string;
  level3: string;
  /** Mã dòng trong bảng phí đang dùng; null với dòng mới. */
  currentId: string | null;
  oldRate: number | null;
  newRate: number | null;
}

/** Khóa so khớp: bỏ khác biệt hoa thường, khoảng trắng và cách mã hóa dấu. */
export function rowKey(row: Pick<PdfFeeRow, "level1" | "level2" | "level3">): string {
  return [row.level1, row.level2, row.level3]
    .map((part) => part.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi"))
    .join("|");
}

export function diffFeeRows(
  current: readonly FeeCatalogRow[],
  incoming: readonly PdfFeeRow[],
): FeeChange[] {
  const categoryByLevel1 = new Map(current.map((row) => [row.level1, row.category]));
  const currentByKey = new Map(current.map((row) => [rowKey(row), row]));
  const incomingByKey = new Map<string, PdfFeeRow>();
  for (const row of incoming) {
    if (categoryByLevel1.has(row.level1) && !incomingByKey.has(rowKey(row))) {
      incomingByKey.set(rowKey(row), row);
    }
  }

  const changes: FeeChange[] = [];
  for (const [key, row] of incomingByKey) {
    const existing = currentByKey.get(key);
    if (!existing) {
      changes.push({
        kind: "added",
        category: categoryByLevel1.get(row.level1)!,
        level1: row.level1,
        level2: row.level2,
        level3: row.level3,
        currentId: null,
        oldRate: null,
        newRate: row.rate,
      });
    } else if (existing.rate !== row.rate) {
      changes.push({ ...describe(existing), kind: "changed", newRate: row.rate });
    }
  }
  for (const [key, row] of currentByKey) {
    if (!incomingByKey.has(key)) changes.push({ ...describe(row), kind: "removed", newRate: null });
  }
  return changes;
}

function describe(row: FeeCatalogRow) {
  return {
    category: row.category,
    level1: row.level1,
    level2: row.level2,
    level3: row.level3,
    currentId: row.id,
    oldRate: row.rate,
  };
}
