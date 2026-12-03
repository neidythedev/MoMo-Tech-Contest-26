# Trợ lý Tính lãi thật

> Trợ lý AI giúp người bán hàng online nhỏ tại Việt Nam biết **còn lại bao nhiêu lãi sau phí** trước khi chốt đơn.

**Dùng thử:** [mo-mo-tech-contest-26.vercel.app](https://mo-mo-tech-contest-26.vercel.app) · **Chủ đề:** MoMo TechDay 2026 · **Ngôn ngữ:** Tiếng Việt

Ứng dụng hỗ trợ người bán trên Shopee, TikTok Shop và Facebook. Bạn có thể nhập thông tin đơn, gửi nội dung/ảnh chat với khách hoặc tải bảng hàng CSV. Hệ thống dùng AI để trích xuất và hỗ trợ tra cứu; các khoản lãi, phí và giá đề xuất được tính bằng công thức từ dữ liệu đã xác định để người bán có thể kiểm tra.

## Tính năng

- **Tính lãi và giá bán:** tính giá niêm yết, lãi ròng, giá hòa vốn và giá theo mục tiêu cho Shopee/TikTok Shop; tính lãi đơn Facebook theo giá vốn, phí ship, COD, quảng cáo và giá khách trả.
- **Trợ lý chốt đơn:** đọc tin nhắn hoặc ảnh chat để điền thông tin đơn, nhận diện dữ liệu còn thiếu và hỗ trợ soạn câu trả lời khách.
- **So sánh phương thức thanh toán:** với đơn Facebook, so sánh COD và chuyển khoản MoMo, có tính đến chi phí vận chuyển/hoàn hàng theo giả định đầu vào; tạo QR VietQR có số tiền.
- **Phân tích bảng hàng** tại `/phan-tich`: tải CSV, xem lãi/lỗ và so sánh Shopee với TikTok Shop, thử các giả định phí ship/quảng cáo và xuất kết quả CSV.
- **Theo dõi đơn Facebook** tại `/don-da-chot`: lưu đơn theo mã ẩn danh, xem lãi theo ngày/sản phẩm và nhận diện đơn lỗ.
- **Cập nhật biểu phí** tại `/cap-nhat-phi`: kiểm tra nguồn biểu phí, xem thay đổi và duyệt đề xuất cập nhật.
- **Báo giá vận chuyển GHTK:** dùng API khi có cấu hình; nếu chưa có, giao diện dùng mức ước tính để tham khảo.

## Chạy trên máy

### Yêu cầu

- Node.js **24 trở lên** (xem `engines` trong `package.json`).
- npm đi kèm Node.js.

### Cài đặt và khởi chạy

```bash
git clone <URL-repository>
cd MoMo-Tech-Contest-26/Profit-Assistant
npm install
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000). Nếu đã tải mã nguồn về máy, bỏ qua `git clone` và vào thẳng thư mục `Profit-Assistant`.

Ứng dụng có thể chạy máy tính lãi với bảng phí mẫu đóng gói sẵn mà không cần API key. Muốn bật dịch vụ ngoài, tạo `.env.local` từ mẫu:

```bash
# macOS / Linux
cp .env.example .env.local
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env.local
```

Điền các giá trị cần thiết vào `.env.local`; không commit file này hoặc các khóa bí mật lên Git.

### Biến môi trường

Tất cả biến dưới đây đều có thể để trống khi không dùng tính năng tương ứng. Tên và chú thích đầy đủ cũng có trong [.env.example](.env.example).

| Biến | Tác dụng |
| --- | --- |
| `GEMINI_API_KEY` | Bật các tác vụ AI như đọc nội dung/ảnh chat, phân loại ngành hàng, hỗ trợ ghép phí và tư vấn. |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Chọn model Gemini chính và dự phòng. |
| `DATABASE_URL` | Kết nối Neon Postgres để lưu đơn và dữ liệu cập nhật biểu phí; sau khi cấu hình, chạy `npm run db:setup`. |
| `ADMIN_TOKEN` | Bảo vệ thao tác duyệt cập nhật biểu phí. |
| `CRON_SECRET` | Xác thực lịch kiểm tra biểu phí định kỳ trên Vercel. |
| `GHTK_API_TOKEN`, `GHTK_CLIENT_SOURCE` | Kết nối API báo giá vận chuyển GHTK; thiếu token thì dùng mức ước tính. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Cấu hình tương thích cho nguồn dữ liệu Supabase tùy chọn; khóa chỉ được dùng phía server. |

### Lệnh npm

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev` | Chạy máy chủ phát triển. |
| `npm run build` | Tạo bản build production. |
| `npm start` | Chạy bản production đã build. |
| `npm run lint` | Kiểm tra quy tắc ESLint. |
| `npm run typecheck` | Sinh kiểu tuyến Next.js và kiểm tra TypeScript. |
| `npm test` | Chạy bộ kiểm thử Vitest. |
| `npm run test:watch` | Chạy Vitest ở chế độ theo dõi. |
| `npm run db:setup` | Tạo/cập nhật schema và nạp dữ liệu ban đầu vào Neon. |

### Triển khai

Ứng dụng được cấu hình triển khai trên Vercel. Chọn `Profit-Assistant` làm **Root Directory**, cài các biến môi trường cần dùng trong cấu hình dự án, rồi triển khai. Lịch kiểm tra phí được khai báo trong `vercel.json` và cần `CRON_SECRET` khi bật.

## Công nghệ

- **Next.js 16** với App Router và Route Handlers; **React 19**; **TypeScript**.
- **Tailwind CSS 4** và CSS của ứng dụng cho giao diện; **Plotly.js** cho biểu đồ.
- **Google Gemini** qua `@google/genai` cho đọc văn bản/ảnh và các tác vụ hỗ trợ bằng AI.
- **Neon Postgres** qua `@neondatabase/serverless`; tích hợp Supabase tùy chọn; **Vercel** cho hosting và lịch chạy định kỳ.
- **Zod** kiểm tra dữ liệu; **Vitest** kiểm thử; **ESLint** và TypeScript hỗ trợ chất lượng mã.
- Tích hợp dịch vụ ngoài: **GHTK** để báo giá vận chuyển; **VietQR** để tạo QR thanh toán; nguồn biểu phí công khai của Shopee và TikTok Shop.

## Thư viện mã nguồn mở

Các thư viện trực tiếp khai báo trong `package.json`:

| Thư viện | Phiên bản khai báo | Mục đích |
| --- | --- | --- |
| `next` | 16.4.6 | Framework web và API. |
| `react`, `react-dom` | 19.3.0 | Giao diện React. |
| `@google/genai` | ^3.6.1 | Kết nối Gemini API. |
| `@neondatabase/serverless` | ^1.2.2 | Kết nối Neon Postgres. |
| `@supabase/supabase-js` | ^2.119.2 | Kết nối Supabase tùy chọn. |
| `zod` | ^4.6.7 | Kiểm tra và xác thực dữ liệu. |
| `unpdf` | ^2.2.3 | Đọc nội dung biểu phí PDF. |
| `jsqr` | ^1.4.0 | Đọc QR từ ảnh. |
| `qrcode` | ^1.5.4 | Tạo ảnh QR thanh toán. |
| `plotly.js-dist-min` | ^4.3.1 | Hiển thị biểu đồ. |
| `server-only` | ^0.0.1 | Đánh dấu mô-đun chỉ chạy phía máy chủ. |
| `tailwindcss` | 4.3.3 | Tiện ích CSS. |
| `@tailwindcss/turbopack` | 4.3.3 | Tích hợp Tailwind với Turbopack. |
| `typescript` | ^5 | Kiểm tra kiểu tĩnh. |
| `vitest` | ^5.1.2 | Chạy kiểm thử. |
| `eslint`, `eslint-config-next` | ^9, 16.4.6 | Phân tích tĩnh và quy tắc Next.js. |

Ngoài ra còn có các gói kiểu TypeScript như `@types/node`, `@types/react`, `@types/react-dom`, `@types/plotly.js` và `@types/qrcode`. Phiên bản cài cụ thể được khóa trong `package-lock.json`. Thông tin giấy phép của từng gói được công bố trong metadata của gói tương ứng; hãy kiểm tra metadata/lockfile trước khi phân phối lại theo yêu cầu của cuộc thi.

## Tài sản và dữ liệu có sẵn

| Tài sản/dữ liệu | Nguồn và ghi chú | Vị trí |
| --- | --- | --- |
| Bảng phí Shopee và TikTok Shop | Dữ liệu ứng dụng đã chuẩn hóa từ các biểu phí PDF công khai; phạm vi/ngày áp dụng được ghi trong dữ liệu nguồn và fixture. | `src/lib/fees/fee-catalog.json`, `src/lib/fees/fee-table.sample.json`, `docs/data/` |
| PDF biểu phí mẫu | Fixture dùng phát triển và kiểm thử bộ đọc PDF; không thay thế việc kiểm tra biểu phí mới nhất từ sàn. | `src/lib/fees/updates/__fixtures__/` |
| Bảng phí CSV đầy đủ | Tệp dữ liệu tổng hợp đi kèm tài liệu dự án. | `docs/data/fees_day_du.csv` |
| Nguồn tham chiếu biểu phí Shopee | Thông tin nguồn dùng trong quy trình cập nhật. | `docs/data/shopee-fee-sources.json` |
| Mẫu bảng hàng | CSV mẫu để thử luồng phân tích danh mục. | `sample-products.csv`, `public/mau-bang-hang.csv` |
| Mẫu hội thoại/đơn CSV | Dữ liệu mẫu để thử luồng trợ lý chat. | `mau-chat-csv-15-san-pham.csv` |
| Logo và biểu tượng | Bộ nhận diện đi kèm mã nguồn. | `public/assets/`, `src/app/icon.png`, `src/app/favicon.ico` |
| Tài liệu, prototype và hướng dẫn | Tài liệu sản phẩm, đề xuất, prototype và tài liệu sử dụng. | `docs/` |
| Schema cơ sở dữ liệu | SQL cho đơn hàng, cập nhật phí và Supabase. | `db/`, `supabase/migrations/` |

Dữ liệu biểu phí và phí giao nhận có thể thay đổi theo thời gian, ngành hàng, loại shop và chương trình của nền tảng. Xem nguồn/ngày áp dụng trong dữ liệu đi kèm và xác nhận lại trên trang chính thức trước khi dùng để quyết định kinh doanh. Mức phí COD, thuế hoặc xác suất hoàn/hủy có thể là giả định đầu vào, không phải cam kết của đơn vị vận chuyển hay sàn.

## AI đã sử dụng

| Công cụ | Cách sử dụng |
| --- | --- |
| **Google Gemini API** | Tích hợp trong sản phẩm: đọc nội dung và ảnh chat, hỗ trợ phân loại/ghép mô tả với biểu phí, trích xuất thông tin và tạo tư vấn dựa trên dữ liệu có sẵn. Các tác vụ cần API key Gemini. |
| **Claude Code (Anthropic)** | Hỗ trợ nhóm trong quá trình phát triển mã nguồn, kiểm thử và tài liệu. |
| **Codex (OpenAI)** | Hỗ trợ nhóm trong quá trình phát triển mã nguồn. |

AI hỗ trợ diễn giải và nhận diện dữ liệu; kết quả tài chính được tính bằng mã công thức của ứng dụng. Người bán nên kiểm tra các trường được trích xuất và giả định phí trước khi báo giá.

## Cấu trúc chính

```text
Profit-Assistant/
├── src/app/                  # Trang giao diện và API routes
├── src/lib/calc/             # Công thức lãi, đơn hàng và thanh toán
├── src/lib/agents/           # Tác vụ AI, khớp phí và cập nhật biểu phí
├── src/lib/fees/             # Danh mục phí, đọc PDF và quy trình cập nhật
├── src/lib/portfolio/        # Đọc, phân tích bảng hàng CSV
├── src/lib/orders/           # Lưu đơn, phân tích lịch sử và QR thanh toán
├── src/lib/shipping/         # Báo giá GHTK và ước tính vận chuyển
├── public/                   # Tài sản giao diện và mẫu CSV
├── db/                       # Schema SQL
├── scripts/                  # Tiện ích thiết lập dữ liệu
└── docs/                     # Dữ liệu, tài liệu sản phẩm và hướng dẫn
```

## Dữ liệu và bảo mật

- Không cần tài khoản để dùng các chức năng tính toán cơ bản.
- Đơn được liên kết bằng mã định danh ngẫu nhiên; khi dùng cơ sở dữ liệu, ứng dụng lưu hash của mã và truy vấn theo mã đó.
- Server tính lại giá trị đơn trước khi lưu, thay vì tin con số do trình duyệt gửi lên.
- Agent cập nhật biểu phí tạo đề xuất để người có quyền xem xét và duyệt.
- Không đưa khóa API, token hoặc `.env.local` vào Git.

## Phạm vi và giới hạn

- Danh mục phí mẫu tập trung vào một số ngành hàng và loại shop; phí thực tế tùy chính sách hiện hành của từng nền tảng.
- API Gemini, GHTK và cơ sở dữ liệu cần cấu hình riêng; trải nghiệm thay đổi theo các dịch vụ được bật.
- Khi thiếu dữ liệu hoặc dịch vụ ngoài, ứng dụng có thể dùng mức ước tính/giả định đã nêu thay vì báo giá xác nhận.
- Kết quả là công cụ tham khảo hỗ trợ người bán, không phải xác nhận phí chính thức từ sàn hoặc đơn vị vận chuyển.

## Tài liệu liên quan

- [Tài liệu nộp bài](docs/nop-bai/)
- [Hướng dẫn sử dụng](docs/nop-bai/huong-dan-su-dung.html)
- [Các ca kiểm thử](docs/TEST_CASES.md)
- [Mô tả bộ khớp biểu phí](docs/FEE_MATCHER.md)
