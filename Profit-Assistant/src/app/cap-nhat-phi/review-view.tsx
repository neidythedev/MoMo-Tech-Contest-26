"use client";

import AppFrame from "../app-frame";
import { useEffect, useState, type FormEvent } from "react";
import type { FeeAnnouncementSearch } from "@/lib/agents/fee-announcements";
import type { CatalogPlatform } from "@/lib/fees/catalog";
import type { FeeCheckReport, FeeCheckStatus, FeeSource } from "@/lib/fees/updates/types";
import type { FeeCheckLog, PendingFeeChange } from "@/lib/fees/updates/store";
import "./review.css";

type Status =
  | { configured: false }
  | { configured: true; source: FeeSource | null; recentChecks: FeeCheckLog[]; pending: PendingFeeChange[] };

const STATUS_LABELS: Record<FeeCheckStatus, string> = {
  unchanged: "Không đổi",
  awaiting_review: "Đang chờ duyệt",
  proposed: "Có đề xuất mới",
  no_relevant_changes: "File mới, phí không đổi",
  failed_checks: "Không qua kiểm tra",
  error: "Lỗi",
};

const KIND_LABELS: Record<PendingFeeChange["kind"], string> = {
  changed: "Đổi phí",
  added: "Ngành mới",
  removed: "Không còn trong bảng mới",
};

/** Bản cũ lưu mật khẩu admin vào sessionStorage; giờ không lưu nữa, chỉ xoá cái còn sót. */
const LEGACY_TOKEN_KEY = "fee-admin-token";

const PLATFORM_LABELS: Record<CatalogPlatform, string> = { shopee: "Shopee", tiktok: "TikTok Shop" };

const percent = (rate: number | null) =>
  rate === null ? "—" : `${(rate * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
const label = (change: PendingFeeChange) =>
  [change.level1, change.level2, change.level3].filter(Boolean).join(" › ");

async function loadStatus(platform: CatalogPlatform): Promise<Status> {
  const response = await fetch(`/api/fees/updates?platform=${platform}`, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Không đọc được tình trạng cập nhật phí.");
  return data as Status;
}

export default function ReviewView() {
  const [platform, setPlatform] = useState<CatalogPlatform>("shopee");
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [report, setReport] = useState<FeeCheckReport | null>(null);
  const [search, setSearch] = useState<FeeAnnouncementSearch | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const canAct = !busy && token.trim() !== "";

  useEffect(() => sessionStorage.removeItem(LEGACY_TOKEN_KEY), []);

  useEffect(() => {
    let active = true;
    loadStatus(platform)
      .then((loaded) => active && setStatus(loaded))
      .catch((error: Error) => active && setMessage(error.message));
    return () => {
      active = false;
    };
  }, [platform]);

  async function refresh() {
    setStatus(await loadStatus(platform));
    setSelected(new Set());
  }

  /**
   * Gọi API cần quyền admin; lỗi thì hiện lời nhắn, không làm sập trang.
   * Mật khẩu chỉ nằm trong ô nhập, không lưu lại: tải lại trang là phải nhập lại.
   */
  async function adminCall<T>(path: string, body: unknown, busyText: string): Promise<T | null> {
    const adminToken = token.trim();
    if (!adminToken) {
      setMessage("Nhập mật khẩu admin trước.");
      return null;
    }
    const isForm = body instanceof FormData;
    setBusy(true);
    setMessage(busyText);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: {
          ...(isForm ? {} : { "Content-Type": "application/json" }),
          Authorization: `Bearer ${adminToken}`,
        },
        body: isForm ? body : JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Yêu cầu không thành công.");
      setMessage("");
      return data as T;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yêu cầu không thành công.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function runCheck(url?: string) {
    const result = await adminCall<FeeCheckReport>(
      "/api/fees/updates/check",
      { platform, url },
      "Agent đang tải và đọc file biểu phí (có thể mất vài chục giây)...",
    );
    if (result) {
      setReport(result);
      await refresh();
    }
  }

  async function onSubmitFile(event: FormEvent) {
    event.preventDefault();
    if (!pdfFile) return;
    const form = new FormData();
    form.append("platform", platform);
    form.append("file", pdfFile);
    const result = await adminCall<FeeCheckReport>(
      "/api/fees/updates/upload",
      form,
      "Agent đang đọc file PDF vừa tải lên (có thể mất vài chục giây)...",
    );
    if (result) {
      setReport(result);
      await refresh();
    }
  }

  async function findAnnouncements() {
    const result = await adminCall<FeeAnnouncementSearch>(
      "/api/fees/updates/announcements",
      {},
      "Gemini đang tìm thông báo phí mới trên Google...",
    );
    if (result) setSearch(result);
  }

  async function review(approve: number[], reject: number[]) {
    const result = await adminCall<{ approved: number; rejected: number }>(
      "/api/fees/updates/review",
      { platform, approve, reject },
      "Đang áp dụng...",
    );
    if (result) {
      setMessage(`Đã duyệt ${result.approved}, bỏ qua ${result.rejected} đề xuất.`);
      await refresh();
    }
  }

  function switchPlatform(next: CatalogPlatform) {
    if (next === platform) return;
    setPlatform(next);
    setStatus(null);
    setReport(null);
    setSearch(null);
    setSelected(new Set());
    setPdfFile(null);
    setMessage("");
  }

  function onSubmitUrl(event: FormEvent) {
    event.preventDefault();
    if (sourceUrl.trim()) void runCheck(sourceUrl.trim());
  }

  const pending = status?.configured ? status.pending : [];
  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <AppFrame>

      <main className="page-wrap">
        <div className="hero-copy">
          <p className="eyebrow">AGENT CẬP NHẬT PHÍ <span>•</span> {PLATFORM_LABELS[platform].toUpperCase()} · SHOP THƯỜNG</p>
          <h1>Cập nhật bảng phí</h1>
          <p className="hero-description">
            Agent tải biểu phí chính thức của sàn, kiểm tra 5 lớp rồi so với bảng đang dùng. Mọi thay đổi chỉ là
            <b> đề xuất</b>: phải có người duyệt thì bảng phí mới đổi.
          </p>
        </div>

        <div className="review-tabs" role="tablist">
          {(Object.keys(PLATFORM_LABELS) as CatalogPlatform[]).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={key === platform} className={key === platform ? "button button-primary" : "button button-outline"} disabled={busy} onClick={() => switchPlatform(key)}>
              {PLATFORM_LABELS[key]}
            </button>
          ))}
        </div>

        {status && !status.configured && (
          <section className="card review-section">
            <h2>Chưa kết nối database</h2>
            <p className="review-muted">
              App đang dùng bảng phí đóng gói sẵn. Để bật chức năng này: tạo Neon trong Vercel → Storage, đặt
              DATABASE_URL, rồi chạy <code>npm run db:setup</code> một lần.
            </p>
          </section>
        )}

        {status?.configured && (
          <>
            <section className="card review-section">
              <h2>File biểu phí đang dùng</h2>
              {status.source ? (
                <p>
                  <b>{status.source.title}</b> · áp dụng từ {status.source.effectiveFrom} ·{" "}
                  <a href={status.source.url} target="_blank" rel="noreferrer">mở nguồn</a>
                </p>
              ) : (
                <p className="review-muted">Chưa ghi nhận file nguồn.</p>
              )}
              <label className="field review-token">
                <span className="field-label">Mật khẩu admin (để kiểm tra và duyệt)</span>
                <input
                  className="text-control"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Nhập mật khẩu để mở các nút bên dưới"
                />
              </label>
              <div className="review-actions">
                <button className="button button-primary" type="button" disabled={!canAct} onClick={() => void runCheck()}>
                  {platform === "tiktok" ? "Tìm file biểu phí mới nhất trên TikTok" : "Kiểm tra lại file đang dùng"}
                </button>
                {platform === "shopee" && (
                  <button className="button button-outline" type="button" disabled={!canAct} onClick={() => void findAnnouncements()}>
                    ✦ Tìm thông báo phí mới (Gemini)
                  </button>
                )}
              </div>
              <form className="review-url" onSubmit={onSubmitUrl}>
                <input
                  className="text-control"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder={`Dán link PDF biểu phí mới của ${PLATFORM_LABELS[platform]}`}
                />
                <button className="button button-outline" type="submit" disabled={!canAct || !sourceUrl.trim()}>
                  Kiểm tra link này
                </button>
              </form>
              <form key={platform} className="review-url" onSubmit={onSubmitFile}>
                <input
                  className="text-control"
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label={`Tải lên file PDF biểu phí của ${PLATFORM_LABELS[platform]}`}
                  onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                />
                <button className="button button-outline" type="submit" disabled={!canAct || !pdfFile}>
                  Kiểm tra file này
                </button>
              </form>
              <p className="review-muted">Không lấy được link thì tải file PDF biểu phí của sàn về máy rồi chọn ở đây.</p>
              {message && <p className="review-message" role="status">{message}</p>}
            </section>

            {search && (
              <section className="card review-section">
                <h2>Kết quả tìm thông báo</h2>
                <p>{search.summary || "Gemini không trả lời."}</p>
                {search.links.length > 0 ? (
                  <ul>
                    {search.links.map((link) => (
                      <li key={link}><a href={link} target="_blank" rel="noreferrer">{link}</a></li>
                    ))}
                  </ul>
                ) : (
                  <p className="review-muted">Không có link trên trang chính thức banhang.shopee.vn.</p>
                )}
                <p className="review-muted">Đây chỉ là gợi ý: mở thông báo, lấy link file PDF rồi dán vào ô phía trên để agent kiểm tra.</p>
              </section>
            )}

            {report && (
              <section className="card review-section">
                <h2>Kết quả lần kiểm tra vừa rồi: {STATUS_LABELS[report.status]}</h2>
                <p>{report.message}</p>
                <ol className="review-checks">
                  {report.checks.map((check) => (
                    <li key={check.label} className={check.passed ? "review-pass" : "review-fail"}>
                      {check.passed ? "✓" : "✗"} <b>{check.label}</b>: {check.detail}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section className="card review-section">
              <div className="review-heading">
                <h2>Đề xuất chờ duyệt ({pending.length})</h2>
                {pending.length > 0 && (
                  <div className="review-actions">
                    <button className="button button-primary" type="button" disabled={!canAct || selected.size === 0} onClick={() => void review([...selected], [])}>
                      Duyệt mục đã chọn ({selected.size})
                    </button>
                    <button className="button button-outline" type="button" disabled={!canAct || selected.size === 0} onClick={() => void review([], [...selected])}>
                      Bỏ qua mục đã chọn
                    </button>
                    <button className="button button-outline" type="button" disabled={!canAct} onClick={() => void review(pending.map((change) => change.id), [])}>
                      Duyệt tất cả
                    </button>
                  </div>
                )}
              </div>
              {pending.length === 0 ? (
                <p className="review-muted">Không có đề xuất nào. Bảng phí đang khớp với file nguồn mới nhất đã kiểm tra.</p>
              ) : (
                <table className="review-table">
                  <thead>
                    <tr><th aria-label="Chọn" /><th>Loại</th><th>Ngành</th><th>Phí cũ</th><th>Phí mới</th><th>Áp dụng từ</th></tr>
                  </thead>
                  <tbody>
                    {pending.map((change) => (
                      <tr key={change.id}>
                        <td><input type="checkbox" checked={selected.has(change.id)} onChange={() => toggle(change.id)} aria-label={`Chọn ${label(change)}`} /></td>
                        <td>{KIND_LABELS[change.kind]}</td>
                        <td>{label(change)}</td>
                        <td>{percent(change.oldRate)}</td>
                        <td><b>{percent(change.newRate)}</b></td>
                        <td><a href={change.sourceUrl} target="_blank" rel="noreferrer">{change.effectiveFrom}</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="card review-section">
              <h2>Các lần kiểm tra gần đây</h2>
              {status.recentChecks.length === 0 ? (
                <p className="review-muted">Chưa có lần kiểm tra nào. Lịch tự động chạy mỗi ngày lúc 8 giờ sáng.</p>
              ) : (
                <ul className="review-log">
                  {status.recentChecks.map((check, index) => (
                    <li key={`${check.createdAt}-${index}`}>
                      <span className="review-time">{check.createdAt}</span> · <b>{STATUS_LABELS[check.status]}</b> · {check.message}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </AppFrame>
  );
}
