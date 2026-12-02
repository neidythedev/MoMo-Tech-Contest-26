import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { bundledCatalog, type FeeCatalogRow } from "@/lib/fees/catalog";
import { readShopeeFeePdf } from "@/lib/fees/updates/shopee-pdf";
import type { FeeCheckReport, FeeSource, FeeUpdateStore, NewProposals } from "@/lib/fees/updates/types";
import { checkFeeSource, checkUploadedFeeFile, type FeeUpdateDeps } from "./fee-update";

const PDF_URL = "https://mms.file.susercontent.com/api/v4/11195002/mms/vn-11195002-bmlg2-mrk2735xcsg73b";
const pdfBytes = new Uint8Array(
  readFileSync(new URL("../fees/updates/__fixtures__/shopee-non-mall-2026-05-23.pdf", import.meta.url)),
);

/** Lưu trữ trong bộ nhớ thay cho database. */
function memoryStore(catalog: FeeCatalogRow[] = [...bundledCatalog]) {
  const state = {
    source: null as FeeSource | null,
    proposals: null as NewProposals | null,
    reports: [] as FeeCheckReport[],
  };
  const store: FeeUpdateStore = {
    getCatalog: async (platform) => catalog.filter((row) => row.platform === platform),
    getSource: async () => state.source,
    hasPendingProposals: async (_platform, hash) => state.proposals?.source.contentHash === hash,
    saveProposals: async (proposals) => void (state.proposals = proposals),
    saveSource: async (source) => void (state.source = source),
    recordCheck: async (report) => void state.reports.push(report),
  };
  return { store, state };
}

const deps = (store: FeeUpdateStore, overrides: Partial<FeeUpdateDeps> = {}): FeeUpdateDeps => ({
  store,
  download: async () => pdfBytes,
  readTable: readShopeeFeePdf,
  ...overrides,
});

describe("checkFeeSource", () => {
  it("file chính thức hiện tại: qua 5 lớp kiểm tra, không đổi phí, lưu làm file đang dùng", async () => {
    const { store, state } = memoryStore();
    const report = await checkFeeSource("shopee", PDF_URL, deps(store));
    expect(report.status).toBe("no_relevant_changes");
    expect(report.checks).toHaveLength(5);
    expect(report.checks.every((check) => check.passed)).toBe(true);
    expect(state.source).toMatchObject({ url: PDF_URL, effectiveFrom: "2026-05-23" });
    expect(state.reports).toEqual([report]);
  });

  it("chạy lại với cùng file: dừng ngay ở bước so dấu vân tay", async () => {
    const { store } = memoryStore();
    await checkFeeSource("shopee", PDF_URL, deps(store));
    const readTable = vi.fn(readShopeeFeePdf);
    const report = await checkFeeSource("shopee", PDF_URL, deps(store, { readTable }));
    expect(report.status).toBe("unchanged");
    expect(readTable).not.toHaveBeenCalled();
  });

  it("bảng đang dùng lệch với PDF: tạo đề xuất, không tự sửa bảng phí", async () => {
    const catalog = bundledCatalog.map((row) => (row.id === "sp-0577" ? { ...row, rate: 0.15 } : row));
    const { store, state } = memoryStore(catalog);
    const report = await checkFeeSource("shopee", PDF_URL, deps(store));
    expect(report).toMatchObject({ status: "proposed", changeCount: 1 });
    expect(state.proposals?.changes).toEqual([
      expect.objectContaining({ kind: "changed", currentId: "sp-0577", oldRate: 0.15, newRate: 0.155 }),
    ]);
    expect(catalog.find((row) => row.id === "sp-0577")?.rate).toBe(0.15);
    expect(state.source).toBeNull();

    const again = await checkFeeSource("shopee", PDF_URL, deps(store));
    expect(again.status).toBe("awaiting_review");
  });

  it("link ngoài tên miền chính thức: không tải file", async () => {
    const download = vi.fn(async () => pdfBytes);
    const report = await checkFeeSource("shopee", "https://blog.example.com/phi.pdf", deps(memoryStore().store, { download }));
    expect(report.status).toBe("failed_checks");
    expect(download).not.toHaveBeenCalled();
  });

  it("không tải được hoặc không phải PDF hoặc không đọc được bảng: báo rõ, không đề xuất", async () => {
    const failingDownload = await checkFeeSource(
      "shopee",
      PDF_URL,
      deps(memoryStore().store, { download: async () => Promise.reject(new Error("timeout")) }),
    );
    expect(failingDownload).toMatchObject({ status: "error", message: expect.stringContaining("timeout") });

    const html = await checkFeeSource(
      "shopee",
      PDF_URL,
      deps(memoryStore().store, { download: async () => new TextEncoder().encode("<html></html>") }),
    );
    expect(html.status).toBe("failed_checks");

    const unreadable = await checkFeeSource(
      "shopee",
      PDF_URL,
      deps(memoryStore().store, { readTable: async () => Promise.reject(new Error("không có cột ngành")) }),
    );
    expect(unreadable).toMatchObject({ status: "failed_checks" });
    expect(unreadable.checks.at(-1)).toMatchObject({ passed: false, detail: "không có cột ngành" });
  });
});

describe("checkUploadedFeeFile", () => {
  const upload = (bytes: Uint8Array) => ({ fileName: "bieu-phi.pdf", bytes, sourcePage: "https://banhang.shopee.vn/edu" });

  it("file PDF tải lên lệch bảng đang dùng: qua 5 lớp, tạo đề xuất, ghi nguồn là trang chính thức", async () => {
    const catalog = bundledCatalog.map((row) => (row.id === "sp-0577" ? { ...row, rate: 0.15 } : row));
    const { store, state } = memoryStore(catalog);
    const report = await checkUploadedFeeFile("shopee", upload(pdfBytes), { store, readTable: readShopeeFeePdf });
    expect(report).toMatchObject({ status: "proposed", changeCount: 1, url: "https://banhang.shopee.vn/edu" });
    expect(report.checks).toHaveLength(5);
    expect(report.checks.every((check) => check.passed)).toBe(true);
    expect(state.proposals?.source.title).toContain("(file tải lên: bieu-phi.pdf)");
    expect(state.reports).toEqual([report]);
  });

  it("file tải lên không phải PDF: dừng ở lớp 2, không đề xuất", async () => {
    const { store, state } = memoryStore();
    const report = await checkUploadedFeeFile("shopee", upload(new TextEncoder().encode("<html></html>")), {
      store,
      readTable: readShopeeFeePdf,
    });
    expect(report).toMatchObject({ status: "failed_checks", message: "File tải lên không phải PDF." });
    expect(state.proposals).toBeNull();
  });
});
