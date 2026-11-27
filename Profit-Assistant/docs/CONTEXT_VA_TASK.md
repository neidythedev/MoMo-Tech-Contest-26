# Context và hướng dẫn task – Trợ lý Tính lãi thật

> Tài liệu cho cả đội (Bách, Thiện, Trân). Đọc phần 1–5 một lần để hiểu bối cảnh; phần 7 là hướng dẫn từng task, mỗi người đọc kỹ task của mình.
> Mã task (T01…T44) khớp với file [`planning/Viec_can_lam.xlsx`](planning/Viec_can_lam.xlsx).

---

## Mục lục

1. [Bối cảnh cuộc thi](#1-bối-cảnh-cuộc-thi)
2. [Sản phẩm](#2-sản-phẩm)
3. [Kiến trúc và flow](#3-kiến-trúc-và-flow)
4. [Công nghệ](#4-công-nghệ)
5. [Repo hiện có gì](#5-repo-hiện-có-gì)
6. [Quyết định cần chốt](#6-quyết-định-cần-chốt)
7. [Hướng dẫn từng task](#7-hướng-dẫn-từng-task)
8. [Quy trình làm việc](#8-quy-trình-làm-việc)
9. [Rủi ro và cách xử lý](#9-rủi-ro-và-cách-xử-lý)
10. [Checklist nộp bài](#10-checklist-nộp-bài)

---

## 1. Bối cảnh cuộc thi

**MoMo TechDay 2026 – vòng loại.** Hạn nộp: **03/12/2026**. Chung kết: 11/12/2026.

**Đề:** tưởng tượng AI thay đổi cách đội ngũ fintech làm việc, và qua đó thay đổi cách con người mua sắm, thanh toán, quản lý tài chính, tự bảo vệ mình; rồi biến ý tưởng thành **sản phẩm dùng được ngay hôm nay**.

**Đội chọn chủ đề:** Trợ lý AI (nhánh trợ lý bán hàng + trợ lý tài chính).

**Yêu cầu bắt buộc của đề:**

| Yêu cầu | Ý nghĩa với đội |
|---|---|
| Sản phẩm cụ thể, dùng được trực tuyến, không chỉ là bản mẫu | Phải có link online chạy thật, không bị lỗi khi giám khảo thử |
| Giám khảo tự dùng thử, không phụ thuộc máy local | Deploy lên Vercel; key AI phải đủ hạn mức |
| AI là thành phần cốt lõi | Phải cho thấy bỏ AI thì sản phẩm mất giá trị chính |
| Nêu rõ đối tượng người dùng | Chủ shop nhỏ trên Shopee và TikTok Shop |

**Bài nộp:**

| Mã | Thành phần | Định dạng |
|---|---|---|
| N1 | Hướng dẫn sử dụng | PDF, tối đa 1 trang A4, có link app và tài khoản thử (nếu có đăng nhập) |
| N2 | Mã nguồn | .zip + README: cách chạy, công nghệ, thư viện mã nguồn mở, công cụ AI đã dùng |
| N3 | Slide | PDF, tối đa 10 trang. **Dùng cho chung kết và không được sửa sau khi nộp** |
| N4 | Video | MP4, tối đa 3 phút, quay sản phẩm chạy thật. Phần quá 3 phút không được xem |

**Điểm giám khảo dễ bắt lỗi** (phải xử lý trong sản phẩm và slide):

1. Đề định nghĩa trợ lý AI là "hành động thay người dùng" → agent phải tự lập kế hoạch, tự gọi công cụ, tự soạn tin nhắn, chứ không chỉ trả lời.
2. Dễ bị xem là "máy tính lãi có thêm chatbot" → video và slide phải cho thấy các bước agent tự làm.
3. Vế "thay đổi cách đội ngũ fintech làm việc" → 1 slide về việc ví điện tử (như MoMo) gắn trợ lý này vào app cho chủ shop.

---

## 2. Sản phẩm

### Vấn đề

Phí sàn Shopee và TikTok Shop thay đổi nhiều lần trong năm 2026, khác nhau theo ngành hàng. Chủ shop nhỏ vẫn tính lãi kiểu "giá bán trừ giá nhập", nên thường chốt đơn xong mới biết lỗ. Họ phải quyết giá mỗi ngày ở 3 thời điểm: đặt giá niêm yết, lên deal/voucher, và trả lời khách xin giảm giá.

### Người dùng

Chủ shop nhỏ tự vận hành trên Shopee và TikTok Shop, không có kế toán. Ngoài phạm vi: freelancer, giao dịch ngoài sàn, các sàn khác.

### Giải pháp

Người bán gõ một câu hoặc dán đoạn chat của khách → hệ thống tính lãi ròng và giá hòa vốn theo bảng phí đã duyệt → AI giải thích và soạn 2–3 phương án báo giá kèm tin nhắn gửi khách.

### Nguyên tắc (không được phá)

| Nguyên tắc | Hệ quả kỹ thuật |
|---|---|
| **Số do công thức tính, lời do AI viết** | AI chỉ gọi công cụ trong `src/lib/agents/tools.ts`; mọi số đi qua `src/lib/calc` |
| Mọi giả định hiện ra và sửa được | Giao diện hiện đủ thông số; sửa là tính lại ngay, không gọi AI |
| Thiếu thông tin thì hỏi, không đoán | Agent trả `status: "needs_input"` |
| Không tư vấn thuế | Thuế do người bán tự khai; giao diện ghi rõ |
| Không gợi ý giao dịch ngoài sàn | Verifier và prompt đều chặn |
| Bảng phí phải do người duyệt | App chỉ đọc bảng `fees`; đề xuất của agent nằm ở `fee_proposals` |

### Công thức

Với P = giá bán, C = giá vốn, g = chi phí cố định mỗi sản phẩm, f = tổng phí sàn, r = dự phòng hoàn hàng, t = thuế tự khai (f, r, t tính theo % giá bán):

```
Lãi ròng      = P − C − g − P·(f + r + t)
Giá hòa vốn   = (C + g) / (1 − f − r − t)
Giá cho lãi m = (C + g) / (1 − f − r − t − m)
```

### Ví dụ chuẩn (dùng để test và demo)

Áo nhập 140.000đ, khách hỏi lấy 30 cái giá 185.000đ trên TikTok Shop. Phí sàn giả định 15%, đóng gói 3.000đ, hoàn hàng 2%, thuế 1,5%.

| Kết quả | Giá trị |
|---|---|
| Lãi ròng mỗi áo | 7.775đ (4,2%) |
| Tổng lãi 30 áo | 233.250đ |
| Giá hòa vốn | ≈ 175.500đ |
| Giá cho lãi 10% | 200.000đ |
| Báo lại 195.000đ | Lãi 15.925đ (8,2%) |

> Mức phí 15% là **số minh họa** trong proposal, không phải phí thật.

---

## 3. Kiến trúc và flow

### Flow 1 – Cập nhật bảng phí (chạy nền, không chạy khi người bán hỏi)

```
Admin bấm "Cập nhật" (hoặc cron 1 lần/ngày)
   → Agent phí sàn / agent logistics (Gemini + Google Search)
   → Ghi đề xuất vào bảng fee_proposals (số mới, số cũ, link nguồn)
   → Trân mở link kiểm tra, bấm Duyệt
   → Số vào bảng fees (bảng chính thức)
```

### Flow 2 – Người bán hỏi

```
1. Người bán gõ câu hỏi / dán chat           (giao diện, M6)
2. Agent tổng hợp rút thông số; thiếu thì hỏi (M4)
3. Đọc phí đã duyệt từ bảng fees             (src/lib/fees)
4. Agent gọi công cụ tính, thử nhiều mức giá  (tools.ts → calc, M1)
5. Agent viết 2–3 phương án + tin nhắn        (M4)
6. Kiểm tra số: số lạ thì bắt viết lại        (verifier.ts, M5)
7. Giao diện hiện kết quả, thông số sửa được, các bước agent, nút copy (M6)

Dự phòng: AI lỗi / hết lượt → vẫn hiện form nhập tay và tính bằng công thức.
```

### Module ↔ code ↔ người

| Module | File | Người |
|---|---|---|
| M1 Công thức | `src/lib/calc/` | Bách |
| M1 Bảng phí | `src/lib/fees/`, `supabase/migrations/` | Trân |
| M2/M3 Agent cập nhật phí | `src/lib/agents/fee-research.ts`, `src/app/api/fees/refresh/` | Thiện |
| M4 Agent tổng hợp | `src/lib/agents/orchestrator.ts`, `src/app/api/quote/` | Bách |
| M5 Kiểm tra số | `src/lib/agents/verifier.ts` | Bách |
| M6 Giao diện | `src/app/page.tsx` + trang admin | Thiện |
| M7 Deploy + dự phòng | Vercel, `.env`, cron | Thiện |
| Chỗ nối dữ liệu | `src/lib/contracts/` | Cả đội chốt |

---

## 4. Công nghệ

| Phần | Chọn | Ghi chú |
|---|---|---|
| Web + API | Next.js 16 (App Router), TypeScript | **Next 16 khác bản cũ**: đọc `node_modules/next/dist/docs/` trước khi dùng API lạ |
| Giao diện | Tailwind CSS 4 | Có thể thêm shadcn/ui khi làm M6 |
| Kiểm tra dữ liệu | Zod 4 | Mọi dữ liệu vào/ra API và AI đều parse bằng zod |
| AI | Gemini qua `@google/genai` | Function calling cho M4, Google Search cho M2/M3 |
| Dữ liệu | Supabase (Postgres) | Không cấu hình thì app dùng bảng phí JSON mẫu |
| Test | Vitest | `npm test` |
| Deploy | Vercel | Push `main` là deploy |

---

## 5. Repo hiện có gì

| Phần | Trạng thái |
|---|---|
| Chỗ nối dữ liệu (`contracts/`) | Bản đề xuất, chờ chốt (T01) |
| Công thức (`calc/`) | Xong, có test khớp ví dụ chuẩn |
| Công cụ cho agent (`tools.ts`) | Xong, có test; phí sàn do server truyền vào, AI không sửa được |
| Kiểm tra số (`verifier.ts`) | Bản đầu, có test |
| Đọc bảng phí (`fees/repository.ts`) | Xong; Supabase hoặc JSON mẫu |
| Agent tổng hợp, agent cập nhật phí | Khung; API trả 501 |
| Giao diện | Trang tạm |
| Schema Supabase | Xong (`supabase/migrations/0001_init.sql`) |
| CI | Lint, typecheck, test, build |

Lệnh kiểm tra trước mỗi lần đẩy code: `npm run lint && npm run typecheck && npm test && npm run build`.

---

## 6. Quyết định cần chốt

| # | Câu hỏi | Gợi ý | Ảnh hưởng |
|---|---|---|---|
| Q1 | Tên trường dữ liệu ở 3 chỗ nối | Dùng luôn schema trong `src/lib/contracts/`, chỉ sửa nếu thiếu | Mọi module |
| Q2 | Supabase hay chỉ JSON | Supabase: cần cho trang duyệt phí và log | M1, M2, M7 |
| Q3 | Gemini free hay trả phí | Free khi code, trả phí từ 30/11 | M7 |
| Q4 | Phí sàn tính trên giá trước hay sau voucher shop | Xem chính sách sàn; nếu tính trên giá sau voucher thì thêm trường `shopVoucher` vào `QuoteParams` và trừ vào P trước khi tính | M1 |
| Q5 | Có phí cố định theo đơn (tính bằng đồng, không theo %) không | Nếu sàn có phí xử lý đơn cố định, thêm `fixedFeePerOrder` vào `FeeRowSchema` và cộng vào g | M1 |
| Q6 | Có làm bài toán phụ chống lừa đảo | Chỉ làm nếu 29/11 đã chạy đầu-cuối | Lịch |

> Q4 và Q5 là lỗ hổng trong công thức hiện tại. Trân trả lời khi lập bảng phí (T12), Bách sửa `calc/` và test theo.

---

## 7. Hướng dẫn từng task

Mỗi task có: **Mục tiêu** · **Đầu ra** · **Cách làm đề xuất** · **Xong khi** (tiêu chí nghiệm thu).

### 7.1 Họp 26/11 (T01–T05)

**T01 – Chốt 3 chỗ nối (Cả đội)**
- Mục tiêu: mọi người code riêng mà ghép vẫn khớp.
- Cách làm: mở `src/lib/contracts/`, đọc từng schema (`FeeRowSchema`, `QuoteResponseSchema`, `FeeProposalSchema`). Hỏi từng người: "phần của bạn có cần thêm trường nào không?". Ghi kết luận Q4, Q5 vào đây.
- Xong khi: không ai còn muốn đổi tên trường; mọi thay đổi sau đó phải báo cả đội.

**T02–T05 – Chốt Supabase, Gemini, voucher, bài toán phụ**
- Cách làm: dùng bảng ở mục 6, mỗi câu tối đa 5 phút, ai phụ trách thì người đó quyết nếu cả đội không đồng thuận.

### 7.2 Hạ tầng (T06–T07)

**T06 – Repo GitHub (Thiện)**
- Đã có repo `MoMo-Tech-Contest-26` (code nằm trong thư mục `Profit-Assistant/`). Việc còn lại: mời 2 người còn lại làm collaborator. Bật branch protection cho `main`: yêu cầu PR và CI xanh.
- Xong khi: cả 3 người clone được và chạy `npm install && npm test` thành công.

**T07 – Project Supabase (Trân)**
- Cách làm:
  1. Tạo project ở supabase.com, chọn region Singapore (gần Việt Nam).
  2. Vào **SQL Editor**, dán và chạy `supabase/migrations/0001_init.sql`.
  3. Vào **Project Settings → API** lấy `Project URL` và `service_role key`, gửi riêng cho Bách và Thiện (không dán vào nhóm chat chung, không commit).
- Xong khi: 3 bảng `fees`, `fee_proposals`, `query_logs` hiện trong Table Editor.

### 7.3 Kiểm tra khả thi – sáng 27/11 (T08–T11)

Mục đích: phát hiện sớm điều không chạy được, trước khi viết nhiều code. **Điểm nào không qua thì báo cả đội ngay.**

**T08 – Thử Gemini (Thiện, Bách)**
- Cách làm: viết script nhỏ trong `scripts/` (không commit key):
  1. Gọi `generateContent` với `config.tools: [{ googleSearch: {} }]`, hỏi "phí cố định TikTok Shop ngành thời trang hiện tại". Kiểm tra `response.candidates[0].groundingMetadata.groundingChunks` có link nguồn.
  2. Gọi với `config.tools: [{ functionDeclarations: toolDeclarations }]` (từ `tools.ts`). Kiểm tra `response.functionCalls` có tên công cụ và tham số đúng.
  3. Thử ghép cả hai trong 1 lần gọi. Không được thì giữ thiết kế hiện tại (2 agent tách riêng).
  4. Thử `responseMimeType: "application/json"` + `responseJsonSchema` cùng Google Search. Không được thì yêu cầu JSON trong prompt rồi parse bằng zod.
- Xong khi: ghi kết quả 4 thử nghiệm vào mục "Ghi chú" trong sheet.

**T09 – Đo thời gian request trên Vercel (Thiện)**
- Cách làm: deploy một route tạm gọi Gemini 4–6 lần liên tiếp, đo tổng thời gian. So với giới hạn của gói Vercel đang dùng (xem trên trang Vercel). Route hiện đặt `maxDuration = 60`.
- Nếu chậm: giảm số lượt gọi công cụ (gộp `simulate_prices`), dùng model nhanh hơn, hoặc trả kết quả dần (streaming).
- Xong khi: biết thời gian trung bình 1 câu hỏi chạy hết luồng.

**T10 – Giữ Supabase hoạt động + dự phòng (Trân, Thiện hỗ trợ)**
- Lý do: Supabase gói free tự tạm dừng project nếu lâu không có truy cập, đúng lúc giám khảo chấm sau 03/12.
- Cách làm: thêm route `GET /api/health` đọc 1 dòng bảng `fees`; cấu hình Vercel Cron (file `vercel.json`) gọi route này mỗi ngày. Song song, giữ `fee-table.sample.json` được cập nhật bằng số thật để app vẫn chạy khi DB lỗi.
- Xong khi: cron chạy thành công ít nhất 1 lần (xem log Vercel).

**T11 – Hạn mức Gemini (Bách)**
- Cách làm: xem trang hạn mức trong Google AI Studio cho model định dùng: số request/phút, request/ngày, hạn mức Google Search. Ước lượng: 1 câu hỏi ≈ 3–6 lần gọi.
- Xong khi: biết gói free chịu được bao nhiêu câu hỏi/ngày; quyết ngày chuyển key trả phí.

### 7.4 M1 – Bảng phí + công thức (T12–T16)

**T12 – Lập bảng phí thật (Trân)**
- Mục tiêu: 6 dòng (2 sàn × 3 ngành) đúng với thời điểm hiện tại.
- Cách làm:
  1. Chọn 3 ngành phổ biến với shop nhỏ, ví dụ thời trang, mỹ phẩm, phụ kiện điện thoại.
  2. Tìm trên trang chính thức của sàn (trung tâm người bán, trang chính sách phí). Có thể dùng Gemini/ChatGPT có search để gợi ý link, **nhưng phải mở link gốc để đọc số**.
  3. Với mỗi dòng ghi: phí hoa hồng/cố định, phí giao dịch/thanh toán, phí khác theo % (chương trình Freeship, Voucher…), phí cố định theo đơn nếu có (trả lời Q5), ngày áp dụng, link nguồn.
  4. Ghi chú các điều kiện đặc biệt (mức trần phí, phí khác nhau theo loại shop Mall/thường) — nếu có thì chọn loại "shop thường" làm phạm vi.
  5. Nhập vào bảng `fees` trên Supabase và cập nhật `src/lib/fees/fee-table.sample.json` cho khớp.
- Xong khi: 6 dòng, mỗi dòng có link mở ra thấy đúng số; Bách đọc lại 1 dòng ngẫu nhiên và đồng ý.

**T13 – 10 ca test tính tay (Trân)**
- Cách làm: dùng Excel/Google Sheets, mỗi ca một dòng: sàn, ngành, giá vốn, giá bán, số lượng, chi phí cố định, hoàn hàng, thuế → lãi ròng, biên lãi, giá hòa vốn, giá cho lãi 10%. Viết công thức trong sheet, không bấm máy tính tay.
- Chọn ca đa dạng: ví dụ chuẩn (ca 1); ca lãi âm; ca giá bán = giá hòa vốn; ca số lượng 1 và 100; ca phí sàn cao; ca hoàn hàng 0% và 10%; ca thuế 0%; ca giá rất nhỏ (10.000đ); ca giá rất lớn (5.000.000đ).
- Xong khi: gửi Bách file sheet; Bách chuyển thành test trong `src/lib/calc/profit.test.ts`.

**T14 – Bảng trong Supabase (Trân)**: đã có trong migration (T07). Chỉ cần kiểm tra ràng buộc: thử nhập phí 1.5 (150%) phải bị từ chối.

**T15 – Công thức (Bách)**: đã có trong `src/lib/calc/profit.ts`. Việc còn lại: sửa theo Q4 (voucher) và Q5 (phí cố định theo đơn) nếu cần.

**T16 – Unit test (Bách)**
- Cách làm: thêm 10 ca của Trân vào `profit.test.ts` bằng `it.each`, so sánh bằng `toBeCloseTo` (số thực có sai số nhỏ).
- Xong khi: `npm test` xanh với đủ 10 ca.

### 7.5 M7 – Deploy (T17, T30)

**T17 – Deploy link rỗng (Thiện)**
- Cách làm: vercel.com → Import repo GitHub → Framework tự nhận Next.js. Thêm biến môi trường theo `.env.example` ở **Settings → Environment Variables**. Sau đó mỗi lần push `main` là tự deploy; mỗi PR có link preview riêng.
- Xong khi: link `*.vercel.app` mở được trang chủ.

**T30 – Dự phòng khi AI lỗi (Thiện)**
- Cách làm: khi `/api/quote` trả lỗi (500, 501, hết thời gian), giao diện không báo lỗi trắng mà chuyển sang form nhập tay. Form gọi thẳng hàm trong `src/lib/calc` ở phía trình duyệt (hàm thuần, chạy được ở client) với phí lấy từ một route đọc bảng phí.
- Xong khi: tắt `GEMINI_API_KEY` trên bản preview mà vẫn tính được.

### 7.6 M2/M3 – Agent cập nhật phí (T18–T20, Thiện)

**T18 – Agent phí sàn**
- File: `src/lib/agents/fee-research.ts`, hàm `researchFees(target)`.
- Cách làm:
  1. Prompt: "Tìm mức phí hiện tại của {sàn} cho ngành {ngành} tại Việt Nam: phí cố định, phí giao dịch, phí khác. Trả JSON {field, rate, sourceUrl, publishedAt}. Chỉ dùng nguồn chính thức của sàn hoặc báo uy tín."
  2. Gọi `generateContent` với `tools: [{ googleSearch: {} }]`.
  3. **Lấy link từ `groundingMetadata`**, không tin link AI tự viết trong văn bản (AI có thể bịa link).
  4. Parse kết quả bằng `FeeProposalSchema`; đọc bảng `fees` để điền `currentRate`.
  5. Ghi vào `fee_proposals` với `status = 'pending'`.
- Xong khi: gọi `POST /api/fees/refresh` (kèm `Authorization: Bearer <ADMIN_TOKEN>`) tạo được ít nhất 1 đề xuất có link thật.

**T19 – Agent logistics**: cùng cách làm, topic `logistics`, hỏi phí vận chuyển và phí hàng cồng kềnh (trên 10 kg). Nếu phí logistics tính theo đồng chứ không theo %, cần bàn lại với Bách cách đưa vào công thức (liên quan Q5).

**T20 – Trang admin duyệt**
- Cách làm: trang `/admin` liệt kê đề xuất `pending` (số cũ → số mới, link nguồn). Nút Duyệt: cập nhật `fees` (upsert theo `platform, category`) và đặt đề xuất thành `approved` + `reviewed_at`. Nút Từ chối: `rejected`.
- Bảo vệ: API duyệt dùng `requireAdmin` trong `src/lib/http.ts`. Không cần hệ thống đăng nhập đầy đủ.
- Xong khi: Trân duyệt 1 đề xuất và thấy số trong `fees` đổi theo.

### 7.7 M4 – Agent tổng hợp (T21–T23, Bách)

File: `src/lib/agents/orchestrator.ts`, hàm `runQuoteAgent`.

**T21 – Rút thông số, hỏi lại khi thiếu**
- Cách làm: một lần gọi Gemini với `responseMimeType: "application/json"` và `responseJsonSchema = z.toJSONSchema(QuoteParamsSchema.partial())`. Trường nào AI không chắc thì để trống.
- Điền giá trị mặc định từ `src/lib/calc/defaults.ts` cho hoàn hàng, thuế, chi phí cố định (và ghi vào `steps` là đã dùng giá trị gợi ý).
- Còn thiếu giá vốn, giá bán, sàn hoặc ngành → trả `needs_input` kèm câu hỏi.
- Xong khi: 5 câu hỏi mẫu (có câu thiếu giá vốn) cho kết quả đúng.

**T22 – Gọi công cụ tính**
- Cách làm: vòng lặp function calling:
  ```
  messages = [system prompt, thông số + phí đã duyệt]
  lặp tối đa 6 lượt:
    gọi Gemini với tools: [{ functionDeclarations: toolDeclarations }]
    nếu không còn functionCalls → dừng
    với mỗi call: kiểm tra isToolName, chạy executeTool(name, args, totalFeeRate(feeRow))
    thêm functionResponse vào messages, ghi 1 bước vào steps
  ```
- Bắt `ZodError` từ `executeTool` và trả lỗi lại cho AI dưới dạng functionResponse để nó tự sửa tham số.
- System prompt phải nói rõ: không tự tính, mọi số phải lấy từ công cụ; luôn tính giá hòa vốn và thử ít nhất 2 mức giá.
- Xong khi: với ví dụ chuẩn, agent tự gọi ít nhất `calculate_profit`, `break_even_price` và `simulate_prices`.

**T23 – Soạn phương án + tin nhắn**
- Cách làm: lần gọi cuối yêu cầu JSON theo phần `options` + `explanation` của `QuoteResponseSchema`. Prompt: 2–3 phương án, mỗi phương án 1 tin nhắn lịch sự kiểu chat Shopee/TikTok, không nhắc giao dịch ngoài sàn, không tư vấn thuế.
- Ghi `query_logs` (câu hỏi, kết quả, thời gian xử lý).
- Xong khi: kết quả parse được bằng `QuoteResponseSchema`.

### 7.8 M5 – Kiểm tra số (T24, Bách)

- Đã có bản đầu: `findUnverifiedNumbers(text, allowed)`.
- Việc còn lại:
  1. Gom `allowed.amounts` từ mọi kết quả công cụ + thông số người bán; `allowed.rates` từ các biên lãi.
  2. Chạy trên `explanation` và từng `message`. Có số lạ → gọi lại bước viết, kèm danh sách số sai, tối đa 2 lần. Vẫn sai → dùng tin nhắn mẫu dựng bằng code.
  3. Thêm kiểm tra từ khóa ngoài sàn (ví dụ "chuyển khoản", "Zalo", "số tài khoản", "ngoài sàn") → bắt viết lại.
  4. Thêm test cho các câu AI hay viết (giá "195k", "1tr2", "4.2%").
- Xong khi: không phương án nào hiện ra có số không khớp công cụ.

### 7.9 M6 – Giao diện (T25–T29)

**T25 – Quyết định màn hình có gì (Trân)**
- Cách làm: liệt kê theo thứ tự ưu tiên những gì người bán cần thấy trong 5 giây đầu (gợi ý: lãi/lỗ mỗi sản phẩm, giá hòa vốn, phương án khuyên dùng). Quyết: hiện mấy phương án, có hiện các bước agent không, có trang admin không, chữ cảnh báo thuế đặt ở đâu.
- Xong khi: một danh sách ngắn gửi Thiện.

**T26 – Mockup HTML (Thiện, nhờ Claude)**: làm theo danh sách T25, cả đội xem và góp ý trước khi code thật.

**T27 – Giao diện chính (Thiện)**
- Bố cục: ô nhập (textarea) → nút "Tính lãi" → form thông số sửa được → thẻ kết quả → 2–3 thẻ phương án có nút "Copy tin nhắn".
- Kỹ thuật: component client gọi `POST /api/quote`; parse phản hồi bằng `QuoteResponseSchema`. Khi người bán sửa thông số, tính lại bằng `profitBreakdown` ngay trên trình duyệt, không gọi API.
- Trạng thái cần có: đang tải (agent mất vài giây — hiện các bước), cần thêm thông tin (`needs_input`), lỗi (chuyển sang dự phòng T30).
- Định dạng tiền: `Intl.NumberFormat("vi-VN")` + "đ".
- Xong khi: chạy được ví dụ chuẩn từ đầu đến cuối trên điện thoại và máy tính.

**T28 – Minh bạch (Thiện)**: hiện danh sách `steps`, dòng "Tính theo bảng phí ngày … (nguồn)", và câu "Sản phẩm không tư vấn thuế; thuế do bạn tự khai".

**T29 – 3 ví dụ mẫu (Trân)**: 3 nút điền sẵn câu hỏi, ví dụ: ca chuẩn (áo 185k), ca khách xin giảm giá qua chat (dán đoạn chat), ca thiếu giá vốn (để thấy agent hỏi lại). Giám khảo bấm là thấy giá trị ngay.

### 7.10 Khảo sát (T31–T32, Trân)

**T31 – Phỏng vấn 3–5 nhà bán**
- Cách làm: nhắn người quen bán Shopee/TikTok hoặc đăng Google Form vào nhóm Facebook người bán. Hỏi về việc đã xảy ra, không gợi ý câu trả lời:
  1. Bạn bán ngành gì, trên sàn nào?
  2. Lần gần nhất đặt giá/tạo khuyến mãi, bạn tính lãi thế nào?
  3. Đã có lần bán xong mới biết lỗ chưa? Lúc nào?
  4. Khách xin giảm giá qua chat thì bạn quyết thế nào?
- Lưu bằng chứng: ảnh chụp chat **đã che tên, số điện thoại, ảnh đại diện**; file kết quả Form. Xin phép trước khi trích lời.
- Đầu ra cho slide: 1 con số tổng hợp + 1–2 câu trích ẩn danh + cỡ mẫu và ngày khảo sát.
- **Không bịa số liệu.** Không kịp thì ghi là "kế hoạch kiểm chứng tiếp theo".

**T32 – Rà soát đối thủ**: tìm trên kho ứng dụng, tiện ích Chrome, "máy tính lợi nhuận Shopee/TikTok". Ghi 3–5 công cụ: làm được gì, chưa làm được gì so với mình (tính trước khi bán, nhập câu tự nhiên, soạn tin nhắn).

### 7.11 Test và hoàn thiện (T33–T35)

**T33 – Test 20 tình huống khó (Cả đội)**
- Mỗi người viết 7 câu hỏi khó vào một sheet chung: câu lộn xộn, viết tắt ("140k", "1tr2"), đoạn chat dài, thiếu thông tin, ngành ngoài bảng phí, giá vô lý (giá bán < giá vốn), cố tình dụ AI gợi ý chuyển khoản ngoài sàn.
- Ghi kết quả: đúng/sai, thời gian, lỗi gì.
- Xong khi: không còn lỗi làm sai số; lỗi giao diện nhỏ được ghi lại.

**T34 – Sửa lỗi (Bách, Thiện)**: ưu tiên lỗi sai số > lỗi crash > lỗi chậm > lỗi giao diện.

**T35 – Key trả phí (Bách)**: bật thanh toán trong Google AI Studio, **đặt giới hạn chi tiêu**, thay key trên Vercel, kiểm tra lại link.

### 7.12 Bài nộp (T36–T43)

**T36 – Cập nhật proposal (Trân)**: thêm kiến trúc multi-agent (Flow 1, Flow 2), kết quả khảo sát thật, sửa công thức theo Q4/Q5.

**T37 – Slide tối đa 10 trang (Trân; Bách, Thiện review)**
- Gợi ý bố cục: (1) tên + 1 câu giá trị · (2) vấn đề + bằng chứng báo chí · (3) khảo sát nhà bán · (4) người dùng + 3 thời điểm ra quyết định · (5) giải pháp: demo ví dụ chuẩn · (6) kiến trúc multi-agent + nguyên tắc "số do công thức" · (7) vì sao AI là cốt lõi · (8) khác gì công cụ hiện có · (9) hướng mở rộng cho ví điện tử/MoMo · (10) đội + link dùng thử.
- **Slide không sửa được sau khi nộp và dùng cho chung kết**: đọc lại kỹ chính tả, số liệu, link.

**T38 – Video tối đa 3 phút (Trân)**
- Kịch bản gợi ý: 0:00–0:20 vấn đề · 0:20–2:20 quay app thật: ví dụ chuẩn → hiện các bước agent → sửa thông số → copy tin nhắn → ca thiếu thông tin → trang duyệt phí · 2:20–2:50 kiến trúc + nguyên tắc · 2:50–3:00 link.
- Quay màn hình bằng OBS hoặc công cụ có sẵn của Windows (Win + Alt + R); xuất MP4. Kiểm tra độ dài < 3:00.

**T39 – Hướng dẫn 1 trang A4 (Trân)**: link app ở đầu trang; 3 bước dùng; 3 câu hỏi mẫu để giám khảo copy; lưu ý (phí theo bảng ngày nào, không tư vấn thuế). Nếu không có đăng nhập thì ghi rõ "không cần tài khoản".

**T40 – README (Thiện)**: cập nhật `README.md`: cách chạy, công nghệ, **danh sách thư viện mã nguồn mở** (lấy từ `package.json`), **công cụ AI đã dùng** (Gemini trong sản phẩm; Claude Code khi phát triển; công cụ khác nếu có), tài sản có sẵn (font, ảnh).

**T41 – Nén zip (Thiện)**
- Cách làm: `git archive --format=zip -o Profit-Assistant.zip HEAD` (chỉ lấy file đã commit, tự loại `node_modules`, `.env.local`).
- Kiểm tra: giải nén ra thư mục mới, chạy `npm install && npm run build` thành công; tìm trong zip không có chuỗi key nào.

**T42 – Kiểm tra lần cuối (Cả đội)**: mở link trên điện thoại và máy khác (không đăng nhập Vercel); chạy 3 ví dụ mẫu; kiểm tra 4 file đúng định dạng và giới hạn (1 trang, 10 slide, 3 phút).

**T43 – Nộp (Trân)**: nộp buổi sáng 03/12, chụp màn hình xác nhận nộp gửi nhóm.

### 7.13 Tùy chọn (T44)

**Cảnh báo chat khách đáng ngờ**: khi người bán dán đoạn chat, agent đánh dấu dấu hiệu lừa đảo (đòi chuyển khoản ngoài sàn, gửi link lạ, ảnh "đã thanh toán" giả, nhờ xác nhận mã OTP). Giúp chạm thêm chủ đề Chống lừa đảo. Chỉ làm khi luồng chính đã ổn định.

---

## 8. Quy trình làm việc

- **Nhánh:** mỗi việc một nhánh `feat/<mô-tả-ngắn>` hoặc `fix/<mô-tả-ngắn>`, tạo từ `main` mới nhất.
- **Commit:** nhỏ, mô tả rõ làm gì (ví dụ "Add break-even tool to orchestrator").
- **Pull Request:** mô tả làm gì, test thế nào; ít nhất 1 người khác xem trước khi merge. CI phải xanh.
- **Không commit:** `.env.local`, key, ảnh chụp có thông tin cá nhân.
- **Đổi schema trong `contracts/`:** báo cả nhóm trước, cập nhật test.
- **Họp nhanh mỗi tối (15 phút):** mỗi người nói hôm nay xong gì, mai làm gì, đang bị chặn ở đâu; cập nhật cột Trạng thái trong sheet.

---

## 9. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý | Người |
|---|---|---|
| Gemini không cho dùng Search chung function calling | Đã tách 2 agent; xác nhận ở T08 | Thiện, Bách |
| Request quá thời gian trên Vercel | Giới hạn lượt gọi công cụ, streaming (T09) | Thiện |
| Supabase tự tạm dừng khi giám khảo chấm | Cron gọi DB mỗi ngày + bảng JSON dự phòng (T10) | Trân |
| Hết hạn mức Gemini khi giám khảo thử | Key trả phí từ 30/11 (T35) | Bách |
| AI viết số sai | Verifier + viết lại + tin nhắn mẫu (T24) | Bách |
| Bảng phí sai hoặc cũ | Link nguồn + ngày trên mỗi kết quả; duyệt người (T12, T20) | Trân |
| Công thức thiếu khoản phí | Chốt Q4, Q5; đối chiếu đơn thật nếu xin được | Trân, Bách |
| Lộ key trong zip/repo | `.gitignore`, `git archive`, kiểm tra trước khi nộp (T41) | Thiện |
| Trễ tiến độ | Bài toán phụ là tùy chọn; ai xong sớm phụ phần tài liệu | Cả đội |

---

## 10. Checklist nộp bài

- [ ] Link app chạy được từ máy không phải của đội, trên cả điện thoại
- [ ] 3 ví dụ mẫu chạy đúng
- [ ] Key Gemini trả phí đã đặt giới hạn chi tiêu
- [ ] Cron giữ Supabase hoạt động đang chạy
- [ ] N1 – Hướng dẫn: 1 trang A4, PDF, có link
- [ ] N2 – Zip: build được sau khi giải nén, không chứa key; README đủ 4 mục
- [ ] N3 – Slide: ≤ 10 trang, PDF, đã soát chính tả và số liệu
- [ ] N4 – Video: < 3 phút, MP4, quay app thật
- [ ] Đã nộp và lưu ảnh xác nhận
