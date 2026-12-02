"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ShippingQuote } from "@/lib/shipping/types";

const money = (amount: number) => `${amount.toLocaleString("vi-VN")}đ`;

type Props = {
  /** Giá trị hàng trong đơn (đồng), gửi kèm để tính phí khai giá. */
  orderValue: number;
  /** Đồng bộ địa chỉ/cân nặng đã cung cấp trong chat vào biểu mẫu này. */
  prefill?: { pickProvince: string; pickWard: string; province: string; ward: string; weightGrams: number };
  /** Điền phí ship vào ô "Ship shop chịu" hoặc "Ship khách trả". */
  onApply: (payer: "shop" | "customer", amount: number) => void;
};

/** Báo giá ship cho đơn Facebook (shop tự gửi hàng). GHTK nếu đã có token, không thì giá tạm tính. */
export default function ShippingEstimator({ orderValue, prefill, onApply }: Props) {
  const [form, setForm] = useState({ pickProvince: "", pickWard: "", province: "", ward: "", weightGrams: 500 });
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setForm((current) => {
      const next = { ...current, ...prefill };
      if (next.pickProvince === current.pickProvince && next.pickWard === current.pickWard && next.province === current.province && next.ward === current.ward && next.weightGrams === current.weightGrams) return current;
      return next;
    });
    setQuote(null);
  }, [prefill?.pickProvince, prefill?.pickWard, prefill?.province, prefill?.ward, prefill?.weightGrams]);

  const update = (patch: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...patch }));
    setQuote(null);
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/shipping/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, value: Math.max(0, Math.round(orderValue)) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Chưa báo giá được.");
      setQuote(data as ShippingQuote);
    } catch (error) {
      setQuote(null);
      setMessage(error instanceof Error ? error.message : "Chưa báo giá được.");
    } finally {
      setBusy(false);
    }
  }

  const text = (key: "pickProvince" | "pickWard" | "province" | "ward", label: string, placeholder: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input className="text-control" required minLength={2} value={form[key]} placeholder={placeholder} onChange={(event) => update({ [key]: event.target.value })} />
    </label>
  );

  return (
    <form className="ship-estimator" onSubmit={onSubmit}>
      <div className="ship-estimator-head">
        <b>Ước tính phí ship</b>
        <small>Đơn Facebook shop tự gửi hàng. Nhập nơi gửi, nơi nhận và cân nặng để lấy phí.</small>
      </div>
      <div className="advanced-grid">
        {text("pickProvince", "Gửi từ tỉnh/thành", "Ví dụ: TP. Hồ Chí Minh")}
        {text("pickWard", "Phường/xã gửi", "Ví dụ: Phường Bến Thành")}
        {text("province", "Giao tới tỉnh/thành", "Ví dụ: Hà Nội")}
        {text("ward", "Phường/xã nhận", "Ví dụ: Phường Hoàn Kiếm")}
        <label className="field">
          <span className="field-label">Cân nặng kiện hàng</span>
          <span className="input-wrap">
            <input type="number" inputMode="numeric" min={1} max={50_000} step={1} required value={form.weightGrams} onChange={(event) => update({ weightGrams: Math.round(Number(event.target.value) || 0) })} />
            <span className="input-suffix">gram</span>
          </span>
        </label>
        <div className="ship-estimator-submit">
          <button className="button button-outline" type="submit" disabled={busy}>{busy ? "Đang báo giá..." : "Báo giá ship"}</button>
        </div>
      </div>
      {message && <p className="ship-estimator-error" role="alert">{message}</p>}
      {quote && (
        <div className="ship-estimator-result" role="status">
          <p>
            <b>{money(quote.total)}</b>
            <span>
              (cước {money(quote.fee)}
              {quote.surchargeFee > 0 && <> + phụ phí {money(quote.surchargeFee)}</>}
              {quote.insuranceFee > 0 && <> + khai giá {money(quote.insuranceFee)}</>})
            </span>
            <span className={quote.source === "ghtk" ? "ship-source ship-source-live" : "ship-source"}>{quote.source === "ghtk" ? "GHTK" : "Tạm tính"}</span>
          </p>
          <small>{quote.note}</small>
          <div className="ship-estimator-actions">
            <button className="button button-primary" type="button" onClick={() => onApply("shop", quote.total)}>Shop chịu ship này</button>
            <button className="button button-outline" type="button" onClick={() => onApply("customer", quote.total)}>Khách trả ship này</button>
          </div>
        </div>
      )}
    </form>
  );
}
