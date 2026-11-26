import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

let client: SupabaseClient | null | undefined;

/**
 * Client phía server (service role key, bỏ qua RLS). Không bao giờ dùng ở trình duyệt.
 * Trả về null khi chưa cấu hình Supabase, để app chạy được với bảng phí JSON.
 */
export function getSupabase(): SupabaseClient | null {
  if (client === undefined) {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();
    client =
      SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
        ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false },
          })
        : null;
  }
  return client;
}
