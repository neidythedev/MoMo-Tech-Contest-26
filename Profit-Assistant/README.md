# Trợ lý Tính lãi thật (Profit Assistant)

Trợ lý AI cho người bán hàng online nhỏ trên **Shopee, TikTok Shop và Facebook**: đọc tin nhắn hoặc ảnh đoạn chat với khách, tự tra đúng phí sàn của sản phẩm, rồi tính **lãi ròng thật** trước khi chốt đơn. Đơn Facebook có báo giá ship GHTK, so sánh khách trả khi nhận hàng (COD) với chuyển trước qua MoMo, và mã QR MoMo có sẵn số tiền.

- **Dùng thử:** https://mo-mo-tech-contest-26.vercel.app (không cần đăng nhập)
- **Chủ đề MoMo TechDay 2026:** Trợ lý AI (trợ lý bán hàng, trợ lý tài chính cho người bán, trợ lý thanh toán)
- **Người dùng:** chủ shop online nhỏ, tự bán, tự tính giá

## AI làm gì trong sản phẩm

AI là phần tạo ra giá trị chính; mọi con số vẫn tính bằng công thức để không bịa số.

| Agent | Việc làm | File |
| --- | --- | --- |
| Đọc đơn | Đọc tin nhắn hoặc ảnh chat (Gemini, có nhìn ảnh): sàn, sản phẩm, giá, giá khách trả, số lượng, ai trả ship, COD; thiếu thì hỏi lại và tô đỏ ô thiếu | `src/app/api/quote/route.ts` |
| Khớp phí sàn | Ghép mô tả sản phẩm với đúng dòng trong bảng phí chính thức (từ khoá trước, Gemini chọn khi còn nhiều khả năng; AI chỉ được trả mã dòng có trong bảng) | `src/lib/agents/fee-matcher.ts` |
| Cập nhật biểu phí | Hằng ngày tải PDF biểu phí chính thức của Shopee/TikTok, kiểm tra 5 lớp (tên miền, đúng PDF, cấu trúc bảng, đúng đối tượng và ngày, độ trùng khớp), so với bảng đang dùng, tạo đề xuất để người duyệt; TikTok tự tìm file mới trên trang chính thức | `src/lib/agents/fee-update.ts`, `src/lib/fees/updates/` |
| Tư vấn | Viết câu trả lời khách và kế hoạch bán hàng từ số liệu đã tính; số nào không có trong dữ liệu thì bỏ câu trả lời AI, dùng mẫu | `src/app/api/quote/route.ts` |

## Tính năng

- **Máy tính lãi:** Shopee/TikTok tính giá nên niêm yết cho từng món (phí sàn theo ngành, phí thanh toán, phí đơn, thuế, voucher); Facebook tính lãi của đơn đang chốt (ship, COD, quảng cáo, giá khách trả); giá hoà vốn và giá đạt lãi mục tiêu.
- **Trợ lý chat:** gõ tin nhắn, dán ảnh đoạn chat, hoặc gửi file CSV bảng hàng.
- **Phân tích bảng hàng (`/phan-tich`):** tải CSV, mỗi món tính như một đơn riêng trên cả hai sàn; món lời/lỗ, nên bán ở sàn nào, mỗi 100.000đ doanh thu đi đâu, thử giả định quảng cáo/ship, xuất CSV.
- **Đơn Facebook đã chốt (`/don-da-chot`):** lưu đơn Facebook không cần tài khoản (mã ẩn danh `TLT-…`), lãi theo ngày và theo món, nhận xét xu hướng và đơn lỗ.
- **Đơn Facebook:** báo giá ship GHTK thật, so sánh COD với chuyển trước qua MoMo (rủi ro bom hàng mất ship hai chiều), mã QR MoMo của shop tự gắn số tiền từng đơn (chuẩn VietQR).
- **Cập nhật bảng phí (`/cap-nhat-phi`):** xem agent kiểm tra biểu phí, duyệt đề xuất (cần mật khẩu admin).

## Chạy trên máy

Cần **Node.js 24** trở lên.

```powershell
cd Profit-Assistant
npm install
npm run dev
```

Mở http://localhost:3000. **Không cần API key** để dùng máy tính lãi, bảng phí đóng gói sẵn, CSV có cột ngành hàng, và báo giá ship tạm tính. Nếu CSV bỏ trống ngành hàng, cần `GEMINI_API_KEY` để Gemini phân loại vào thời trang, văn phòng phẩm hoặc làm đẹp. Các phần AI khác cũng bật khi có biến môi trường:

```powershell
Copy-Item .env.example .env.local
```

| Biến | Bật phần nào |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Đọc tin nhắn/ảnh, khớp phí bằng AI, tư vấn. Nên dùng model Flash-Lite và đặt model dự phòng |
| `DATABASE_URL` | Neon Postgres: bảng phí đã duyệt, agent cập nhật phí, lưu đơn, mã QR. Sau khi có, chạy `npm run db:setup` một lần |
| `ADMIN_TOKEN` | Mật khẩu trang `/cap-nhat-phi` |
| `CRON_SECRET` | Lịch kiểm tra biểu phí hằng ngày trên Vercel (`vercel.json`) |
| `GHTK_API_TOKEN`, `GHTK_CLIENT_SOURCE` | Báo giá ship thật của Giao Hàng Tiết Kiệm. Chat Facebook cần token này để tự báo cước thật; khung ước tính thủ công vẫn có giá tạm tính khi thiếu token |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Tuỳ chọn cũ cho bảng phí theo ngành; không bắt buộc |

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev` | Chạy môi trường phát triển |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm test` | Chạy 104 test (Vitest) |
| `npm run lint`, `npm run typecheck` | ESLint, TypeScript |
| `npm run db:setup` | Tạo bảng và nạp bảng phí ban đầu vào Neon (chạy lại an toàn) |

Triển khai: Vercel, thư mục gốc `Profit-Assistant`, cùng các biến môi trường trên.

## Công nghệ

- **Next.js 16** (App Router, Route Handlers), **React 19**, **TypeScript**
- **Google Gemini** qua `@google/genai` (đọc văn bản và ảnh, đầu ra JSON có schema, có thử lại và model dự phòng)
- **Neon Postgres** (`@neondatabase/serverless`), **Vercel** (hosting, Cron)
- **Zod** kiểm tra mọi dữ liệu vào/ra API; **Vitest** cho test
- API ngoài: GHTK (báo giá ship); trang và file biểu phí chính thức của Shopee, TikTok Shop

## Thư viện mã nguồn mở

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
| --- | --- | --- | --- |
| next | 16.4.6 | MIT | Khung web, API |
| react, react-dom | 19.3.0 | MIT | Giao diện |
| @google/genai | 3.6.1 | Apache-2.0 | Gọi Gemini |
| @neondatabase/serverless | 1.2.2 | MIT | Kết nối Neon Postgres |
| @supabase/supabase-js | 2.119.2 | MIT | Tuỳ chọn bảng phí cũ |
| zod | 4.6.7 | MIT | Kiểm tra dữ liệu |
| unpdf | 2.2.3 | MIT | Đọc PDF biểu phí (pdf.js) |
| jsqr | 1.4.0 | Apache-2.0 | Đọc mã QR MoMo từ ảnh |
| qrcode | 1.5.4 | MIT | Vẽ mã QR có số tiền |
| server-only | 0.0.1 | MIT | Chặn mã server lọt ra trình duyệt |
| typescript | 5.9.3 | Apache-2.0 | Ngôn ngữ |
| tailwindcss, @tailwindcss/turbopack | 4.3.3 | MIT | Công cụ CSS |
| vitest | 5.1.2 | MIT | Test |
| eslint, eslint-config-next | 9.x, 16.4.6 | MIT | Kiểm tra mã |

## Tài sản có sẵn

| Tài sản | Nguồn | Vị trí |
| --- | --- | --- |
| Biểu phí cố định Shopee (shop thường, từ 23/05/2026) | Shopee, PDF chính thức | `src/lib/fees/updates/__fixtures__/`, `docs/data/shopee-fee-sources.json` |
| Biểu phí TikTok Shop (từ 20/10/2026, cột shop thường từ 03/07/2026) | TikTok Shop, PDF chính thức | `src/lib/fees/updates/__fixtures__/` |
| Bảng phí đầy đủ 3.479 dòng (Shopee + TikTok) | Nhóm tổng hợp từ hai PDF trên | `docs/data/fees_day_du.csv` → `src/lib/fees/fee-catalog.json` (455 dòng của 3 ngành) |
| Biểu phí ship GHTK, phí hoàn hàng, phí thu hộ | ghtk.vn, API GHTK | `src/lib/shipping/`, `src/lib/calc/payment.ts` |
| Tỉ lệ bom hàng COD 8–12% | Goship trích VECOM | `src/lib/calc/payment.ts` |
| Phí nhận tiền MoMo | momo.vn | `src/lib/calc/payment.ts` |
| Tài liệu sản phẩm, prototype giao diện, logo nhóm | Nhóm tự làm | `docs/product/`, `docs/prototype.html`, `public/assets/` |

## Công cụ AI đã dùng

| Công cụ | Dùng ở đâu |
| --- | --- |
| Google Gemini (API) | Trong sản phẩm: đọc tin nhắn/ảnh, khớp phí, tư vấn, tìm thông báo phí |
| Claude Code (Anthropic) | Hỗ trợ viết mã, test, tài liệu trong quá trình phát triển |
| Codex (OpenAI) | Hỗ trợ viết mã trong quá trình phát triển |

## Cấu trúc thư mục

```text
src/app/                 Giao diện các trang và API routes
src/lib/calc/            Công thức tính lãi, so sánh COD với MoMo (thuần, có test)
src/lib/agents/          Agent đọc đơn, khớp phí, cập nhật biểu phí, tìm thông báo
src/lib/fees/            Bảng phí, đọc PDF Shopee/TikTok, so sánh và lưu đề xuất
src/lib/portfolio/       Đọc CSV bảng hàng và phân tích
src/lib/orders/          Mã ẩn danh, lưu đơn, phân tích lịch sử, QR MoMo (VietQR)
src/lib/shipping/        Báo giá ship GHTK và giá tạm tính
db/                      Cấu trúc bảng Neon
scripts/db-setup.mjs     Tạo bảng và nạp dữ liệu ban đầu
docs/                    Đề bài, proposal, dữ liệu phí, tài liệu nộp bài
```

## Bảo mật và dữ liệu

- Không cần tài khoản. Đơn và mã QR lưu theo mã ẩn danh 100 bit trong trình duyệt; database chỉ lưu SHA-256 của mã, mỗi truy vấn chỉ thấy dữ liệu của đúng mã đó.
- Số tiền của đơn được server tính lại, không tin số trình duyệt gửi lên.
- Bảng phí chỉ đổi khi người duyệt bấm Duyệt; agent chỉ tạo đề xuất.
- Không commit `.env.local` hay bất kỳ khoá nào.

## Giới hạn

- Bảng phí hiện có 3 ngành (thời trang, văn phòng phẩm, sắc đẹp), shop thường, không gồm shop Mall.
- Phí thanh toán, phí đơn, thuế là giả định mặc định, người bán sửa được.
- Tỉ lệ bom hàng không có khảo sát chính thức; app cho người bán tự nhập.
