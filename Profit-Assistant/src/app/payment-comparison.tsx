"use client";

import { useState } from "react";
import type { OrderCalculation, OrderCalculationInput } from "@/lib/calc/order";
import { comparePayment, defaultReturnFee, DEFAULT_BOM_RATE } from "@/lib/calc/payment";
import ShopQr from "./shop-qr";

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;
const signed = (amount: number) => `${amount >= 0 ? "+" : "−"}${money(Math.abs(amount))}`;
/** Vượt hạn mức miễn phí của QR Đa Năng (30 triệu/tháng) thì MoMo thu 0,5%. */
const MOMO_OVER_LIMIT_RATE = 0.005;

type Props = { params: OrderCalculationInput; result: OrderCalculation; productName: string };

/** Đơn Facebook: so sánh khách trả khi nhận hàng (COD) với khách chuyển trước qua MoMo. */
export default function PaymentComparison({ params, result, productName }: Props) {
  const [bomPercent, setBomPercent] = useState(DEFAULT_BOM_RATE * 100);
  const [sameProvince, setSameProvince] = useState(false);
  const [overMomoLimit, setOverMomoLimit] = useState(false);

  // Cước chiều đi shop trả hãng vận chuyển, dù khách hay shop chịu khoản này.
  const shippingCost = params.shopShipping + params.customerShipping;
  const comparison = comparePayment({
    codProfit: result.totalProfit,
    codFee: params.codFee,
    revenue: result.revenue,
    shippingCost,
    returnFee: defaultReturnFee(shippingCost, sameProvince),
    bomRate: bomPercent / 100,
    momoFeeRate: overMomoLimit ? MOMO_OVER_LIMIT_RATE : 0,
  });
  const better = comparison.advantagePerOrder >= 0;

  return (
    <section className="pay-compare" aria-label="So sánh COD với trả trước qua MoMo">
      <div className="pay-head">
        <b>Khách trả khi nhận hàng hay chuyển trước qua MoMo?</b>
        <small>Cước ship vẫn phải trả cho hãng vận chuyển. Khác ở chỗ đơn COD có thể bị bom, shop mất ship hai chiều.</small>
      </div>

      {shippingCost === 0 ? (
        <p className="pay-note">Nhập tiền ship (ô “Ship shop chịu” hoặc “Ship khách trả”, hoặc dùng Ước tính phí ship) để so sánh.</p>
      ) : (
        <>
          <p className={better ? "pay-headline pay-good" : "pay-headline"}>
            {better
              ? <>Mời khách chuyển trước qua MoMo: lãi thêm <b>{money(comparison.advantagePerOrder)}</b> mỗi đơn, khoảng <b>{money(comparison.advantagePerOrder * 100)}</b> mỗi 100 đơn.</>
              : <>Với giả định hiện tại, COD lãi hơn {money(-comparison.advantagePerOrder)} mỗi đơn.</>}
          </p>
          <div className="pay-cards">
            <div className="pay-card">
              <small>Trả khi nhận hàng (COD)</small>
              <b>{money(comparison.codExpectedProfit)}<span>/đơn</span></b>
              <p>
                Lãi khi giao thành công {money(result.totalProfit)}, nhưng {bomPercent.toLocaleString("vi-VN")}% đơn bị bom, mỗi lần mất{" "}
                {money(comparison.lossPerBom)} (ship đi {money(shippingCost)}
                {params.shopShipping > 0 && params.customerShipping > 0
                  ? ` = khách trả ${money(params.customerShipping)} + shop chịu ${money(params.shopShipping)}`
                  : ""}{" "}
                + phí hoàn {money(comparison.lossPerBom - shippingCost)}).
              </p>
            </div>
            <div className="pay-card pay-card-momo">
              <small>Chuyển trước qua MoMo</small>
              <b>{money(comparison.prepaidProfit)}<span>/đơn</span></b>
              <p>
                Khách đã trả nên gần như không bom{params.codFee > 0 ? `, không mất phí thu hộ ${money(params.codFee)}` : ""}. Tiền vào ví ngay, không chờ hãng đối soát.
                {overMomoLimit && ` Đã trừ phí nhận tiền 0,5% (${signed(-(result.revenue * MOMO_OVER_LIMIT_RATE))}).`}
              </p>
            </div>
          </div>
          <div className="pay-controls">
            <label>
              Tỉ lệ đơn COD bị bom
              <span className="input-wrap">
                <input type="number" min={0} max={60} step={1} value={bomPercent} onChange={(event) => setBomPercent(Math.min(60, Math.max(0, Number(event.target.value) || 0)))} />
                <span className="input-suffix">%</span>
              </span>
            </label>
            <label className="pay-check">
              <input type="checkbox" checked={sameProvince} onChange={(event) => setSameProvince(event.target.checked)} />
              Giao trong cùng tỉnh (phí hoàn 5.000đ)
            </label>
            <label className="pay-check">
              <input type="checkbox" checked={overMomoLimit} onChange={(event) => setOverMomoLimit(event.target.checked)} />
              Nhận qua QR vượt 30 triệu/tháng (phí 0,5%)
            </label>
          </div>
        </>
      )}

      <ShopQr amount={result.revenue + params.customerShipping} productName={productName} />

      <p className="pay-sources">
        Nguồn (30/11/2026): GHTK miễn phí thu hộ, phí hoàn nội tỉnh 5.000đ, liên tỉnh 50% cước đi (
        <a href="https://ghtk.vn/blog/gia-ship-cod/" target="_blank" rel="noreferrer">GHTK</a>); tỉ lệ bom COD 8–12% (
        <a href="https://goship.io/blog/xu-dep-khach-bom-hang/" target="_blank" rel="noreferrer">Goship trích VECOM</a>), mặc định 10%; nhận tiền
        vào ví MoMo miễn phí (<a href="https://www.momo.vn/hoi-dap/chuyen-tien-qua-momo-co-mat-phi-khong" target="_blank" rel="noreferrer">MoMo</a>).
      </p>
    </section>
  );
}
