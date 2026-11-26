-- Bảng phí đã duyệt: app chỉ đọc bảng này khi tính.
create table public.fees (
  id bigint generated always as identity primary key,
  platform text not null check (platform in ('shopee', 'tiktok')),
  category text not null,
  commission_rate numeric(6, 5) not null check (commission_rate between 0 and 1),
  transaction_rate numeric(6, 5) not null check (transaction_rate between 0 and 1),
  other_rate numeric(6, 5) not null default 0 check (other_rate between 0 and 1),
  updated_at date not null,
  source_url text not null,
  unique (platform, category)
);

-- Đề xuất từ agent cập nhật phí, chờ người duyệt.
create table public.fee_proposals (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('shopee', 'tiktok')),
  category text not null,
  field text not null check (field in ('commissionRate', 'transactionRate', 'otherRate')),
  proposed_rate numeric(6, 5) not null check (proposed_rate between 0 and 1),
  current_rate numeric(6, 5) check (current_rate between 0 and 1),
  source_url text not null,
  source_published_at date,
  found_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz
);

create index fee_proposals_pending_idx on public.fee_proposals (found_at desc)
  where status = 'pending';

-- Log câu hỏi để test và đo thời gian phản hồi.
create table public.query_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  message text not null,
  response jsonb,
  latency_ms integer check (latency_ms >= 0)
);

-- Chỉ server (service role key) được truy cập; trình duyệt không đọc trực tiếp.
alter table public.fees enable row level security;
alter table public.fee_proposals enable row level security;
alter table public.query_logs enable row level security;
