import "server-only";
import type { Sql } from "@/lib/db/neon";
import { BadRequestError } from "@/lib/errors";
import { isValidQrImage } from "./payment-qr";

export interface ShopPaymentQr {
  image: string;
  /** ISO 8601. */
  updatedAt: string;
}

export async function getPaymentQr(sql: Sql, ownerHash: string): Promise<ShopPaymentQr | null> {
  const rows = (await sql`select image, updated_at from shop_payment_qr where owner_hash = ${ownerHash}`) as {
    image: string;
    updated_at: Date;
  }[];
  return rows[0] ? { image: rows[0].image, updatedAt: new Date(rows[0].updated_at).toISOString() } : null;
}

export async function savePaymentQr(sql: Sql, ownerHash: string, image: string): Promise<ShopPaymentQr> {
  if (!isValidQrImage(image)) throw new BadRequestError("Ảnh QR phải là PNG, JPEG hoặc WebP và nhỏ hơn 300 KB.");
  const [row] = (await sql`insert into shop_payment_qr (owner_hash, image) values (${ownerHash}, ${image})
    on conflict (owner_hash) do update set image = excluded.image, updated_at = now()
    returning image, updated_at`) as { image: string; updated_at: Date }[];
  return { image: row.image, updatedAt: new Date(row.updated_at).toISOString() };
}

export async function deletePaymentQr(sql: Sql, ownerHash: string): Promise<void> {
  await sql`delete from shop_payment_qr where owner_hash = ${ownerHash}`;
}
