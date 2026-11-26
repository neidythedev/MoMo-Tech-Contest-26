# Trợ lý Tính lãi thật

Trợ lý AI giúp chủ shop trên Shopee và TikTok Shop tính **lãi ròng thật** và **giá hòa vốn** trước khi chốt đơn, rồi soạn sẵn 2–3 phương án báo giá kèm tin nhắn gửi khách. Dự thi MoMo TechDay 2026, chủ đề Trợ lý AI.

**Nguyên tắc:** số do công thức tính, lời do AI viết. AI không bao giờ tự đưa ra con số; mọi con số đi qua `src/lib/calc` và bảng phí đã được người duyệt.

## Chạy trên máy

Cần Node.js 24 trở lên.

```bash
npm install
cp .env.example .env.local   # rồi điền key
npm run dev                  # http://localhost:3000
```

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy bản phát triển |
| `npm test` | Chạy unit test (Vitest) |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Build bản production |

Chưa cấu hình Supabase thì app đọc bảng phí mẫu `src/lib/fees/fee-table.sample.json`. **Số trong bảng mẫu là số minh họa, không phải phí thật của sàn.**

## Cấu trúc

```
src/
├── app/
│   ├── page.tsx                 M6  Giao diện chính
│   └── api/
│       ├── quote/route.ts       POST: câu hỏi → kết quả agent tổng hợp
│       └── fees/refresh/route.ts POST (admin): chạy agent cập nhật phí
├── lib/
│   ├── contracts/               3 "chỗ nối" dữ liệu giữa các module (zod)
│   ├── calc/                    M1  Công thức lãi ròng, hòa vốn, giá cho lãi X%
│   ├── fees/                    Đọc bảng phí đã duyệt (Supabase hoặc JSON mẫu)
│   ├── agents/
│   │   ├── orchestrator.ts      M4  Agent tổng hợp
│   │   ├── tools.ts             Công cụ agent gọi, bọc lớp tính toán
│   │   ├── verifier.ts          M5  Kiểm tra số trong văn bản AI
│   │   └── fee-research.ts      M2/M3 Agent cập nhật phí (Google Search)
│   ├── ai/gemini.ts             Client Gemini dùng chung
│   ├── db/supabase.ts           Client Supabase phía server
│   ├── env.ts                   Đọc và kiểm tra biến môi trường
│   ├── http.ts                  Phản hồi lỗi, kiểm tra quyền admin
│   └── errors.ts
supabase/migrations/             Schema: fees, fee_proposals, query_logs
```

## Chỗ nối dữ liệu (`src/lib/contracts`)

| Chỗ nối | Schema | Từ → đến |
|---|---|---|
| 1. Bảng phí | `FeeRowSchema` | Trân → Bách |
| 2. Kết quả agent tổng hợp | `QuoteResponseSchema` | Bách → Thiện |
| 3. Đề xuất cập nhật phí | `FeeProposalSchema` | Thiện → Bách, Trân |

Đổi một schema thì báo cả đội, vì nó là "hợp đồng" giữa các phần.

## Phân công

| Module | Người | Trạng thái |
|---|---|---|
| M1 Công thức + test | Bách | Đã có, 24 test pass |
| M1 Bảng phí thật + Supabase | Trân | Chưa (đang dùng bảng mẫu) |
| M2/M3 Agent cập nhật phí + trang duyệt | Thiện | Khung, API trả 501 |
| M4 Agent tổng hợp | Bách | Khung, API trả 501 |
| M5 Kiểm tra số | Bách | Đã có bản đầu + test |
| M6 Giao diện | Thiện | Trang tạm |
| M7 Deploy | Thiện | Chưa |

## Quy tắc làm việc

- Mỗi người một nhánh (`feat/<tên-việc>`), mở Pull Request vào `main`.
- Chỉ merge khi CI xanh: lint, typecheck, test, build (`.github/workflows/ci.yml` ở gốc repo).
- Không commit `.env.local` hay bất kỳ API key nào.

## Công nghệ và tài sản sử dụng

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zod, `@google/genai` (Gemini API), `@supabase/supabase-js`, Vitest. Font Be Vietnam Pro (Google Fonts). Mã nguồn khởi tạo bằng `create-next-app`; khung dự án được dựng với sự hỗ trợ của Claude Code.
