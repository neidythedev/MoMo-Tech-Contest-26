/**
 * Agent cập nhật phí (Shopee và TikTok Shop, phí của shop thường).
 *
 * 1. Tải file PDF biểu phí từ link (link đang dùng, link tìm được trên trang chính thức, hoặc link người duyệt dán vào),
 *    hoặc nhận file PDF người duyệt tải lên.
 * 2. So dấu vân tay (SHA-256) với file đang dùng: giống thì dừng, không đọc lại.
 * 3. Đọc bảng phí trong PDF và chạy 5 lớp kiểm tra (fees/updates/checks.ts).
 * 4. So với bảng phí đang dùng; có thay đổi thì lưu thành đề xuất chờ người duyệt.
 *
 * Agent không bao giờ tự sửa bảng phí: chỉ người duyệt mới áp dụng đề xuất.
 */
import { createHash } from "node:crypto";
import type { CatalogPlatform } from "@/lib/fees/catalog";
import {
  checkAudienceAndDate,
  checkHost,
  checkIsPdf,
  checkOverlap,
  checkTableShape,
  type CheckResult,
} from "@/lib/fees/updates/checks";
import { diffFeeRows } from "@/lib/fees/updates/diff";
import type { PdfFeeTable } from "@/lib/fees/updates/pdf-table";
import type { FeeCheckReport, FeeCheckStatus, FeeUpdateStore } from "@/lib/fees/updates/types";

export interface FeeUpdateDeps {
  store: FeeUpdateStore;
  /** Tải nội dung file; ném lỗi khi không tải được. */
  download: (url: string, platform: CatalogPlatform) => Promise<Uint8Array>;
  /** Bộ đọc bảng phí đúng định dạng PDF của sàn. */
  readTable: (bytes: Uint8Array) => Promise<PdfFeeTable>;
}

/** File PDF biểu phí người duyệt tải lên khi không lấy được link (ví dụ trang sàn chặn đọc bằng code). */
export interface UploadedFeeFile {
  fileName: string;
  bytes: Uint8Array;
  /** Trang chính thức của sàn, ghi làm nguồn vì file tải lên không có link riêng. */
  sourcePage: string;
}

export async function checkFeeSource(
  platform: CatalogPlatform,
  url: string,
  deps: FeeUpdateDeps,
): Promise<FeeCheckReport> {
  const report = await runChecks(platform, url, deps);
  await deps.store.recordCheck(report);
  return report;
}

/** Như checkFeeSource nhưng với file tải lên: lớp 1 ghi nhận file của người duyệt thay cho kiểm tra tên miền. */
export async function checkUploadedFeeFile(
  platform: CatalogPlatform,
  upload: UploadedFeeFile,
  deps: Pick<FeeUpdateDeps, "store" | "readTable">,
): Promise<FeeCheckReport> {
  const checks: CheckResult[] = [
    {
      label: "Nguồn file",
      passed: true,
      detail: `File người duyệt tải lên: ${upload.fileName} (${Math.round(upload.bytes.length / 1024)} KB).`,
    },
  ];
  const report = await checkFile(platform, upload.sourcePage, upload.bytes, checks, deps, upload.fileName);
  await deps.store.recordCheck(report);
  return report;
}

function reporter(platform: CatalogPlatform, url: string, checks: CheckResult[]) {
  return (status: FeeCheckStatus, message: string, changeCount = 0): FeeCheckReport => ({
    platform,
    url,
    status,
    message,
    checks,
    changeCount,
  });
}

async function runChecks(
  platform: CatalogPlatform,
  url: string,
  { store, download, readTable }: FeeUpdateDeps,
): Promise<FeeCheckReport> {
  const checks: CheckResult[] = [checkHost(url, platform)];
  const finish = reporter(platform, url, checks);
  if (!checks[0].passed) return finish("failed_checks", "Link không thuộc tên miền chính thức của sàn.");

  let bytes: Uint8Array;
  try {
    bytes = await download(url, platform);
  } catch (error) {
    return finish("error", `Không tải được file: ${error instanceof Error ? error.message : String(error)}`);
  }
  return checkFile(platform, url, bytes, checks, { store, readTable });
}

/** Lớp 2–5: đúng PDF, đọc được bảng, đúng đối tượng và ngày, trùng ngành; rồi so với bảng đang dùng. */
async function checkFile(
  platform: CatalogPlatform,
  url: string,
  bytes: Uint8Array,
  checks: CheckResult[],
  { store, readTable }: Pick<FeeUpdateDeps, "store" | "readTable">,
  uploadedName?: string,
): Promise<FeeCheckReport> {
  const finish = reporter(platform, url, checks);
  const pdfCheck = checkIsPdf(bytes);
  checks.push(pdfCheck);
  if (!pdfCheck.passed) return finish("failed_checks", uploadedName ? "File tải lên không phải PDF." : "Link không trỏ tới file PDF.");

  const contentHash = createHash("sha256").update(bytes).digest("hex");
  const currentSource = await store.getSource(platform);
  if (currentSource?.contentHash === contentHash) {
    return finish("unchanged", "File giống hệt file bảng phí đang dùng, không có thay đổi.");
  }
  if (await store.hasPendingProposals(platform, contentHash)) {
    return finish("awaiting_review", "File này đã được kiểm tra, đề xuất đang chờ duyệt.");
  }

  let table: PdfFeeTable;
  try {
    table = await readTable(bytes);
  } catch (error) {
    checks.push({
      label: "Có cấu trúc bảng phí theo ngành",
      passed: false,
      detail: error instanceof Error ? error.message : String(error),
    });
    return finish("failed_checks", "Không đọc được bảng phí trong file.");
  }

  const catalog = await store.getCatalog(platform);
  const currentEffectiveFrom =
    currentSource?.effectiveFrom ?? catalog.map((row) => row.effectiveFrom).sort().at(-1) ?? "";
  checks.push(
    checkTableShape(table),
    checkAudienceAndDate(table, currentEffectiveFrom),
    checkOverlap(table, catalog),
  );
  const failed = checks.filter((check) => !check.passed);
  if (failed.length > 0) {
    return finish("failed_checks", `Không qua ${failed.length}/5 lớp kiểm tra, không tạo đề xuất.`);
  }

  const title = uploadedName ? `${table.title} (file tải lên: ${uploadedName})` : table.title;
  const source = { platform, url, contentHash, title, effectiveFrom: table.effectiveFrom };
  const changes = diffFeeRows(catalog, table.rows);
  if (changes.length === 0) {
    await store.saveSource(source);
    return finish("no_relevant_changes", `File mới (áp dụng từ ${table.effectiveFrom}) không đổi phí các ngành của app.`);
  }

  await store.saveProposals({ platform, source, changes });
  return finish("proposed", `Có ${changes.length} thay đổi chờ duyệt (áp dụng từ ${table.effectiveFrom}).`, changes.length);
}

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 20_000;

/** Tải file qua HTTPS; chặn chuyển hướng sang tên miền khác và file quá lớn. */
export async function downloadFeeFile(url: string, platform: CatalogPlatform): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), redirect: "follow" });
  if (!response.ok) throw new Error(`máy chủ trả mã ${response.status}`);
  if (!checkHost(response.url || url, platform).passed) throw new Error("bị chuyển hướng sang tên miền khác");
  const size = Number(response.headers.get("content-length") ?? 0);
  if (size > MAX_PDF_BYTES) throw new Error("file quá lớn");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_PDF_BYTES) throw new Error("file quá lớn");
  return bytes;
}
