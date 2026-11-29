import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { getServerEnv } from "@/lib/env";

export type Sql = NeonQueryFunction<false, false>;

let client: Sql | null | undefined;

/** Kết nối Neon qua HTTP (hợp với Vercel serverless). Null khi chưa cấu hình DATABASE_URL. */
export function getDatabase(): Sql | null {
  if (client === undefined) {
    const url = getServerEnv().DATABASE_URL;
    client = url ? neon(url) : null;
  }
  return client;
}
