# Profit Assistant — Trợ lý Tính lãi thật

Ứng dụng Next.js hỗ trợ người bán hàng trên Shopee, TikTok Shop và Facebook tính lãi ròng trước khi chốt đơn. Giao diện được triển khai từ prototype của nhóm; công thức tính chạy độc lập với AI.

## Chạy ứng dụng

Cần Node.js 24 trở lên.

```powershell
npm install
npm run dev
```

Mở http://localhost:3000. **Không cần tạo `.env.local` hoặc nhập API key để xem giao diện, tính lãi, sửa phí, xem giá hòa vốn và tạo tin nhắn mẫu.**

Tùy chọn, tạo `.env.local` từ `.env.example` để bật Gemini hoặc Supabase:

```powershell
Copy-Item .env.example .env.local
```

Điền `GEMINI_API_KEY` và `GEMINI_MODEL` để bật phân tích tin nhắn và viết lời bằng Gemini. Nếu thiếu Gemini key, phần tính toán và tin nhắn mẫu vẫn hoạt động.

Khi có `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`, API đọc các dòng phí đã duyệt trong Supabase. Nếu thiếu cấu hình, bảng phí sẽ đọc từ JSON cục bộ trong `src/lib/fees/fee-table.sample.json` và danh mục dòng ngành trong `src/lib/fees/fee-catalog.json`. Nếu Supabase lỗi hoặc chưa có dữ liệu, API cũng tự chuyển về JSON.

## Tính năng

- Chọn Shopee, TikTok Shop hoặc Facebook.
- Chọn ngành và dòng sản phẩm; thay đổi thủ công tỷ lệ phí nếu biết mức thực tế của shop.
- Tính lãi, biên lãi, giá hòa vốn và giá đạt biên lãi mục tiêu ngay khi thay đổi đầu vào.
- Nhập voucher shop, ship, COD, quảng cáo, thuế, Voucher Xtra và PiShip.
- Phân tích câu hỏi và soạn lại tin nhắn bằng Gemini khi đã cấu hình key; nếu không, dùng tin nhắn mẫu với số liệu từ công thức.
- Sao chép tin nhắn để trả lời khách.

## Công thức và biểu phí

Công thức trong `src/lib/calc/order.ts` bám theo tài liệu `docs/product/Tính lãi thật.pdf`:

- Giá sau voucher shop = giá niêm yết − voucher shop.
- Phí sàn tính trên giá sau voucher theo dòng ngành đã chọn.
- Phí thanh toán tính trên giá sau voucher cộng ship khách trả.
- Phí xử lý đơn và PiShip tính một lần mỗi đơn; Voucher Xtra tính từng sản phẩm, tối đa 50.000đ/sản phẩm.
- Lãi ròng = doanh thu sau voucher − các khoản bị trừ − giá vốn.
- Giá hòa vốn và giá mục tiêu được giải ngược từ cùng các tỷ lệ, chi phí cố định; kết quả giá làm tròn lên.

Dữ liệu ngành được lọc từ `docs/data/fees_day_du.csv` cho ba ngành trong prototype: thời trang, văn phòng phẩm và sắc đẹp. Mức shop thường trong dữ liệu có hiệu lực từ 23/05/2026 (Shopee) và 03/07/2026 (TikTok Shop). Phí thanh toán 6%, phí đơn 3.000đ, thuế khấu trừ 1,5%, Voucher Xtra và PiShip là các giả định theo PDF/prototype, có thể chỉnh trong giao diện. Facebook không áp phí sàn; ship/COD nhập tay.

Các khoản thuế và phí có thể khác theo shop, chương trình hoặc lần cập nhật biểu phí. Hãy kiểm tra nguồn và sửa giả định trước khi dùng kết quả để quyết định giá. Dữ liệu hiện nhắm tới shop thường/Marketplace, không phải TikTok Mall.

Nguồn chính thức được liên kết trong ứng dụng:

- [Shopee — Biểu phí cố định](https://banhang.shopee.vn/edu/article/2139)
- [TikTok Shop — Platform Commission Fee](https://seller-vn.tiktok.com/university/essay?knowledge_id=3396736626312961)
- [GHN — Tính phí giao hàng](https://developer.ghn.vn/en/docs/order/calculate-fee)
- [GHTK — Tính phí vận chuyển](https://api.ghtk.vn/en/docs/submit-order/calculate-shipping-fee)

## API

- `GET /api/fees`: trả danh mục phí, dữ liệu ngành đang duyệt và chế độ lưu trữ đang dùng.
- `POST /api/quote` với `action: "calculate"`: tính kết quả bằng công thức server.
- `POST /api/quote` với `action: "extract"`: trích thông số từ tin nhắn bằng Gemini.
- `POST /api/quote` với `action: "draft"`: viết tin nhắn bằng Gemini; nếu thiếu key hoặc kết quả AI có số chưa được xác minh, dùng mẫu cục bộ.

## Lệnh thường dùng

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy môi trường phát triển |
| `npm run lint` | Kiểm tra ESLint |
| `npm run typecheck` | Sinh kiểu Next.js và kiểm tra TypeScript |
| `npm test` | Chạy Vitest |
| `npm run build` | Tạo bản build production |
| `npm start` | Chạy bản build production |

## Cấu trúc chính

```text
src/app/                 Giao diện và API routes
src/lib/calc/            Công thức thuần, dùng ở client và server
src/lib/fees/            JSON phí cục bộ và repository Supabase/JSON
src/lib/agents/          Trợ lý Gemini và kiểm tra số
src/lib/contracts/       Schema dữ liệu Zod
supabase/migrations/     Cấu trúc các bảng Supabase
docs/                    Prototype, tài liệu, CSV phí và kế hoạch
```

Không commit `.env.local`, API key hoặc Supabase service role key.
