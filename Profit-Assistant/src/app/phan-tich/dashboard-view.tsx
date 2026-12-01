"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  analyzePortfolio,
  DEFAULT_ASSUMPTIONS,
  PLATFORM_NAMES,
  PLATFORMS,
  resultCsvRows,
  type Assumptions,
  type InsightTone,
  type MoneyBreakdown,
  type PortfolioAnalysis,
  type ProductResult,
} from "@/lib/portfolio/analyze";
import { analysisSummary, fetchPortfolioFees, PORTFOLIO_STORAGE_KEY, type StoredPortfolio } from "@/lib/portfolio/client";
import { parseProductCsv, toCsv, type ProductInput } from "@/lib/portfolio/csv";
import type { PlatformFees, ProductFee } from "@/lib/portfolio/fee-lookup";
import type { CatalogPlatform } from "@/lib/fees/catalog";
import "./dashboard.css";

type Source = { fileName: string; products: ProductInput[]; fees: PlatformFees[] };
type Tip = { x: number; y: number; title: string; lines: string[] } | null;

const SAMPLE_URL = "/mau-bang-hang.csv";
const money = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${Math.round(value).toLocaleString("vi-VN")}đ`;
const percent = (value: number) => `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${money(Math.abs(value))}`;

/** Các phần của doanh thu trong biểu đồ "100.000đ đi đâu". Màu theo vai trò, khai báo trong dashboard.css. */
const FLOW_PARTS = [
  { key: "cost", label: "Giá vốn", pick: (b: MoneyBreakdown) => b.cost },
  { key: "platform", label: "Phí sàn theo ngành", pick: (b: MoneyBreakdown) => b.platformFee },
  { key: "other", label: "Phí thanh toán, phí đơn, thuế", pick: (b: MoneyBreakdown) => b.paymentFee + b.fixedFee + b.tax },
  { key: "marketing", label: "Quảng cáo, ship bù", pick: (b: MoneyBreakdown) => b.marketing },
  { key: "profit", label: "Lãi ròng", pick: (b: MoneyBreakdown) => b.profit },
] as const;

const TONE_ICON: Record<InsightTone, string> = { good: "✓", warning: "!", info: "i" };
const TONE_LABEL: Record<InsightTone, string> = { good: "Cơ hội", warning: "Cần xử lý", info: "Đáng chú ý" };
const TONE_ORDER: Record<InsightTone, number> = { warning: 0, good: 1, info: 2 };

async function readStored(): Promise<StoredPortfolio | null> {
  const raw = sessionStorage.getItem(PORTFOLIO_STORAGE_KEY);
  return raw ? (JSON.parse(raw) as StoredPortfolio) : null;
}

async function loadSource(text: string, fileName: string): Promise<Source> {
  const products = parseProductCsv(text);
  return { fileName, products, fees: await fetchPortfolioFees(products) };
}

function downloadText(content: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export default function DashboardView() {
  const [source, setSource] = useState<Source | null>(null);
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [plan, setPlan] = useState<{ text: string; source: "gemini" | "template" } | null>(null);
  const [tip, setTip] = useState<Tip>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Mở lại bảng hàng vừa gửi trong ô chat (nếu có).
  useEffect(() => {
    let active = true;
    readStored()
      .then((stored) => (stored ? loadSource(stored.text, stored.fileName) : null))
      .then((loaded) => active && loaded && setSource(loaded))
      .catch((error: Error) => active && setMessage(error.message))
      .finally(() => active && setBusy(false));
    return () => {
      active = false;
    };
  }, []);

  const analysis = useMemo(
    () => (source ? analyzePortfolio(source.products, source.fees, assumptions) : null),
    [source, assumptions],
  );

  async function applyText(text: string, fileName: string) {
    setBusy(true);
    setMessage("Đang dò phí từng món trên Shopee và TikTok Shop...");
    setPlan(null);
    try {
      setSource(await loadSource(text, fileName));
      sessionStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify({ fileName, text } satisfies StoredPortfolio));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không đọc được file.");
    } finally {
      setBusy(false);
    }
  }

  async function loadSample() {
    const response = await fetch(SAMPLE_URL);
    await applyText(await response.text(), "mau-bang-hang.csv");
  }

  async function onFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 2 * 1024 * 1024) {
      setMessage("Chọn file .csv nhỏ hơn 2 MB.");
      return;
    }
    await applyText(await file.text(), file.name);
  }

  async function askPlan(current: PortfolioAnalysis) {
    const fallback = current.insights.map((insight) => `• ${insight.title}. ${insight.detail}`).join("\n");
    setPlan({ text: "Gemini đang đọc số liệu...", source: "template" });
    try {
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "strategy", summary: analysisSummary(current), fallback }),
      });
      const data = await response.json();
      setPlan(
        response.ok && typeof data.message === "string"
          ? { text: data.message, source: data.source === "gemini" ? "gemini" : "template" }
          : { text: fallback, source: "template" },
      );
    } catch {
      setPlan({ text: fallback, source: "template" });
    }
  }

  const showTip = (event: MouseEvent, title: string, lines: string[]) =>
    setTip({ x: event.clientX, y: event.clientY, title, lines });
  const hideTip = () => setTip(null);

  return (
    <div className="app-shell dash-root">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Về trang tính lãi">
          <span className="brand-mark" aria-hidden="true">₫</span>
          <span className="brand-name">tính lãi <b>thật</b></span>
        </Link>
        <Link className="dash-back" href="/">← Về máy tính lãi</Link>
      </header>

      <main className="page-wrap">
        <div className="hero-copy dash-hero">
          <p className="eyebrow">PHÂN TÍCH BẢNG HÀNG <span>•</span> SHOPEE · TIKTOK SHOP</p>
          <h1>Bảng hàng này lời bao nhiêu?</h1>
          <p className="hero-description">
            Tải file hàng (tên, giá nhập, giá bán, số lượng). App dò phí sàn đúng ngành cho từng món, tính mỗi món như một
            đơn riêng trên cả hai sàn, rồi chỉ ra món lời, món lỗ và nên bán ở đâu.
          </p>
        </div>

        <section className="card dash-source">
          <div>
            <b>{source ? source.fileName : "Chưa có bảng hàng"}</b>
            <small>
              {source
                ? `${source.products.length} mặt hàng · phí sàn lấy từ bảng phí chính thức đã duyệt`
                : "Cột cần có: Tên món hàng, Giá nhập, Giá bán (hoặc % lãi mong muốn), Số lượng."}
            </small>
          </div>
          <div className="dash-actions">
            <input ref={fileInput} hidden type="file" accept=".csv,text/csv" onChange={(event) => void onFile(event.target.files?.[0])} />
            <button className="button button-primary" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>Tải file CSV</button>
            <button className="button button-outline" type="button" disabled={busy} onClick={() => void loadSample()}>Dùng bảng hàng mẫu</button>
            <a className="button button-outline" href={SAMPLE_URL} download>File mẫu ↓</a>
            {analysis && (
              <button className="button button-outline" type="button" onClick={() => downloadText(toCsv(resultCsvRows(analysis)), `loi-nhuan-${source!.fileName}`)}>
                Tải kết quả ↓
              </button>
            )}
          </div>
          {message && <p className="dash-message" role="status">{message}</p>}
        </section>

        {analysis && (
          <>
            <AssumptionPanel value={assumptions} onChange={setAssumptions} />
            <Kpis analysis={analysis} />

            <section className="card dash-panel">
              <h2>Nhận xét</h2>
              <p className="dash-sub">Tính từ công thức trên số liệu của bạn; việc cần xử lý xếp trước.</p>
              <ul className="dash-insights">
                {[...analysis.insights]
                  .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
                  .map((insight) => (
                    <li key={insight.id} className={`dash-insight dash-insight-${insight.tone}`}>
                      <span className="dash-insight-icon" aria-hidden="true">{TONE_ICON[insight.tone]}</span>
                      <div>
                        <small>{TONE_LABEL[insight.tone]}</small>
                        <b>{insight.title}</b>
                        <p>{insight.detail}</p>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>

            <section className="card dash-panel">
              <h2>Mỗi 100.000đ doanh thu đi đâu</h2>
              <p className="dash-sub">Bán cả lô trên một sàn. Phần còn lại sau giá vốn và phí là lãi ròng.</p>
              <MoneyFlow analysis={analysis} onTip={showTip} onLeave={hideTip} />
            </section>

            <section className="card dash-panel">
              <div className="dash-panel-head">
                <div>
                  <h2>Tổng lãi từng món trên hai sàn</h2>
                  <p className="dash-sub">Mỗi dòng một món, sắp theo lãi ở sàn tốt hơn. Rê chuột để xem chi tiết.</p>
                </div>
                <Legend items={PLATFORMS.map((platform) => ({ key: platform, label: PLATFORM_NAMES[platform] }))} dot />
              </div>
              <ProductChart analysis={analysis} onTip={showTip} onLeave={hideTip} />
            </section>

            <section className="card dash-panel">
              <div className="dash-panel-head">
                <div>
                  <h2>Kế hoạch bán hàng</h2>
                  <p className="dash-sub">Gemini chỉ diễn giải các con số ở trên, không tự thêm số.</p>
                </div>
                <button className="button button-outline" type="button" onClick={() => void askPlan(analysis)}>✦ Nhờ Gemini lập kế hoạch</button>
              </div>
              {plan && (
                <div className="dash-plan">
                  <p>{plan.text}</p>
                  {plan.source === "template" && <small>Gemini chưa trả lời, đang hiện nhận xét tính từ công thức.</small>}
                </div>
              )}
            </section>

            <section className="card dash-panel">
              <h2>Bảng chi tiết</h2>
              <ProductTable analysis={analysis} />
            </section>
          </>
        )}

        {!analysis && !busy && (
          <section className="card dash-empty">
            <h2>Thử với bảng hàng mẫu</h2>
            <p>10 món thời trang, mỹ phẩm, văn phòng phẩm, có món đang lỗ và món chưa có giá bán, để thấy dashboard hoạt động.</p>
            <button className="button button-primary" type="button" onClick={() => void loadSample()}>Dùng bảng hàng mẫu</button>
          </section>
        )}
      </main>

      {tip && (
        <div className="dash-tip" style={{ left: tip.x + 14, top: tip.y + 14 }} role="tooltip">
          <b>{tip.title}</b>
          {tip.lines.map((line) => <span key={line}>{line}</span>)}
        </div>
      )}
    </div>
  );
}

function AssumptionPanel({ value, onChange }: { value: Assumptions; onChange: (next: Assumptions) => void }) {
  const field = (label: string, key: keyof Assumptions, unit: "%" | "đ", hint: string) => {
    const shown = unit === "%" ? Math.round(value[key] * 1000) / 10 : value[key];
    return (
      <label className="field">
        <span className="field-label">{label}</span>
        <span className="input-wrap">
          <input
            type="number"
            min={0}
            step={unit === "%" ? 0.5 : 1000}
            value={shown}
            onChange={(event) => {
              const number = Math.max(0, Number(event.target.value) || 0);
              onChange({ ...value, [key]: unit === "%" ? Math.min(number, 80) / 100 : number });
            }}
          />
          <span className="input-suffix">{unit}</span>
        </span>
        <span className="field-hint">{hint}</span>
      </label>
    );
  };
  return (
    <section className="card dash-assumptions">
      <b>Thử giả định</b>
      {field("Quảng cáo / affiliate", "adRate", "%", "Tính trên doanh thu mỗi đơn.")}
      {field("Ship shop bù mỗi đơn", "shopShipping", "đ", "Freeship, trợ ship.")}
      {field("Lãi mong muốn mặc định", "targetMargin", "%", "Cho món không ghi % trong file.")}
      {field("Phí thanh toán", "transactionRate", "%", "Mặc định 6%.")}
    </section>
  );
}

function Kpis({ analysis }: { analysis: PortfolioAnalysis }) {
  const losing = analysis.products.filter((product) => product.best && product.results[product.best]!.unitProfit < 0);
  const tiles: { label: string; value: string; sub: ReactNode; tone?: "good" | "bad" }[] = [
    {
      label: "Lãi ròng dự kiến",
      value: money(analysis.bestMix.profit),
      sub: `Biên ${percent(analysis.bestMix.margin)} · món có giá: bán ở sàn lãi hơn; món chưa có giá: sàn bán được rẻ hơn`,
      tone: analysis.bestMix.profit >= 0 ? "good" : "bad",
    },
    {
      label: "Vốn nhập hàng",
      value: money(analysis.capital),
      sub: `${analysis.units.toLocaleString("vi-VN")} món · ${analysis.products.length} mặt hàng`,
    },
    {
      label: "Nếu bán cả lô trên một sàn",
      value: money(Math.max(analysis.totals.shopee.profit, analysis.totals.tiktok.profit)),
      sub: PLATFORMS.map((platform) => `${PLATFORM_NAMES[platform]} ${money(analysis.totals[platform].profit)}`).join(" · "),
    },
    {
      label: "Món đang lỗ",
      value: String(losing.length),
      sub: losing.length ? losing.slice(0, 2).map((product) => product.input.name).join(", ") : "Không có món lỗ",
      tone: losing.length ? "bad" : "good",
    },
  ];
  return (
    <section className="dash-kpis">
      {tiles.map((tile) => (
        <div key={tile.label} className="card dash-kpi">
          <small>{tile.label}</small>
          <b className={tile.tone ? `dash-kpi-${tile.tone}` : undefined}>{tile.value}</b>
          <span>{tile.sub}</span>
        </div>
      ))}
    </section>
  );
}

function Legend({ items, dot = false }: { items: { key: string; label: string }[]; dot?: boolean }) {
  return (
    <ul className="dash-legend">
      {items.map((item) => (
        <li key={item.key}>
          <i className={`${dot ? "dash-dot" : "dash-swatch"} dash-color-${item.key}`} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

type TipHandlers = { onTip: (event: MouseEvent, title: string, lines: string[]) => void; onLeave: () => void };

function MoneyFlow({ analysis, onTip, onLeave }: { analysis: PortfolioAnalysis } & TipHandlers) {
  const rows = PLATFORMS.map((platform) => {
    const totals = analysis.totals[platform];
    const per100k = (amount: number) => (totals.revenue > 0 ? (amount / totals.revenue) * 100_000 : 0);
    const parts = FLOW_PARTS.map((part) => ({ ...part, value: per100k(part.pick(totals.breakdown)) }));
    return { platform, parts, profit: per100k(totals.breakdown.profit) };
  });
  // Lỗ thì chi phí vượt 100.000đ: kéo dài thang để thanh vẫn đúng tỉ lệ.
  const scale = Math.max(100_000, ...rows.map((row) => row.parts.filter((part) => part.key !== "profit").reduce((sum, part) => sum + part.value, 0)));
  return (
    <div className="dash-flow">
      <Legend items={FLOW_PARTS.map((part) => ({ key: part.key, label: part.label }))} />
      {rows.map((row) => (
        <div key={row.platform} className="dash-flow-row">
          <div className="dash-flow-label">
            <b>{PLATFORM_NAMES[row.platform]}</b>
            <span className={row.profit >= 0 ? "dash-kpi-good" : "dash-kpi-bad"}>
              {row.profit >= 0 ? `Lãi ${money(row.profit)}` : `Lỗ ${money(-row.profit)}`}
            </span>
          </div>
          <div className="dash-flow-bar" role="img" aria-label={`${PLATFORM_NAMES[row.platform]}: ${row.parts.map((part) => `${part.label} ${money(part.value)}`).join(", ")}`}>
            {row.parts
              .filter((part) => part.value > 0)
              .map((part) => (
                <span
                  key={part.key}
                  className={`dash-seg dash-color-${part.key}`}
                  style={{ width: `${(part.value / scale) * 100}%` }}
                  onMouseMove={(event) => onTip(event, `${PLATFORM_NAMES[row.platform]} · ${part.label}`, [`${money(part.value)} trên mỗi 100.000đ doanh thu`])}
                  onMouseLeave={onLeave}
                >
                  {part.value / scale > 0.11 && <em>{Math.round(part.value / 1000)}k</em>}
                </span>
              ))}
          </div>
          <p className="dash-flow-detail">
            {row.parts.filter((part) => part.key !== "profit").map((part) => `${part.label} ${money(part.value)}`).join(" · ")}
          </p>
        </div>
      ))}
    </div>
  );
}

function ProductChart({ analysis, onTip, onLeave }: { analysis: PortfolioAnalysis } & TipHandlers) {
  const bestTotal = (product: ProductResult) => (product.best ? product.results[product.best]!.totalProfit : -Infinity);
  const products = [...analysis.products].filter((product) => product.best).sort((a, b) => bestTotal(b) - bestTotal(a));
  const values = products.flatMap((product) => PLATFORMS.map((platform) => product.results[platform]?.totalProfit ?? 0));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const at = (value: number) => `${((value - min) / span) * 100}%`;

  return (
    <div className="dash-dumbbell">
      {products.map((product) => {
        const shopee = product.results.shopee;
        const tiktok = product.results.tiktok;
        const low = Math.min(shopee?.totalProfit ?? 0, tiktok?.totalProfit ?? 0);
        const high = Math.max(shopee?.totalProfit ?? 0, tiktok?.totalProfit ?? 0);
        const best = product.results[product.best!]!;
        const lines = PLATFORMS.map((platform) => {
          const result = product.results[platform];
          return result
            ? `${PLATFORM_NAMES[platform]}: bán ${money(result.price)}, lãi ${money(result.unitProfit)}/món, tổng ${money(result.totalProfit)} (phí sàn ${percent(product.fees[platform].rate)})`
            : `${PLATFORM_NAMES[platform]}: chưa tính được`;
        });
        return (
          <div
            key={product.input.name}
            className="dash-db-row"
            tabIndex={0}
            onMouseMove={(event) => onTip(event, `${product.input.name} · ${product.input.quantity} món`, lines)}
            onMouseLeave={onLeave}
            aria-label={`${product.input.name}. ${lines.join(". ")}`}
          >
            <span className="dash-db-name">{product.input.name}</span>
            <span className="dash-db-track">
              <i className="dash-db-zero" style={{ left: at(0) }} />
              <i className="dash-db-link" style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }} />
              {PLATFORMS.map((platform) =>
                product.results[platform] ? (
                  <i key={platform} className={`dash-dot dash-db-dot dash-color-${platform}`} style={{ left: at(product.results[platform]!.totalProfit) }} />
                ) : null,
              )}
            </span>
            <span className={best.totalProfit >= 0 ? "dash-db-value" : "dash-db-value dash-kpi-bad"}>
              {money(best.totalProfit)}
              <small>
                {PLATFORM_NAMES[product.best!]}
                {product.bestAdvantage > 0 &&
                  (product.priceSource === "target" ? ` rẻ hơn ${money(product.bestAdvantage)}/món` : ` ${signed(product.bestAdvantage)}`)}
              </small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function FeeCell({ fee }: { fee: ProductFee }) {
  const note = fee.label === "chinh_thuc" ? null : fee.label === "uoc_tinh" ? "ước tính" : "mặc định";
  return (
    <span title={fee.matchedLabel ?? "Chưa khớp ngành trong bảng phí"}>
      {percent(fee.rate)}
      {note && <em className="dash-chip">{note}</em>}
    </span>
  );
}

function ProductTable({ analysis }: { analysis: PortfolioAnalysis }) {
  const profitCell = (product: ProductResult, platform: CatalogPlatform) => {
    const result = product.results[platform];
    if (!result) return <td>—</td>;
    return (
      <td className={result.unitProfit < 0 ? "dash-kpi-bad" : undefined}>
        {money(result.unitProfit)}
        <small>{percent(result.margin)}</small>
      </td>
    );
  };
  return (
    <div className="dash-table-wrap">
      <table className="dash-table">
        <thead>
          <tr>
            <th>Món hàng</th>
            <th>Giá nhập</th>
            <th>SL</th>
            <th>Giá bán</th>
            <th>Phí sàn Shopee</th>
            <th>Phí sàn TikTok</th>
            <th>Lãi/món Shopee</th>
            <th>Lãi/món TikTok</th>
            <th>Nên bán ở</th>
            <th>Giá hoà vốn</th>
            <th>Giá đạt lãi mong muốn</th>
          </tr>
        </thead>
        <tbody>
          {analysis.products.map((product) => {
            const best = product.best ? product.results[product.best] : null;
            return (
              <tr key={product.input.name}>
                <td>{product.input.name}</td>
                <td>{money(product.input.cost)}</td>
                <td>{product.input.quantity}</td>
                <td>
                  {product.priceSource === "file" ? (
                    money(product.input.price)
                  ) : (
                    <span>
                      {PLATFORMS.map((platform) => `${platform === "shopee" ? "S" : "T"} ${money(product.results[platform]?.price)}`).join(" · ")}
                      <em className="dash-chip">gợi ý</em>
                    </span>
                  )}
                </td>
                <td><FeeCell fee={product.fees.shopee} /></td>
                <td><FeeCell fee={product.fees.tiktok} /></td>
                {profitCell(product, "shopee")}
                {profitCell(product, "tiktok")}
                <td>{product.best ? PLATFORM_NAMES[product.best] : "—"}</td>
                <td>{money(best?.breakEvenPrice)}</td>
                <td>{money(best?.targetPrice)} <small>({percent(product.targetMargin)})</small></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
