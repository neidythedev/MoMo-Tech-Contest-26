/**
 * Tạo bảng (db/fee-updates.sql, db/orders.sql) và nạp dữ liệu ban đầu vào Neon:
 * - fee_catalog: bảng phí đóng gói sẵn (src/lib/fees/fee-catalog.json), chỉ khi bảng còn trống.
 * - fee_sources: file PDF Shopee đang dùng, để agent biết file nào là bản hiện tại.
 * Chạy lại nhiều lần vẫn an toàn: không ghi đè bảng phí đã duyệt.
 *
 * Cách chạy: npm run db:setup   (đọc DATABASE_URL từ .env.local hoặc biến môi trường)
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root));

const SHOPEE_SOURCE = {
  url: "https://mms.file.susercontent.com/api/v4/11195002/mms/vn-11195002-bmlg2-mrk2735xcsg73b?app_type=shopee",
  title: "Shopee non-Mall_Phi Co Dinh tu 23.05.2026",
  effectiveFrom: "2026-05-23",
  fixture: "src/lib/fees/updates/__fixtures__/shopee-non-mall-2026-05-23.pdf",
};

if (!process.env.DATABASE_URL) {
  console.error("Thiếu DATABASE_URL. Chạy `vercel env pull .env.local` hoặc chép từ Vercel → Storage → Neon.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

for (const file of ["db/fee-updates.sql", "db/orders.sql"]) {
  const statements = read(file)
    .toString()
    .split(/;\s*$/m)
    .map((statement) => statement.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
  for (const statement of statements) await sql.query(statement);
  console.log(`Đã tạo/kiểm tra ${statements.length} lệnh trong ${file}`);
}

const [{ count }] = await sql`select count(*)::int as count from fee_catalog`;
if (count === 0) {
  const catalog = JSON.parse(read("src/lib/fees/fee-catalog.json").toString());
  await sql.transaction((txn) =>
    catalog.map(
      (row) => txn`insert into fee_catalog (id, platform, category, level1, level2, level3, rate,
          effective_from, source_document, source_url, reliability)
        values (${row.id}, ${row.platform}, ${row.category}, ${row.level1}, ${row.level2}, ${row.level3},
          ${row.rate}, ${row.effectiveFrom}, ${row.sourceDocument}, ${row.sourceUrl}, ${row.reliability})`,
    ),
  );
  console.log(`Đã nạp ${catalog.length} dòng phí vào fee_catalog`);
} else {
  console.log(`fee_catalog đã có ${count} dòng, giữ nguyên (không ghi đè phí đã duyệt)`);
}

const hash = createHash("sha256").update(read(SHOPEE_SOURCE.fixture)).digest("hex");
const inserted = await sql`insert into fee_sources (platform, url, content_hash, title, effective_from)
  values ('shopee', ${SHOPEE_SOURCE.url}, ${hash}, ${SHOPEE_SOURCE.title}, ${SHOPEE_SOURCE.effectiveFrom})
  on conflict (platform) do nothing returning platform`;
console.log(inserted.length > 0 ? "Đã ghi file nguồn Shopee đang dùng" : "fee_sources đã có Shopee, giữ nguyên");
