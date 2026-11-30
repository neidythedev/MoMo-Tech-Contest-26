"use client";

import jsQR from "jsqr";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { fetchPaymentQr, removePaymentQr, uploadPaymentQr, type ShopPaymentQr } from "@/lib/orders/client";
import { buildPrepayMessage, buildTransferNote, QR_IMAGE_MAX_SIDE } from "@/lib/orders/payment-qr";
import { isVietQr, sanitizeNote, withAmount } from "@/lib/orders/vietqr";

const money = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Ảnh dùng để đọc mã: đủ lớn để jsQR tìm thấy mã trong ảnh chụp màn hình cả trang MoMo. */
const DECODE_MAX_SIDE = 1400;

function drawScaled(bitmap: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Đọc ảnh shop tải lên: ảnh thu nhỏ để lưu, và nội dung mã nếu là VietQR. */
async function readQrFile(file: File): Promise<{ image: string; payload: string | null }> {
  const bitmap = await createImageBitmap(file);
  const decodeCanvas = drawScaled(bitmap, DECODE_MAX_SIDE);
  const pixels = decodeCanvas.getContext("2d")!.getImageData(0, 0, decodeCanvas.width, decodeCanvas.height);
  const decoded = jsQR(pixels.data, pixels.width, pixels.height)?.data ?? null;
  const storeCanvas = drawScaled(bitmap, QR_IMAGE_MAX_SIDE);
  bitmap.close();
  // PNG giữ cạnh ô vuông của mã QR sắc nét; ảnh chụp màn hình lớn thì dùng JPEG cho nhẹ.
  const png = storeCanvas.toDataURL("image/png");
  const image = png.length <= 300_000 ? png : storeCanvas.toDataURL("image/jpeg", 0.85);
  return { image, payload: decoded && isVietQr(decoded) ? decoded : null };
}

type Props = {
  /** Số tiền khách cần chuyển: tiền hàng + ship khách trả. */
  amount: number;
  productName: string;
};

/**
 * Mã QR nhận tiền MoMo của shop cho đơn Facebook. Ảnh và nội dung mã lưu theo mã ẩn danh của shop
 * (như đơn đã chốt). Mã MoMo mới theo chuẩn VietQR, nên app tạo mã riêng cho từng đơn có sẵn số tiền.
 */
export default function ShopQr({ amount, productName }: Props) {
  const [qr, setQr] = useState<ShopPaymentQr | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [orderQr, setOrderQr] = useState<{ key: string; image: string } | null>(null);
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

  const roundedAmount = Math.round(amount);
  const note = sanitizeNote(buildTransferNote(productName || "Don hang"));
  const orderPayload = qr?.payload && roundedAmount > 0 ? withAmount(qr.payload, roundedAmount, note) : null;

  // Vẽ mã của đơn này mỗi khi số tiền hoặc nội dung đổi.
  useEffect(() => {
    if (!orderPayload) return;
    let active = true;
    QRCode.toDataURL(orderPayload, { errorCorrectionLevel: "M", margin: 2, width: 320 })
      .then((image) => active && setOrderQr({ key: orderPayload, image }))
      .catch(() => active && setOrderQr(null));
    return () => {
      active = false;
    };
  }, [orderPayload]);

  const dynamicImage = orderPayload && orderQr?.key === orderPayload ? orderQr.image : null;
  const shownImage = qr ? (qr.payload ? dynamicImage : qr.image) : null;
  const prepayMessage = buildPrepayMessage(roundedAmount, note);

  async function onFile(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > MAX_FILE_BYTES) {
      setMessage("Chọn ảnh PNG, JPEG hoặc WebP nhỏ hơn 5 MB.");
      return;
    }
    setBusy(true);
    setMessage("Đang đọc và lưu mã QR...");
    try {
      const { image, payload } = await readQrFile(file);
      setQr(await uploadPaymentQr(image, payload));
      setMessage(
        payload
          ? "Đã lưu. Mã theo chuẩn VietQR: mỗi đơn có mã riêng, khách quét là đúng số tiền."
          : "Đã lưu ảnh, nhưng không đọc được mã VietQR trong ảnh: khách sẽ phải tự gõ số tiền.",
      );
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
    if (!shownImage) return;
    const link = document.createElement("a");
    link.href = shownImage;
    link.download = `qr-momo-${roundedAmount}.${shownImage.startsWith("data:image/jpeg") ? "jpg" : "png"}`;
    link.click();
  }

  return (
    <div className="shop-qr">
      <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void onFile(event.target.files?.[0])} />
      <div className="shop-qr-head">
        <b>Mã QR MoMo để khách chuyển trước</b>
        <small>Tải ảnh mã nhận tiền trong app MoMo của shop một lần. Lưu theo mã lưu đơn của shop, mở máy khác chỉ cần dùng cùng mã.</small>
      </div>

      {!loaded ? (
        <p className="pay-note">Đang tải mã QR...</p>
      ) : qr ? (
        <div className="shop-qr-body">
          {shownImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh data URL tạo trên trình duyệt, next/image không tối ưu được
            <img className="shop-qr-image" src={shownImage} alt={`Mã QR MoMo chuyển ${money(roundedAmount)}`} />
          ) : (
            <span className="shop-qr-image shop-qr-placeholder">Đang tạo mã...</span>
          )}
          <div className="shop-qr-info">
            <p>
              Khách chuyển: <b>{money(roundedAmount)}</b>{" "}
              {qr.payload ? <em className="shop-qr-badge">có sẵn trong mã</em> : <em className="shop-qr-badge shop-qr-badge-manual">khách tự gõ</em>}
            </p>
            <p>Nội dung: <b>{note}</b></p>
            <div className="shop-qr-actions">
              <button className="button button-primary" type="button" onClick={() => void copy(prepayMessage, "Đã chép tin nhắn. Gửi kèm ảnh QR cho khách.")}>Chép tin nhắn mời khách</button>
              <button className="button button-outline" type="button" disabled={!shownImage} onClick={downloadQr}>Tải ảnh QR đơn này</button>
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
