import "server-only";
import { z } from "zod";

const optionalString = z.string().trim().min(1).optional();

const ServerEnvSchema = z.object({
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: optionalString,
  GEMINI_FALLBACK_MODEL: optionalString,
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  ADMIN_TOKEN: optionalString,
  /** Neon Postgres (Vercel → Storage → Neon tự điền). Trống thì dùng bảng phí đóng gói sẵn. */
  DATABASE_URL: optionalString,
  /** Vercel gửi kèm khi chạy lịch kiểm tra phí hằng ngày. */
  CRON_SECRET: optionalString,
});
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Đọc biến môi trường lúc chạy (không phải lúc build), để `next build` không cần key.
 * Biến rỗng được coi như chưa đặt.
 */
export function getServerEnv(): ServerEnv {
  if (!cached) {
    const raw = Object.fromEntries(
      Object.keys(ServerEnvSchema.shape).map((key) => [key, process.env[key] || undefined]),
    );
    cached = ServerEnvSchema.parse(raw);
  }
  return cached;
}

export function requireEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = getServerEnv()[key];
  if (value === undefined) {
    throw new Error(`Thiếu biến môi trường ${key}. Xem .env.example.`);
  }
  return value as NonNullable<ServerEnv[K]>;
}
