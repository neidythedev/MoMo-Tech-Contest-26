"use client";

import AppFrame from "../app-frame";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import {
  analyzePortfolio,
  BREAKDOWN_KEYS,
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
type ChartPart = { key: string; label: string; value: number; color: string };

const SAMPLE_URL = "/mau-bang-hang.csv";
const money = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${Math.round(value).toLocaleString("vi-VN")}đ`;
const percent = (value: number) => `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${money(Math.abs(value))}`;

/** Từng dòng phí đúng theo kết quả calculateOrder; màu khai báo trong dashboard.css. */
const FLOW_PARTS = [
  { key: "cost", label: "Giá vốn", pick: (b: MoneyBreakdown) => b.cost, color: "#d59a16" },
  { key: "platform", label: "Phí sàn theo ngành", pick: (b: MoneyBreakdown) => b.platformFee, color: "#168a61" },
  { key: "payment", label: "Phí thanh toán", pick: (b: MoneyBreakdown) => b.paymentFee, color: "#579e86" },
  { key: "fixed", label: "Phí cố định mỗi đơn", pick: (b: MoneyBreakdown) => b.fixedFee, color: "#687b72" },
  { key: "voucher", label: "Voucher Xtra", pick: (b: MoneyBreakdown) => b.voucherXtra, color: "#d29017" },
  { key: "piship", label: "PiShip", pick: (b: MoneyBreakdown) => b.piShip, color: "#e2b448" },
  { key: "tax", label: "Thuế sàn khấu trừ", pick: (b: MoneyBreakdown) => b.tax, color: "#a46bd0" },
  { key: "ads", label: "Quảng cáo / affiliate", pick: (b: MoneyBreakdown) => b.advertising, color: "#e87ba4" },
  { key: "shipping", label: "Ship shop chịu và COD", pick: (b: MoneyBreakdown) => b.shippingAndCod, color: "#4786c8" },
  { key: "profit", label: "Lãi ròng", pick: (b: MoneyBreakdown) => b.profit, color: "#008300" },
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
  const { fees, categories } = await fetchPortfolioFees(products);
  products.forEach((product, index) => { product.category = categories[index]; });
  return { fileName, products, fees };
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
    <AppFrame className="dash-root">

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
                : "Cột cần có: Tên món hàng, Giá nhập, Giá bán (hoặc % lãi mong muốn), Số lượng. Có thể thêm Ngành hàng (Thời trang, Văn phòng phẩm, Làm đẹp); nếu để trống, Gemini sẽ phân loại."}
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
              <h2>Dòng tiền và cơ cấu chi phí</h2>
              <p className="dash-sub">Ước tính từ bảng CSV, không phải lịch sử đơn đã chốt. Chọn kịch bản rồi bấm vào luồng hoặc lát cắt để xem số tiền và tỷ trọng.</p>
              <MoneyFlow analysis={analysis} onTip={showTip} onLeave={hideTip} />
            </section>

            <section className="card dash-panel">
              <div className="dash-panel-head">
                <div>
                  <h2>Tổng lãi từng món trên hai sàn</h2>
                  <p className="dash-sub">Mỗi dòng một món, sắp theo lãi ở sàn tốt hơn. Bấm hoặc rê chuột để xem kết quả từng sàn.</p>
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
    </AppFrame>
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

function PlotlySankey({ revenue, profit, parts, onSelect }: { revenue: number; profit: number; parts: ChartPart[]; onSelect: (key: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const graph = useMemo(() => {
    const cost = parts.find((part) => part.key === "cost")?.value ?? 0;
    const expenses = parts.filter((part) => part.key !== "cost" && part.key !== "profit" && part.value > 0);
    const deficit = Math.max(0, -profit);
    const inflow = deficit > 0 ? cost + expenses.reduce((sum, part) => sum + part.value, 0) : revenue;
    const outputs = [...(cost > 0 ? [{ key: "cost", label: "Giá vốn", value: cost, color: "#d59a16" }] : []), ...expenses];
    if (profit > 0) outputs.push({ key: "profit", label: "Lãi ròng", value: profit, color: "#168a61" });
    const balanced = deficit > 0 || cost >= revenue
      ? { nodes: [{ key: "source", label: deficit > 0 ? "Doanh thu + bù lỗ" : "Doanh thu", value: inflow, color: "#173f34" }, ...outputs], links: outputs.map((part, index) => ({ source: 0, target: index + 1, value: part.value, key: part.key, color: part.color })) }
      : {
          nodes: [
            { key: "source", label: "Doanh thu", value: revenue, color: "#173f34" },
            { key: "after-cost", label: "Sau giá vốn", value: revenue - cost, color: "#168a61" },
            ...outputs,
          ],
          links: [
            ...(cost > 0 ? [{ source: 0, target: 2, value: cost, key: "cost", color: "#d59a16" }] : []),
            { source: 0, target: 1, value: revenue - cost, key: "after-cost", color: "#168a61" },
            ...outputs.filter((part) => part.key !== "cost").map((part, index) => ({ source: 1, target: 2 + (cost > 0 ? 1 : 0) + index, value: part.value, key: part.key, color: part.color })),
          ],
        };
    const leafKeys = balanced.nodes.filter((node) => node.key !== "source" && node.key !== "after-cost").map((node) => node.key);
    const y = balanced.nodes.map((node) => {
      if (node.key === "source") return 0.08;
      if (node.key === "after-cost") return 0.52;
      if (node.key === "cost") return 0;
      const index = leafKeys.indexOf(node.key);
      return Math.min(0.9, 0.54 + (index / Math.max(1, leafKeys.length - 1)) * 0.36);
    });
    return { ...balanced, y, deficit };
  }, [revenue, profit, parts]);

  useEffect(() => {
    const target = host.current;
    if (!target) return;
    let cancelled = false;
    let plot: import("plotly.js-dist-min").PlotlyHTMLElement | undefined;
    setChartError(null);
    void import("plotly.js-dist-min").then(async (module) => {
      if (cancelled) return;
      const Plotly = module.default;
      const nodeKeys = graph.nodes.map((node) => node.key);
      const trace: import("plotly.js-dist-min").Data = {
        type: "sankey",
        orientation: "h",
        arrangement: "snap",
        valueformat: ",.0f",
        valuesuffix: " đ",
        node: {
          pad: 18,
          thickness: 36,
          line: { color: "rgba(31, 58, 49, .28)", width: 1 },
          label: graph.nodes.map((node) => `${node.label}<br>${money(node.value)}`),
          color: graph.nodes.map((node) => node.color),
          y: graph.y,
          customdata: nodeKeys,
          sort: "input",
          hovertemplate: "%{label}<br>%{value:,.0f} đ<extra></extra>",
        },
        link: {
          source: graph.links.map((link) => link.source),
          target: graph.links.map((link) => link.target),
          value: graph.links.map((link) => link.value),
          label: graph.links.map((link) => link.key),
          customdata: graph.links.map((link) => link.key),
          sort: "input",
          color: graph.links.map((link) => {
            const hex = link.color.replace("#", "");
            const red = Number.parseInt(hex.slice(0, 2), 16);
            const green = Number.parseInt(hex.slice(2, 4), 16);
            const blue = Number.parseInt(hex.slice(4, 6), 16);
            return `rgba(${red}, ${green}, ${blue}, .4)`;
          }),
          hovertemplate: "%{label}<br>%{value:,.0f} đ<extra></extra>",
        },
      };
      const layout: Partial<import("plotly.js-dist-min").Layout> = {
        autosize: true,
        height: 560,
        margin: { l: 20, r: 175, t: 78, b: 24 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: { family: "inherit", size: 12, color: "#29463b" },
      };
      const config: Partial<import("plotly.js-dist-min").Config> = { responsive: true, displayModeBar: false, scrollZoom: false };
      await Plotly.newPlot(target, [trace], layout, config);
      // React Strict Mode can cancel the first effect while Plotly is still drawing.
      // Do not purge here: a newer effect may already be rendering into the same host.
      if (cancelled) return;
      const graphDiv = target as unknown as import("plotly.js-dist-min").PlotlyHTMLElement;
      if (typeof graphDiv.on === "function") {
        plot = graphDiv;
        graphDiv.on("plotly_click", (event) => {
          const value = event.points[0]?.customdata;
          const key = typeof value === "string" ? value : null;
          if (key && key !== "source" && key !== "after-cost") onSelect(key);
        });
      }
    }).catch((error: unknown) => {
      if (!cancelled) {
        console.error("dashboard: Plotly Sankey render failed", error);
        setChartError("Không thể hiển thị biểu đồ. Hãy tải lại trang.");
      }
    });
    return () => { cancelled = true; if (plot) import("plotly.js-dist-min").then((module) => module.default.purge(target)); };
  }, [graph, onSelect]);

  return <div className="dash-plotly-frame"><div ref={host} className="dash-plotly-sankey" aria-label="Sankey doanh thu và chi phí" />{chartError && <p className="dash-chart-error" role="alert">{chartError}</p>}</div>;
}

function MoneyFlow({ analysis, onTip, onLeave }: { analysis: PortfolioAnalysis } & TipHandlers) {
  type ChartMode = CatalogPlatform | "bestMix";
  const [platform, setPlatform] = useState<ChartMode>("bestMix");
  const [selectedKey, setSelectedKey] = useState<string>("profit");
  const mixBreakdown = useMemo(() => analysis.products.reduce<MoneyBreakdown>((sum, product) => {
    if (!product.best) return sum;
    const result = product.results[product.best];
    if (!result) return sum;
    for (const key of BREAKDOWN_KEYS) sum[key] += result.unit[key] * product.input.quantity;
    return sum;
  }, { cost: 0, platformFee: 0, paymentFee: 0, fixedFee: 0, voucherXtra: 0, piShip: 0, tax: 0, advertising: 0, shippingAndCod: 0, profit: 0 }), [analysis.products]);
  const totals = useMemo(() => platform === "bestMix"
    ? { revenue: analysis.bestMix.revenue, profit: analysis.bestMix.profit, breakdown: mixBreakdown }
    : analysis.totals[platform], [analysis, mixBreakdown, platform]);
  const platformLabel = platform === "bestMix" ? "Chọn sàn tối ưu từng món" : PLATFORM_NAMES[platform];
  type ChartPart = { key: string; label: string; value: number; color: string };
  const parts: ChartPart[] = useMemo(() => FLOW_PARTS.map((part) => ({ key: part.key, label: part.label, value: part.pick(totals.breakdown), color: part.color })), [totals.breakdown]);
  const loss = Math.max(0, -totals.profit);
  const selected: ChartPart = selectedKey === "loss" && loss > 0
    ? { key: "loss", label: "Lỗ ròng", value: loss, color: "#cf483d" }
    : parts.find((part) => part.key === selectedKey) ?? parts[parts.length - 1]!;
  const selectedShare = totals.revenue > 0 ? selected.value / totals.revenue : 0;
  const select = useCallback((key: string) => setSelectedKey(key), []);
  const handleKey = (event: KeyboardEvent<SVGElement>, key: string) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(key); }
  };
  const pieParts: ChartPart[] = parts.filter((part) => part.key !== "profit" && part.value > 0);
  const expenseTotal = pieParts.reduce((sum, part) => sum + part.value, 0);
  if (totals.profit > 0) pieParts.push({ ...FLOW_PARTS[FLOW_PARTS.length - 1], value: totals.profit });
  if (loss > 0) pieParts.push({ key: "loss", label: "Lỗ ròng", value: loss, color: "#cf483d" });
  const pieTotal = pieParts.reduce((sum, part) => sum + part.value, 0);
  const pie = pieParts.reduce<{ parts: (ChartPart & { start: number; end: number })[]; angle: number }>(
    (result, part) => {
      const end = result.angle + (pieTotal > 0 ? (part.value / pieTotal) * Math.PI * 2 : 0);
      result.parts.push({ ...part, start: result.angle, end });
      return { parts: result.parts, angle: end };
    },
    { parts: [], angle: -Math.PI / 2 },
  ).parts;
  const arc = (start: number, end: number) => {
    const radius = 86;
    if (end - start >= Math.PI * 2 - 1e-6) return `M 110 24 A ${radius} ${radius} 0 1 1 110 196 A ${radius} ${radius} 0 1 1 110 24 Z`;
    const point = (a: number) => [110 + radius * Math.cos(a), 110 + radius * Math.sin(a)];
    const [x1, y1] = point(start); const [x2, y2] = point(end);
    const large = end - start > Math.PI ? 1 : 0;
    return `M 110 110 L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
  };
  return (
    <div className="dash-flow">
      <div className="dash-chart-tabs" role="tablist" aria-label="Chọn kịch bản để xem biểu đồ">
        {(["bestMix", ...PLATFORMS] as ChartMode[]).map((item) => <button key={item} type="button" role="tab" aria-selected={platform === item} className={platform === item ? "is-active" : ""} onClick={() => { setPlatform(item); setSelectedKey("profit"); }}>{item === "bestMix" ? "Tối ưu từng món" : PLATFORM_NAMES[item]}</button>)}
      </div>
      <div className="dash-chart-grid">
        <div className="dash-sankey-wrap">
          <div className="dash-chart-units">ĐƠN VỊ: VNĐ (ĐỒNG) <span>{platformLabel}</span></div>
          <PlotlySankey revenue={totals.revenue} profit={totals.profit} parts={parts} onSelect={select} />
          {loss > 0 && <p className="dash-chart-note">Tổng tiền vào đã gồm phần bù lỗ {money(loss)} để cân bằng với các khoản chi trong biểu đồ.</p>}
        </div>
        <div className="dash-donut-panel">
          <h3>Cơ cấu dòng tiền</h3>
          <p className="dash-sub">Bấm vào một lát để ghim số liệu.</p>
          <div className="dash-donut-layout">
            <svg viewBox="0 0 220 220" className="dash-donut" role="group" aria-label="Biểu đồ tròn cơ cấu doanh thu">
              {pie.map((part) => <path key={part.key} d={arc(part.start, part.end)} fill={part.color} stroke="#fff" strokeWidth="2" role="button" tabIndex={0} aria-label={`${part.label} ${money(part.value)}`} aria-pressed={selectedKey === part.key} onClick={() => select(part.key)} onKeyDown={(event) => handleKey(event, part.key)} onMouseMove={(event) => onTip(event, part.label, [`${money(part.value)} · ${percent(totals.revenue ? part.value / totals.revenue : 0)} doanh thu`])} onMouseLeave={onLeave} className="dash-pie-slice" />)}
              <circle cx="110" cy="110" r="53" fill="white" pointerEvents="none" />
              <text x="110" y="105" textAnchor="middle" className="dash-donut-center-label">{selected.label}</text>
              <text x="110" y="127" textAnchor="middle" className="dash-donut-center-value">{money(selected.value)}</text>
            </svg>
            <ul className="dash-chart-legend">
              {pie.map((part) => <li key={part.key}><button type="button" className={selectedKey === part.key ? "is-active" : ""} onClick={() => select(part.key)}><i style={{ backgroundColor: part.color }} /> <span>{part.label}</span><b>{money(part.value)}</b></button></li>)}
            </ul>
          </div>
        </div>
      </div>
      <div className="dash-selection" aria-live="polite">
        <span className="dash-selection-mark" style={{ backgroundColor: selected.color }} />
        <div><small>ĐANG CHỌN · {platformLabel}</small><b>{selected.label}</b></div>
        <strong>{money(selected.value)}</strong>
        <span>{percent(selectedShare)} doanh thu</span>
      </div>
      <p className="dash-flow-detail">Tổng chi phí gồm {money(expenseTotal)}; doanh thu {money(totals.revenue)}; {totals.profit >= 0 ? `lãi ròng ${money(totals.profit)}` : `lỗ ròng ${money(-totals.profit)}`}.</p>
    </div>
  );
}

function ProductChart({ analysis, onTip, onLeave }: { analysis: PortfolioAnalysis } & TipHandlers) {
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const bestTotal = (product: ProductResult) => (product.best ? product.results[product.best]!.totalProfit : -Infinity);
  const products = [...analysis.products].filter((product) => product.best).sort((a, b) => bestTotal(b) - bestTotal(a));
  const selectedProduct = products.find((product) => product.input.name === selectedName) ?? null;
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
            className={`dash-db-row dash-db-button${selectedName === product.input.name ? " is-active" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={selectedName === product.input.name}
            onClick={() => setSelectedName(product.input.name)}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedName(product.input.name); } }}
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
      {selectedProduct && <div className="dash-product-selection" aria-live="polite"><b>{selectedProduct.input.name}</b><span>{selectedProduct.input.quantity.toLocaleString("vi-VN")} món · giá vốn {money(selectedProduct.input.cost)} / món · giá bán {PLATFORMS.map((platform) => `${PLATFORM_NAMES[platform]} ${money(selectedProduct.results[platform]?.price)}`).join(" · ")}</span><strong>{PLATFORMS.map((platform) => `${PLATFORM_NAMES[platform]} ${money(selectedProduct.results[platform]?.totalProfit)} tổng lãi`).join(" · ")}</strong></div>}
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
