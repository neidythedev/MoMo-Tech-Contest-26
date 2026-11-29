-- Bảng phí đã duyệt và luồng cập nhật phí (agent đề xuất → người duyệt).
-- Chạy bằng `npm run db:setup` (an toàn khi chạy lại nhiều lần).

-- Bảng phí đang dùng: app chỉ đọc bảng này.
create table if not exists fee_catalog (
  id text primary key,
  platform text not null check (platform in ('shopee', 'tiktok')),
  category text not null check (category in ('thoi_trang', 'van_phong_pham', 'sac_dep')),
  level1 text not null,
  level2 text not null,
  level3 text not null default '',
  rate numeric(7, 6) not null check (rate >= 0 and rate < 1),
  effective_from date not null,
  source_document text not null,
  source_url text not null,
  reliability text not null default 'chinh_thuc',
  updated_at timestamptz not null default now()
);

-- File nguồn đang dùng cho mỗi sàn (dấu vân tay để biết file có đổi không).
create table if not exists fee_sources (
  platform text primary key check (platform in ('shopee', 'tiktok')),
  url text not null,
  content_hash text not null,
  title text not null,
  effective_from date not null,
  updated_at timestamptz not null default now()
);

-- Đề xuất thay đổi do agent tạo, chờ người duyệt. Dòng đã duyệt giữ lại làm lịch sử.
create table if not exists fee_proposals (
  id bigserial primary key,
  platform text not null check (platform in ('shopee', 'tiktok')),
  kind text not null check (kind in ('changed', 'added', 'removed')),
  category text not null,
  level1 text not null,
  level2 text not null,
  level3 text not null default '',
  current_id text,
  old_rate numeric(7, 6),
  new_rate numeric(7, 6),
  source_url text not null,
  source_hash text not null,
  source_title text not null,
  effective_from date not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'superseded')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists fee_proposals_pending_idx on fee_proposals (platform, status);

-- Nhật ký mỗi lần agent kiểm tra.
create table if not exists fee_checks (
  id bigserial primary key,
  platform text not null,
  url text not null,
  status text not null,
  message text not null,
  checks jsonb not null default '[]',
  created_at timestamptz not null default now()
);
