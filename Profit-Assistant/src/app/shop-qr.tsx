"use client";

import { useEffect, useRef, useState } from "react";
import { fetchPaymentQr, removePaymentQr, uploadPaymentQr, type ShopPaymentQr } from "@/lib/orders/client";
import { buildPrepayMessage, buildTransferNote, QR_IMAGE_MAX_SIDE } from "@/lib/orders/payment-qr";

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Thu nhỏ ảnh QR trên trình duyệt rồi mới gửi lên, để ảnh nhẹ mà vẫn quét được. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, QR_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // PNG giữ cạnh ô vuông của mã QR sắc nét; ảnh chụp màn hình lớn thì dùng JPEG cho nhẹ.
  const png = canvas.toDataURL("image/png");
  return png.length <= 300_000 ? png : canvas.toDataURL("image/jpeg", 0.85);
}

type Props = {
  /** Số tiền khách cần chuyển: tiền hàng + ship khách trả. */
  amount: number;
  productName: string;
};

/**
 * Mã QR nhận tiền MoMo của shop cho đơn Facebook. Ảnh lưu theo mã ẩn danh của shop (như đơn đã chốt),
 * nên mở trên máy khác chỉ cần dùng cùng mã ở trang Đơn đã chốt.
 */
export default function ShopQr({ amount, productName }: Props) {
  const [qr, setQr] = useState<ShopPaymentQr | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetchPaymentQr()
      .then((current) => active && setQr(current))
      .catch((error: Error) => active && setMessage(error.message))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, []);

  const note = buildTransferNote(productName || "Don hang");
  const prepayMessage = buildPrepayMessage(amount, note);

  async function onFile(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > MAX_FILE_BYTES) {
      setMessage("Chọn ảnh PNG, JPEG hoặc WebP nhỏ hơn 5 MB.");
      return;
    }
    setBusy(true);
    setMessage("Đang lưu mã QR...");
    try {
      setQr(await uploadPaymentQr(await shrinkImage(file)));
      setMessage("Đã lưu mã QR của shop.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Chưa lưu được mã QR.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function onRemove() {
    setBusy(true);
    try {
      await removePaymentQr();
      setQr(null);
      setMessage("Đã xoá mã QR.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Chưa xoá được mã QR.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, done: string) {
    await navigator.clipboard.writeText(text);
    setMessage(done);
  }

  function downloadQr() {
    if (!qr) return;
    const link = document.createElement("a");
    link.href = qr.image;
    link.download = `ma-qr-momo.${qr.image.startsWith("data:image/png") ? "png" : "jpg"}`;
    link.click();
  }

  return (
    <div className="shop-qr">
      <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void onFile(event.target.files?.[0])} />
      <div className="shop-qr-head">
        <b>Mã QR MoMo để khách chuyển trước</b>
        <small>Ảnh mã nhận tiền trong app MoMo của shop. Lưu theo mã lưu đơn của shop, mở máy khác chỉ cần dùng cùng mã.</small>
      </div>

      {!loaded ? (
        <p className="pay-note">Đang tải mã QR...</p>
      ) : qr ? (
        <div className="shop-qr-body">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh data URL của shop, next/image không tối ưu được */}
          <img className="shop-qr-image" src={qr.image} alt="Mã QR nhận tiền MoMo của shop" />
          <div className="shop-qr-info">
            <p>Khách chuyển: <b>{money(amount)}</b></p>
            <p>Nội dung: <b>{note}</b></p>
            <div className="shop-qr-actions">
              <button className="button button-primary" type="button" onClick={() => void copy(prepayMessage, "Đã chép tin nhắn. Gửi kèm ảnh QR cho khách.")}>Chép tin nhắn mời khách</button>
              <button className="button button-outline" type="button" onClick={downloadQr}>Tải ảnh QR</button>
              <button className="button button-outline" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>Đổi ảnh</button>
              <button className="button button-outline" type="button" disabled={busy} onClick={() => void onRemove()}>Xoá</button>
            </div>
          </div>
        </div>
      ) : (
        <button className="button button-outline" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
          Tải mã QR MoMo của shop
        </button>
      )}
      {message && <p className="pay-note" role="status">{message}</p>}
    </div>
  );
}
