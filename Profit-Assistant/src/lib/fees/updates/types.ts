import type { CatalogPlatform, FeeCatalogRow } from "@/lib/fees/catalog";
import type { CheckResult } from "./checks";
import type { FeeChange } from "./diff";

/** File nguồn bảng phí đang dùng cho một sàn. */
export interface FeeSource {
  platform: CatalogPlatform;
  url: string;
  /** SHA-256 của nội dung file (dấu vân tay). */
  contentHash: string;
  title: string;
  effectiveFrom: string;
}

export type FeeCheckStatus =
  /** File không đổi so với file đang dùng. */
  | "unchanged"
  /** File mới, đã có đề xuất từ lần kiểm tra trước đang chờ duyệt. */
  | "awaiting_review"
  /** File mới, đã tạo đề xuất thay đổi. */
  | "proposed"
  /** File mới nhưng phí các ngành của app không đổi. */
  | "no_relevant_changes"
  /** Không qua 5 lớp kiểm tra. */
  | "failed_checks"
  /** Không tải hoặc đọc được file. */
  | "error";

export interface FeeCheckReport {
  platform: CatalogPlatform;
  url: string;
  status: FeeCheckStatus;
  message: string;
  checks: CheckResult[];
  changeCount: number;
}

export interface NewProposals {
  platform: CatalogPlatform;
  source: FeeSource;
  changes: FeeChange[];
}

/** Lưu trữ mà agent cập nhật phí cần (database thật, hoặc bản giả trong test). */
export interface FeeUpdateStore {
  getCatalog(platform: CatalogPlatform): Promise<FeeCatalogRow[]>;
  getSource(platform: CatalogPlatform): Promise<FeeSource | null>;
  hasPendingProposals(platform: CatalogPlatform, contentHash: string): Promise<boolean>;
  /** Thay mọi đề xuất đang chờ của sàn bằng bộ đề xuất mới. */
  saveProposals(proposals: NewProposals): Promise<void>;
  saveSource(source: FeeSource): Promise<void>;
  recordCheck(report: FeeCheckReport): Promise<void>;
}
