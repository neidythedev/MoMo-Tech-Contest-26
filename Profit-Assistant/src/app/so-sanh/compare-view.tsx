"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { FeeMatchResult } from "@/lib/agents/fee-matcher";
import {
  summarizeCategories,
  type CatalogCategory,
  type CatalogPlatform,
  type CategoryRates,
  type FeeCatalogRow,
} from "@/lib/fees/catalog";
import "./compare.css";

const PLATFORM_LABELS: Record<CatalogPlatform, string> = {
  shopee: "Shopee",
  tiktok: "TikTok Shop",
};

const CATEGORY_LABELS: Record<CatalogCategory, string> = {
  thoi_trang: "Thời trang",
  van_phong_pham: "Văn phòng phẩm",
  sac_dep: "Sắc đẹp",
};

interface Example {
  label: string;
  platform: CatalogPlatform;
  category: CatalogCategory;
  product: string;
  price: number;
}

const EXAMPLES: Example[] = [
  { label: "Áo khoác nữ trên Shopee", platform: "shopee", category: "thoi_trang", product: "áo khoác nữ", price: 300_000 },
  { label: "Áo khoác (chưa rõ nam/nữ)", platform: "shopee", category: "thoi_trang", product: "áo khoác", price: 300_000 },
  { label: "Quần jean nam trên Shopee", platform: "shopee", category: "thoi_trang", product: "quần jean nam", price: 350_000 },
  { label: "Son môi lì trên TikTok", platform: "tiktok", category: "sac_dep", product: "son môi lì", price: 200_000 },
];

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;
const percent = (rate: number) =>
  `${(rate * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
const rowLabel = (row: FeeCatalogRow) =>
  [row.level1, row.level2, row.level3].filter(Boolean).join(" › ");

/** Tỉ lệ "sau" khi đã có kết quả: dòng khớp, dòng người dùng chọn, hoặc mức ước tính. */
function resolveAfterRate(result: FeeMatchResult, chosen: FeeCatalogRow | null) {
  if (chosen) return { rate: chosen.rate, title: rowLabel(chosen), note: "Bạn đã chọn nhóm này." };
  switch (result.status) {
    case "matched":
      return {
        rate: result.row.rate,
        title: rowLabel(result.row),
        note:
          result.method === "keyword"
            ? "Khớp bằng từ khóa, không tốn lượt AI."
            : "AI chọn nhóm phù hợp; tỉ lệ lấy từ bảng phí chính thức.",
      };
    case "estimate":
      return {
        rate: result.summary.representative,
        title: "Chưa khớp được nhóm cụ thể",
        note: `Tạm dùng mức phổ biến của ngành (${percent(result.summary.min)}–${percent(result.summary.max)}).`,
      };
    case "unknown":
      return result.defaultRate === null
        ? null
        : { rate: result.defaultRate, title: "Ngoài bảng phí", note: result.message };
    case "ambiguous":
      return null;
  }
}

export default function CompareView({ initialRates }: { initialRates: CategoryRates }) {
  const [categoryRates, setCategoryRates] = useState(initialRates);
  const [platform, setPlatform] = useState<CatalogPlatform>("shopee");
  const [category, setCategory] = useState<CatalogCategory>("thoi_trang");
  const [product, setProduct] = useState("áo khoác nữ");
  const [price, setPrice] = useState(300_000);
  const [quantity, setQuantity] = useState(1);
  /** Chữ trong ô khi đang gõ: cho phép xoá trống ô thay vì bị gán lại số cũ. */
  const [priceText, setPriceText] = useState("300000");
  const [quantityText, setQuantityText] = useState("1");
  const [result, setResult] = useState<FeeMatchResult | null>(null);
  const [chosen, setChosen] = useState<FeeCatalogRow | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Đổi sang bảng phí đã duyệt (database) nếu có; lỗi thì giữ bảng đóng gói sẵn.
  useEffect(() => {
    let active = true;
    fetch("/api/fees")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { catalog?: FeeCatalogRow[] } | null) => {
        if (active && data?.catalog?.length) setCategoryRates(summarizeCategories(data.catalog));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const before = categoryRates[platform][category] ?? initialRates[platform][category]!;
  const revenue = price * quantity;
  const after = result ? resolveAfterRate(result, chosen) : null;
  const beforeFee = revenue * before.representative;
  const afterFee = after ? revenue * after.rate : null;

  async function runMatch(next?: Example) {
    const input = next
      ? { platform: next.platform, category: next.category, product: next.product }
      : { platform, category, product };
    setIsLoading(true);
    setError("");
    setResult(null);
    setChosen(null);
    try {
      const response = await fetch("/api/fees/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: input.platform, category: input.category, query: input.product }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không tra được phí.");
      setResult(data as FeeMatchResult);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không tra được phí.");
    } finally {
      setIsLoading(false);
    }
  }

  function applyExample(example: Example) {
    setPlatform(example.platform);
    setCategory(example.category);
    setProduct(example.product);
    setPrice(example.price);
    setPriceText(String(example.price));
    setQuantity(1);
    setQuantityText("1");
    void runMatch(example);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (product.trim()) void runMatch();
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Về trang tính lãi">
          <span className="brand-logo-crop"><img src="/assets/opus-profit-assistant-lockup.png" alt="Opus Profit Assistant" /></span>
        </Link>
        <Link className="compare-back-link" href="/">← Về máy tính lãi</Link>
      </header>

      <main className="page-wrap">
        <div className="hero-copy">
          <p className="eyebrow">CHỨC NĂNG MỚI <span>•</span> TRA PHÍ SÀN THEO SẢN PHẨM</p>
          <h1>Trước và sau</h1>
          <p className="hero-description">
            Trước đây app lấy <b>mức phí chung của cả ngành</b>. Giờ trợ lý tìm đúng nhóm sản phẩm
            trong bảng phí chính thức của sàn, nên phí sàn sát với số tiền sàn thực trừ.
          </p>
        </div>

        <section className="card">
          <form className="compare-form" onSubmit={onSubmit}>
            <label className="field">
              <span className="field-label">Sàn</span>
              <select className="compare-control" value={platform} onChange={(e) => setPlatform(e.target.value as CatalogPlatform)}>
                {Object.entries(PLATFORM_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Ngành</span>
              <select className="compare-control" value={category} onChange={(e) => setCategory(e.target.value as CatalogCategory)}>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="field compare-wide">
              <span className="field-label">Tên sản phẩm</span>
              <input className="compare-control" value={product} maxLength={200} onChange={(e) => setProduct(e.target.value)} placeholder="Ví dụ: áo khoác nữ, son môi lì, vở kẻ ngang" />
            </label>
            <label className="field">
              <span className="field-label">Giá bán (đ)</span>
              <input className="compare-control" type="number" min={0} step={1000} value={priceText} onChange={(e) => { setPriceText(e.target.value); setPrice(Number(e.target.value) || 0); }} onBlur={() => setPriceText(String(price))} />
            </label>
            <label className="field">
              <span className="field-label">Số lượng</span>
              <input className="compare-control" type="number" min={1} step={1} value={quantityText} onChange={(e) => { setQuantityText(e.target.value); setQuantity(Math.max(1, Math.round(Number(e.target.value)) || 1)); }} onBlur={() => setQuantityText(String(quantity))} />
            </label>
            <button className="button button-primary" type="submit" disabled={isLoading || !product.trim()}>
              {isLoading ? "Đang tra phí..." : "So sánh"}
            </button>
          </form>
          <div className="example-list">
            {EXAMPLES.map((example) => (
              <button key={example.label} type="button" onClick={() => applyExample(example)} disabled={isLoading}>
                {example.label} <span>↗</span>
              </button>
            ))}
          </div>
          {error && <p className="compare-error" role="alert">{error}</p>}
        </section>

        <div className="compare-columns">
          <section className="card compare-column">
            <p className="compare-tag">TRƯỚC</p>
            <h2>Mức chung của ngành</h2>
            <p className="compare-rate">{percent(before.representative)}</p>
            <p className="compare-detail">
              {CATEGORY_LABELS[category]} trên {PLATFORM_LABELS[platform]} có {before.count} nhóm, phí từ{" "}
              {percent(before.min)} đến {percent(before.max)}. App lấy mức phổ biến nhất cho mọi sản phẩm.
            </p>
            <p className="compare-fee">Phí sàn: <b>{money(beforeFee)}</b></p>
          </section>

          <section className="card compare-column compare-after">
            <p className="compare-tag">SAU</p>
            <h2>Khớp đúng sản phẩm</h2>
            {!result && !isLoading && <p className="compare-detail">Nhập tên sản phẩm rồi bấm “So sánh”.</p>}
            {isLoading && <p className="compare-detail">Trợ lý đang tìm nhóm phù hợp...</p>}

            {result?.status === "ambiguous" && !chosen && (
              <div>
                <p className="compare-detail">{result.question}</p>
                <div className="compare-choices">
                  {result.candidates.slice(0, 5).map((row) => (
                    <button key={row.id} type="button" className="button button-outline" onClick={() => setChosen(row)}>
                      {rowLabel(row)} · {percent(row.rate)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {result?.status === "unknown" && result.defaultRate === null && (
              <p className="compare-detail">{result.message}</p>
            )}

            {after && afterFee !== null && (
              <>
                <p className="compare-rate">{percent(after.rate)}</p>
                <p className="compare-detail"><b>{after.title}</b><br />{after.note}</p>
                <p className="compare-fee">Phí sàn: <b>{money(afterFee)}</b></p>
              </>
            )}
          </section>
        </div>

        {afterFee !== null && (
          <section className="card compare-summary" aria-live="polite">
            {Math.round(afterFee - beforeFee) === 0 ? (
              <p>Với sản phẩm này, mức chung của ngành đã đúng. Phí sàn không đổi.</p>
            ) : (
              <p>
                Phí sàn thật <b>{afterFee < beforeFee ? "thấp" : "cao"} hơn {money(Math.abs(afterFee - beforeFee))}</b>{" "}
                so với cách cũ cho {quantity} sản phẩm. Tính sai phí là tính sai lãi đúng bằng số tiền này.
              </p>
            )}
          </section>
        )}

        <section className="card compare-how">
          <h2>Trợ lý tra phí làm gì?</h2>
          <ol>
            <li>Đọc tên sản phẩm bạn gõ (có dấu hay không dấu đều được).</li>
            <li>Tìm nhóm khớp trong bảng phí chính thức của sàn; khó thì nhờ AI chọn, nhưng AI chỉ được chọn nhóm có trong bảng.</li>
            <li>Hai nhóm khớp ngang nhau mà khác phí (ví dụ áo khoác nam/nữ) thì hỏi lại bạn, không tự đoán.</li>
          </ol>
          <p className="compare-detail">Chỉ so sánh <b>phí sàn theo ngành</b>; các khoản khác (phí thanh toán, phí theo đơn, thuế) giữ nguyên ở máy tính lãi.</p>
        </section>
      </main>
    </div>
  );
}
