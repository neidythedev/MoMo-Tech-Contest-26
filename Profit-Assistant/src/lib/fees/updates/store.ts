import "server-only";
import { z } from "zod";
import { getDatabase, type Sql } from "@/lib/db/neon";
import {
  bundledCatalog,
  CatalogCategorySchema,
  CatalogPlatformSchema,
  FeeCatalogRowSchema,
  type CatalogCategory,
  type CatalogPlatform,
  type FeeCatalogRow,
} from "@/lib/fees/catalog";
import type { CheckResult } from "./checks";
import type { FeeChangeKind } from "./diff";
import type { FeeCheckReport, FeeCheckStatus, FeeSource, FeeUpdateStore, NewProposals } from "./types";

/** Cột ngày/số đọc dạng chữ (::text) để tránh lệch múi giờ và mất chính xác. */
const CATALOG_COLUMNS = `id, platform, category, level1, level2, level3, rate::text as rate,
  effective_from::text as effective_from, source_document, source_url, reliability`;

const CatalogDbRowSchema = z
  .object({
    id: z.string(),
    platform: z.string(),
    category: z.string(),
    level1: z.string(),
    level2: z.string(),
    level3: z.string(),
    rate: z.coerce.number(),
    effective_from: z.string(),
    source_document: z.string(),
    source_url: z.string(),
    reliability: z.string(),
  })
  .transform((row) =>
    FeeCatalogRowSchema.parse({
      id: row.id,
      platform: row.platform,
      category: row.category,
      level1: row.level1,
      level2: row.level2,
      level3: row.level3,
      rate: row.rate,
      effectiveFrom: row.effective_from,
      sourceDocument: row.source_document,
      sourceUrl: row.source_url,
      reliability: row.reliability,
    }),
  );

async function selectCatalog(sql: Sql, platform?: CatalogPlatform): Promise<FeeCatalogRow[]> {
  const rows = platform
    ? await sql.query(`select ${CATALOG_COLUMNS} from fee_catalog where platform = $1 order by id`, [platform])
    : await sql.query(`select ${CATALOG_COLUMNS} from fee_catalog order by id`);
  return z.array(CatalogDbRowSchema).parse(rows);
}

export type CatalogStorage = "database" | "bundled";

/**
 * Bảng phí app đang dùng: bảng đã duyệt trong database, hoặc bản đóng gói sẵn khi chưa có database.
 * Database lỗi thì vẫn trả bản đóng gói để app không ngừng tính được.
 */
export async function loadFeeCatalog(): Promise<{ rows: FeeCatalogRow[]; storage: CatalogStorage }> {
  const sql = getDatabase();
  if (sql) {
    try {
      const rows = await selectCatalog(sql);
      if (rows.length > 0) return { rows, storage: "database" };
    } catch (error) {
      console.error("Không đọc được bảng phí trong database, dùng bản đóng gói:", error);
    }
  }
  return { rows: [...bundledCatalog], storage: "bundled" };
}

const SourceDbRowSchema = z
  .object({ platform: CatalogPlatformSchema, url: z.string(), content_hash: z.string(), title: z.string(), effective_from: z.string() })
  .transform((row): FeeSource => ({
    platform: row.platform,
    url: row.url,
    contentHash: row.content_hash,
    title: row.title,
    effectiveFrom: row.effective_from,
  }));

/** Lưu trữ của agent cập nhật phí, chạy trên Neon. */
export function createFeeUpdateStore(sql: Sql): FeeUpdateStore {
  return {
    getCatalog: (platform) => selectCatalog(sql, platform),

    async getSource(platform) {
      const rows = await sql`select platform, url, content_hash, title, effective_from::text as effective_from
        from fee_sources where platform = ${platform}`;
      return rows.length > 0 ? SourceDbRowSchema.parse(rows[0]) : null;
    },

    async hasPendingProposals(platform, contentHash) {
      const rows = await sql`select 1 from fee_proposals
        where platform = ${platform} and source_hash = ${contentHash} and status = 'pending' limit 1`;
      return rows.length > 0;
    },

    async saveProposals({ platform, source, changes }: NewProposals) {
      await sql.transaction((txn) => [
        txn`update fee_proposals set status = 'superseded', reviewed_at = now()
          where platform = ${platform} and status = 'pending'`,
        ...changes.map(
          (change) => txn`insert into fee_proposals
            (platform, kind, category, level1, level2, level3, current_id, old_rate, new_rate,
             source_url, source_hash, source_title, effective_from)
            values (${platform}, ${change.kind}, ${change.category}, ${change.level1}, ${change.level2},
              ${change.level3}, ${change.currentId}, ${change.oldRate}, ${change.newRate},
              ${source.url}, ${source.contentHash}, ${source.title}, ${source.effectiveFrom})`,
        ),
      ]);
    },

    async saveSource(source) {
      await sql`insert into fee_sources (platform, url, content_hash, title, effective_from)
        values (${source.platform}, ${source.url}, ${source.contentHash}, ${source.title}, ${source.effectiveFrom})
        on conflict (platform) do update set url = excluded.url, content_hash = excluded.content_hash,
          title = excluded.title, effective_from = excluded.effective_from, updated_at = now()`;
    },

    async recordCheck(report: FeeCheckReport) {
      await sql`insert into fee_checks (platform, url, status, message, checks)
        values (${report.platform}, ${report.url}, ${report.status}, ${report.message}, ${JSON.stringify(report.checks)})`;
    },
  };
}

export interface PendingFeeChange {
  id: number;
  kind: FeeChangeKind;
  category: CatalogCategory;
  level1: string;
  level2: string;
  level3: string;
  currentId: string | null;
  oldRate: number | null;
  newRate: number | null;
  sourceUrl: string;
  sourceTitle: string;
  effectiveFrom: string;
}

export interface FeeCheckLog {
  url: string;
  status: FeeCheckStatus;
  message: string;
  checks: CheckResult[];
  createdAt: string;
}

const nullableNumber = z.string().nullable().transform((value) => (value === null ? null : Number(value)));

const PendingDbRowSchema = z
  .object({
    id: z.coerce.number(),
    kind: z.enum(["changed", "added", "removed"]),
    category: CatalogCategorySchema,
    level1: z.string(),
    level2: z.string(),
    level3: z.string(),
    current_id: z.string().nullable(),
    old_rate: nullableNumber,
    new_rate: nullableNumber,
    source_url: z.string(),
    source_title: z.string(),
    effective_from: z.string(),
  })
  .transform(
    (row): PendingFeeChange => ({
      id: row.id,
      kind: row.kind,
      category: row.category,
      level1: row.level1,
      level2: row.level2,
      level3: row.level3,
      currentId: row.current_id,
      oldRate: row.old_rate,
      newRate: row.new_rate,
      sourceUrl: row.source_url,
      sourceTitle: row.source_title,
      effectiveFrom: row.effective_from,
    }),
  );

const CheckLogDbRowSchema = z
  .object({
    url: z.string(),
    status: z.string(),
    message: z.string(),
    checks: z.array(z.object({ label: z.string(), passed: z.boolean(), detail: z.string() })),
    created_at: z.string(),
  })
  .transform(
    (row): FeeCheckLog => ({
      url: row.url,
      status: row.status as FeeCheckStatus,
      message: row.message,
      checks: row.checks,
      createdAt: row.created_at,
    }),
  );

/** Tình trạng cho trang duyệt: file đang dùng, các lần kiểm tra gần đây, đề xuất đang chờ. */
export async function getFeeUpdateStatus(sql: Sql, platform: CatalogPlatform) {
  const [source, checkRows, pendingRows] = await Promise.all([
    createFeeUpdateStore(sql).getSource(platform),
    sql`select url, status, message, checks, to_char(created_at at time zone 'Asia/Ho_Chi_Minh',
      'YYYY-MM-DD HH24:MI') as created_at from fee_checks where platform = ${platform}
      order by id desc limit 5`,
    sql`select id, kind, category, level1, level2, level3, current_id, old_rate::text as old_rate,
      new_rate::text as new_rate, source_url, source_title, effective_from::text as effective_from
      from fee_proposals where platform = ${platform} and status = 'pending' order by kind, level1, level2, level3`,
  ]);
  return {
    source,
    recentChecks: z.array(CheckLogDbRowSchema).parse(checkRows),
    pending: z.array(PendingDbRowSchema).parse(pendingRows),
  };
}

const ID_PREFIX: Record<CatalogPlatform, string> = { shopee: "sp-", tiktok: "tt-" };

/**
 * Áp dụng các đề xuất được duyệt vào bảng phí và đánh dấu đề xuất bị bỏ qua, trong một transaction.
 * Khi file nguồn không còn đề xuất nào chờ, file đó thành file đang dùng (agent sẽ không đề xuất lại).
 */
export async function reviewFeeProposals(
  sql: Sql,
  platform: CatalogPlatform,
  decision: { approve: number[]; reject: number[] },
): Promise<{ approved: number; rejected: number }> {
  const ids = [...decision.approve, ...decision.reject];
  if (ids.length === 0) return { approved: 0, rejected: 0 };
  const rows = await sql`select id, kind, category, level1, level2, level3, current_id, old_rate::text as old_rate,
    new_rate::text as new_rate, source_url, source_title, effective_from::text as effective_from, source_hash
    from fee_proposals where platform = ${platform} and status = 'pending' and id = any(${ids})`;
  const pending = z
    .array(z.looseObject({ source_hash: z.string() }))
    .parse(rows)
    .map((row) => ({ ...PendingDbRowSchema.parse(row), sourceHash: row.source_hash }));
  const approveSet = new Set(decision.approve);
  const approved = pending.filter((change) => approveSet.has(change.id));
  const rejected = pending.filter((change) => !approveSet.has(change.id));
  const prefix = ID_PREFIX[platform];
  const hashes = [...new Set(pending.map((change) => change.sourceHash))];

  await sql.transaction((txn) => [
    ...approved.map((change) => {
      const document = `${change.sourceTitle}.pdf`;
      switch (change.kind) {
        case "changed":
          return txn`update fee_catalog set rate = ${change.newRate}, effective_from = ${change.effectiveFrom},
            source_document = ${document}, source_url = ${change.sourceUrl}, updated_at = now()
            where id = ${change.currentId}`;
        case "removed":
          return txn`delete from fee_catalog where id = ${change.currentId}`;
        case "added":
          return txn`insert into fee_catalog (id, platform, category, level1, level2, level3, rate,
              effective_from, source_document, source_url)
            select ${prefix} || lpad((coalesce(max(substring(id from 4)::int), 0) + 1)::text, 4, '0'),
              ${platform}, ${change.category}, ${change.level1}, ${change.level2}, ${change.level3},
              ${change.newRate}, ${change.effectiveFrom}, ${document}, ${change.sourceUrl}
            from fee_catalog where platform = ${platform}`;
      }
    }),
    txn`update fee_proposals set status = 'approved', reviewed_at = now() where id = any(${approved.map((change) => change.id)})`,
    txn`update fee_proposals set status = 'rejected', reviewed_at = now() where id = any(${rejected.map((change) => change.id)})`,
    ...hashes.map(
      (hash) => txn`insert into fee_sources (platform, url, content_hash, title, effective_from)
        select platform, source_url, source_hash, source_title, effective_from from fee_proposals
        where platform = ${platform} and source_hash = ${hash}
          and not exists (select 1 from fee_proposals where source_hash = ${hash} and status = 'pending')
        limit 1
        on conflict (platform) do update set url = excluded.url, content_hash = excluded.content_hash,
          title = excluded.title, effective_from = excluded.effective_from, updated_at = now()`,
    ),
  ]);
  return { approved: approved.length, rejected: rejected.length };
}
