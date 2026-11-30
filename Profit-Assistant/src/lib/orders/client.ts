/** Gọi API đơn đã lưu từ trình duyệt; mã ẩn danh giữ trong localStorage. */
import type { OrderCalculationInput } from "@/lib/calc/order";
import { generateOrderKey, normalizeOrderKey, ORDER_KEY_HEADER, ORDER_KEY_STORAGE } from "./key";
import type { SavedOrder } from "./types";

/** Mã của trình duyệt này; chưa có thì tạo mới. */
export function getOrCreateOrderKey(): string {
  const stored = normalizeOrderKey(localStorage.getItem(ORDER_KEY_STORAGE) ?? "");
  if (stored) return stored;
  const key = generateOrderKey();
  localStorage.setItem(ORDER_KEY_STORAGE, key);
  return key;
}

/** Dùng mã chép từ máy khác. Trả về mã đã chuẩn hoá, hoặc null nếu sai định dạng. */
export function switchOrderKey(input: string): string | null {
  const key = normalizeOrderKey(input);
  if (key) localStorage.setItem(ORDER_KEY_STORAGE, key);
  return key;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", [ORDER_KEY_HEADER]: getOrCreateOrderKey(), ...init.headers },
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Yêu cầu không thành công.");
  return data as T;
}

export interface OrderToSave {
  input: OrderCalculationInput;
  productName: string;
  closedAt?: string;
}

export async function saveOrders(orders: OrderToSave[]): Promise<SavedOrder[]> {
  return (await call<{ orders: SavedOrder[] }>("/api/orders", { method: "POST", body: JSON.stringify({ orders }) })).orders;
}

export async function fetchOrders(): Promise<SavedOrder[]> {
  return (await call<{ orders: SavedOrder[] }>("/api/orders")).orders;
}

export async function removeOrder(id: number): Promise<void> {
  await call(`/api/orders/${id}`, { method: "DELETE" });
}
