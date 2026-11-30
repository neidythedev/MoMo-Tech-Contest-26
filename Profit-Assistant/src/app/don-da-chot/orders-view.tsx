"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from "react";
import { analyzeOrders, ORDER_PLATFORM_NAMES, type OrderHistory } from "@/lib/orders/analyze";
import { fetchOrders, getOrCreateOrderKey, removeOrder, saveOrders, switchOrderKey } from "@/lib/orders/client";
import { sampleOrders } from "@/lib/orders/sample";
import type { SavedOrder } from "@/lib/orders/types";
import type { InsightTone } from "@/lib/portfolio/analyze";
import "../phan-tich/dashboard.css";
import "./orders.css";

type Tip = { x: number; y: number; title: string; lines: string[] } | null;

const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")}đ`;
const percent = (value: number) => `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const TONE_ICON: Record<InsightTone, string> = { good: "✓", warning: "!", info: "i" };
const TONE_LABEL: Record<InsightTone, string> = { good: "Cơ hội", warning: "Cần xử lý", info: "Đáng chú ý" };
const TONE_ORDER: Record<InsightTone, number> = { warning: 0, good: 1, info: 2 };
const VISIBLE_ORDERS = 30;

async function loadOrders(): Promise<{ key: string; orders: SavedOrder[] }> {
  const key = getOrCreateOrderKey();
  return { key, orders: await fetchOrders() };
}

export default function OrdersView() {
  const [key, setKey] = useState("");
  const [orders, setOrders] = useState<SavedOrder[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [otherKey, setOtherKey] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [tip, setTip] = useState<Tip>(null);

  useEffect(() => {
    let active = true;
    loadOrders()
      .then((loaded) => {
        if (!active) return;
        setKey(loaded.key);
        setOrders(loaded.orders);
      })
      .catch((error: Error) => active && setMessage(error.message));
    return () => {
      active = false;
    };
  }, []);

  const history = useMemo(() => (orders && orders.length > 0 ? analyzeOrders(orders) : null), [orders]);

  async function run(task: () => Promise<void>, busyText: string) {
    setBusy(true);
    setMessage(busyText);
    try {
      await task();
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Yêu cầu không thành công.");
    } finally {
      setBusy(false);
    }
  }

  const reload = async () => setOrders(await fetchOrders());

  function onSwitchKey(event: FormEvent) {
    event.preventDefault();
    const next = switchOrderKey(otherKey);
    if (!next) {
      setMessage("Mã không đúng định dạng TLT-XXXX-XXXX-XXXX-XXXX-XXXX.");
      return;
    }
    setKey(next);
    setOtherKey("");
    void run(reload, "Đang tải đơn của mã này...");
  }

  async function copyKey() {
    await navigator.clipboard.writeText(key);
    setMessage("Đã chép mã. Dán vào trang này trên máy khác để xem cùng lịch sử đơn.");
  }

  const showTip = (event: MouseEvent, title: string, lines: string[]) => setTip({ x: event.clientX, y: event.clientY, title, lines });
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
          <p className="eyebrow">ĐƠN ĐÃ CHỐT <span>•</span> KHÔNG CẦN TÀI KHOẢN</p>
          <h1>Tháng này shop lãi thật bao nhiêu?</h1>
          <p className="hero-description">
            Mỗi lần chốt đơn, bấm “Lưu đơn đã chốt” trong máy tính lãi. Trang này cộng dồn lãi theo ngày, theo sàn và theo
            món, rồi chỉ ra chỗ đang mất tiền.
          </p>
        </div>

        <section className="card ord-key">
          <div>
            <b>Mã lưu đơn của bạn</b>
            <code>{key ? (showKey ? key : `${key.slice(0, 8)}••••-••••-••••-••••`) : "Đang tạo..."}</code>
            <small>Đơn được lưu theo mã này thay cho tài khoản. Ai có mã đều xem được đơn của bạn, đừng gửi cho người lạ.</small>
          </div>
          <div className="dash-actions">
            <button className="button button-outline" type="button" disabled={!key} onClick={() => setShowKey((value) => !value)}>
              {showKey ? "Ẩn mã" : "Hiện mã"}
            </button>
            <button className="button button-outline" type="button" disabled={!key} onClick={() => void copyKey()}>Chép mã</button>
          </div>
          <form className="ord-switch" onSubmit={onSwitchKey}>
            <input className="text-control" value={otherKey} onChange={(event) => setOtherKey(event.target.value)} placeholder="Dán mã từ máy khác: TLT-XXXX-..." autoComplete="off" />
            <button className="button button-outline" type="submit" disabled={busy || !otherKey.trim()}>Dùng mã này</button>
          </form>
          {message && <p className="dash-message" role="status">{message}</p>}
        </section>

        {orders && orders.length === 0 && (
          <section className="card dash-empty">
            <h2>Chưa có đơn nào</h2>
            <p>Tính một đơn ở máy tính lãi rồi bấm “Lưu đơn đã chốt”, hoặc thêm đơn mẫu để xem trang này hoạt động.</p>
            <div className="ord-empty-actions">
              <Link className="button button-primary" href="/">Tính và lưu đơn</Link>
              <button
                className="button button-outline"
                type="button"
                disabled={busy}
                onClick={() => void run(async () => { await saveOrders(sampleOrders()); await reload(); }, "Đang thêm đơn mẫu...")}
              >
                Thêm {sampleOrders().length} đơn mẫu
              </button>
            </div>
          </section>
        )}

        {history && orders && (
          <>
            <Kpis history={history} />

            <section className="card dash-panel">
              <h2>Nhận xét</h2>
              <p className="dash-sub">Tính từ các đơn đã lưu; việc cần xử lý xếp trước.</p>
              <ul className="dash-insights">
                {[...history.insights]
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
              <h2>Lãi ròng mỗi ngày, 30 ngày gần nhất</h2>
              <p className="dash-sub">Rê chuột vào cột để xem số đơn và doanh thu của ngày đó.</p>
              <DailyChart history={history} onTip={showTip} onLeave={hideTip} />
            </section>

            <section className="ord-two">
              <div className="card dash-panel">
                <h2>Theo sàn</h2>
                <p className="dash-sub">Lãi ròng và phần trăm doanh thu còn lại thành lãi.</p>
                <PlatformBars history={history} />
              </div>
              <div className="card dash-panel">
                <h2>Món mang lại lãi</h2>
                <p className="dash-sub">Gộp các đơn cùng tên món.</p>
                <table className="dash-table">
                  <thead><tr><th>Món</th><th>Đơn</th><th>Doanh thu</th><th>Lãi</th><th>Biên</th></tr></thead>
                  <tbody>
                    {history.products.slice(0, 8).map((product) => (
                      <tr key={product.key}>
                        <td>{product.label}</td>
                        <td>{product.orders}</td>
                        <td>{money(product.revenue)}</td>
                        <td className={product.profit < 0 ? "dash-kpi-bad" : undefined}>{money(product.profit)}</td>
                        <td>{percent(product.margin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card dash-panel">
              <div className="dash-panel-head">
                <div>
                  <h2>Các đơn đã lưu ({orders.length})</h2>
                  <p className="dash-sub">Số tiền do máy chủ tính lại từ thông số đơn lúc lưu.</p>
                </div>
              </div>
              <div className="dash-table-wrap">
                <table className="dash-table">
                  <thead><tr><th>Chốt lúc</th><th>Món</th><th>Sàn</th><th>SL</th><th>Doanh thu</th><th>Phí</th><th>Lãi</th><th aria-label="Xoá" /></tr></thead>
                  <tbody>
                    {(showAll ? orders : orders.slice(0, VISIBLE_ORDERS)).map((order) => (
                      <tr key={order.id}>
                        <td>{dateTime(order.closedAt)}</td>
                        <td>{order.productName}</td>
                        <td>{ORDER_PLATFORM_NAMES[order.platform]}</td>
                        <td>{order.quantity}</td>
                        <td>{money(order.revenue)}</td>
                        <td>{money(order.fees)}</td>
                        <td className={order.profit < 0 ? "dash-kpi-bad" : undefined}>{money(order.profit)}</td>
                        <td>
                          <button
                            className="ord-delete"
                            type="button"
                            disabled={busy}
                            aria-label={`Xoá đơn ${order.productName}`}
                            onClick={() => void run(async () => { await removeOrder(order.id); await reload(); }, "Đang xoá đơn...")}
                          >
                            Xoá
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!showAll && orders.length > VISIBLE_ORDERS && (
                <button className="button button-outline ord-more" type="button" onClick={() => setShowAll(true)}>Xem tất cả {orders.length} đơn</button>
              )}
            </section>
          </>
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

function Kpis({ history }: { history: OrderHistory }) {
  const { totals } = history;
  const tiles = [
    { label: "Lãi ròng", value: money(totals.profit), sub: `Biên ${percent(totals.margin)} doanh thu`, tone: totals.profit >= 0 ? "good" : "bad" },
    { label: "Doanh thu", value: money(totals.revenue), sub: `${totals.orders} đơn · ${totals.units} món` },
    { label: "Phí và chi phí bán hàng", value: money(totals.fees), sub: `${percent(totals.revenue > 0 ? totals.fees / totals.revenue : 0)} doanh thu` },
    {
      label: "Đơn bị lỗ",
      value: String(history.lossOrders.length),
      sub: history.lossOrders.length ? `Mất ${money(-history.lossOrders.reduce((sum, order) => sum + order.profit, 0))}` : "Không có đơn lỗ",
      tone: history.lossOrders.length ? "bad" : "good",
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

type TipHandlers = { onTip: (event: MouseEvent, title: string, lines: string[]) => void; onLeave: () => void };

function DailyChart({ history, onTip, onLeave }: { history: OrderHistory } & TipHandlers) {
  const max = Math.max(0, ...history.days.map((day) => day.profit));
  const min = Math.min(0, ...history.days.map((day) => day.profit));
  const span = max - min || 1;
  const zero = (max / span) * 100;
  const best = history.days.reduce((top, day) => (day.profit > top.profit ? day : top), history.days[0]);
  return (
    <div className="ord-daily">
      <div className="ord-daily-plot" role="img" aria-label={`Lãi ròng 30 ngày; cao nhất ${money(best.profit)} ngày ${shortDate(best.date)}`}>
        <i className="ord-daily-zero" style={{ top: `${zero}%` }} />
        {history.days.map((day) => {
          const height = (Math.abs(day.profit) / span) * 100;
          return (
            <span
              key={day.date}
              className="ord-daily-slot"
              onMouseMove={(event) =>
                onTip(event, shortDate(day.date), day.orders ? [`${day.orders} đơn · doanh thu ${money(day.revenue)}`, `Lãi ròng ${money(day.profit)}`] : ["Không có đơn"])
              }
              onMouseLeave={onLeave}
            >
              {day.profit !== 0 && (
                <i
                  className={day.profit > 0 ? "ord-bar" : "ord-bar ord-bar-loss"}
                  style={day.profit > 0 ? { bottom: `${100 - zero}%`, height: `${height}%` } : { top: `${zero}%`, height: `${height}%` }}
                />
              )}
            </span>
          );
        })}
      </div>
      <div className="ord-daily-axis">
        <span>{shortDate(history.days[0].date)}</span>
        <span>Cao nhất {money(best.profit)} ({shortDate(best.date)})</span>
        <span>Hôm nay</span>
      </div>
    </div>
  );
}

function PlatformBars({ history }: { history: OrderHistory }) {
  const max = Math.max(1, ...history.platforms.map((platform) => Math.abs(platform.profit)));
  return (
    <ul className="ord-platforms">
      {history.platforms.map((platform) => (
        <li key={platform.key}>
          <div className="ord-platform-head">
            <span><i className={`dash-swatch ord-color-${platform.key}`} aria-hidden="true" /> {platform.label}</span>
            <b className={platform.profit < 0 ? "dash-kpi-bad" : undefined}>{money(platform.profit)}</b>
          </div>
          <span className="ord-platform-track">
            <i className={`ord-color-${platform.key}`} style={{ width: `${(Math.abs(platform.profit) / max) * 100}%` }} />
          </span>
          <small>{platform.orders} đơn · biên {percent(platform.margin)}</small>
        </li>
      ))}
    </ul>
  );
}
