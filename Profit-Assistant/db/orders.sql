-- Đơn đã chốt của người bán, không cần tài khoản.
-- Trình duyệt giữ một mã ẩn danh ngẫu nhiên; database chỉ lưu SHA-256 của mã (owner_hash),
-- nên lộ database cũng không lộ mã. Số tiền được server tính lại từ `input` bằng calculateOrder.

create table if not exists saved_orders (
  id bigserial primary key,
  owner_hash text not null check (owner_hash ~ '^[0-9a-f]{64}$'),
  closed_at timestamptz not null default now(),
  platform text not null check (platform in ('shopee', 'tiktok', 'facebook')),
  category text not null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  revenue numeric(14, 0) not null,
  cost numeric(14, 0) not null,
  fees numeric(14, 0) not null,
  profit numeric(14, 0) not null,
  input jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists saved_orders_owner_idx on saved_orders (owner_hash, closed_at desc);

-- Ảnh mã QR nhận tiền MoMo của shop, một ảnh mỗi mã ẩn danh. Lưu dạng data URL ảnh (đã kiểm tra định dạng).
create table if not exists shop_payment_qr (
  owner_hash text primary key check (owner_hash ~ '^[0-9a-f]{64}$'),
  image text not null check (image ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'),
  updated_at timestamptz not null default now()
);

-- Nội dung mã VietQR đọc được từ ảnh (nếu có), để tạo mã riêng cho từng đơn có sẵn số tiền.
alter table shop_payment_qr add column if not exists payload text check (payload is null or length(payload) <= 512);
