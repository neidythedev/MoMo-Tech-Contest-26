import "server-only";
import type { Sql } from "@/lib/db/neon";
import { BadRequestError } from "@/lib/errors";
import { isValidQrImage } from "./payment-qr";
import { isVietQr } from "./vietqr";

export interface ShopPaymentQr {
  image: string;
  /** Nội dung mã VietQR đọc từ ảnh; null nếu ảnh không phải VietQR (khi đó khách tự gõ số tiền). */
  payload: string | null;
  /** ISO 8601. */
  updatedAt: string;
}

type QrRow = { image: string; payload: string | null; updated_at: Date };
const toQr = (row: QrRow): ShopPaymentQr => ({ image: row.image, payload: row.payload, updatedAt: new Date(row.updated_at).toISOString() });

export async function getPaymentQr(sql: Sql, ownerHash: string): Promise<ShopPaymentQr | null> {
  const rows = (await sql`select image, payload, updated_at from shop_payment_qr where owner_hash = ${ownerHash}`) as QrRow[];
  return rows[0] ? toQr(rows[0]) : null;
}

export async function savePaymentQr(sql: Sql, ownerHash: string, image: string, payload: string | null): Promise<ShopPaymentQr> {
  if (!isValidQrImage(image)) throw new BadRequestError("Ảnh QR phải là PNG, JPEG hoặc WebP và nhỏ hơn 300 KB.");
  if (payload !== null && !isVietQr(payload)) throw new BadRequestError("Nội dung mã QR không đúng chuẩn VietQR.");
  const [row] = (await sql`insert into shop_payment_qr (owner_hash, image, payload) values (${ownerHash}, ${image}, ${payload})
    on conflict (owner_hash) do update set image = excluded.image, payload = excluded.payload, updated_at = now()
    returning image, payload, updated_at`) as QrRow[];
  return toQr(row);
}

export async function deletePaymentQr(sql: Sql, ownerHash: string): Promise<void> {
  await sql`delete from shop_payment_qr where owner_hash = ${ownerHash}`;
}
