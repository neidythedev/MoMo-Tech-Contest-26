# Agent khớp sản phẩm → dòng phí sàn

Người bán gõ tên sản phẩm, agent tìm đúng dòng trong `src/lib/fees/fee-catalog.json` để lấy tỉ lệ phí sàn theo ngành. Ví dụ "áo khoác nữ" trên Shopee ra `sp-0577` (15,5%).

AI chỉ trả về **id dòng**. Tỉ lệ phí luôn lấy từ catalog, và id không có trong danh sách ứng viên sẽ bị bỏ qua. Như vậy AI không thể tự nghĩ ra con số phí.

## File

| File | Vai trò |
|---|---|
| `src/lib/fees/catalog.ts` | Đọc và kiểm tra `fee-catalog.json` bằng zod; tra theo id, theo sàn + ngành; tóm tắt ngành (dùng `getRepresentativeRate` của calculator) |
| `src/lib/fees/text.ts` | Chuẩn hóa chữ tiếng Việt để so khớp |
| `src/lib/agents/fee-matcher.ts` | Logic khớp (không gọi mạng, test được) |
| `src/lib/agents/fee-matcher-ai.ts` | Gọi Gemini chọn 1 id (structured output) |
| `src/app/api/fees/match/route.ts` | API |
| `docs/data/shopee-fee-sources.json` | Danh sách trang chính thức của Shopee về các khoản phí, kèm số đọc được ngày 27/11/2026 để đối chiếu |

## API

`POST /api/fees/match`

```json
{ "platform": "shopee", "query": "áo khoác nữ", "category": "thoi_trang" }
```

`category` không bắt buộc (`thoi_trang` | `van_phong_pham` | `sac_dep`). Kết quả có 4 dạng:

| `status` | Khi nào | Dùng thế nào |
|---|---|---|
| `matched` | Tìm được dòng | `row.rate` là tỉ lệ phí, nhãn `chinh_thuc` |
| `ambiguous` | Nhiều dòng khớp ngang nhau nhưng khác tỉ lệ ("áo khoác": nam 16,5%, nữ 15,5%) | Hiện `question` cho người bán chọn trong `candidates` |
| `estimate` | Biết ngành nhưng không khớp dòng nào | `summary.representative` (mức phổ biến), hiện khoảng `min`–`max`, nhãn `uoc_tinh` |
| `unknown` | Ngoài 3 ngành | TikTok: `defaultRate` 14%; Shopee: `defaultRate` null, hỏi người bán nhập (nhãn `mac_dinh`) |

## Cách khớp

1. Chấm điểm từ khóa. Gõ có dấu thì so có dấu ("bút bi" không khớp nhầm "thiết **bị**"), gõ không dấu thì so không dấu.
2. Khớp đủ mọi từ và các dòng tốt nhất cùng tỉ lệ → trả luôn, **không tốn lượt AI**.
3. Khớp đủ mọi từ nhưng khác tỉ lệ → hỏi lại người bán.
4. Khớp một phần → Gemini chọn trong tối đa 30 ứng viên.
5. Không từ nào khớp → Gemini chọn nhóm cấp 2, rồi chọn dòng trong nhóm nếu nhóm có nhiều mức.
6. Gemini lỗi hoặc hết lượt → ước tính theo ngành / mặc định, app không lỗi.

## Kiểm tra

- `src/lib/fees/catalog.test.ts`, `src/lib/agents/fee-matcher.test.ts`: dùng AI giả lập, không cần mạng.
- **Chưa chạy với Gemini thật.** Cần `GEMINI_API_KEY` và `GEMINI_MODEL` trong `.env.local`, rồi thử các câu như "son môi lì", "lipstick", "vở kẻ ngang".

## Chưa làm

- Calculator chưa gọi API này; người bán vẫn chọn ngành bằng tay. Nối vào giao diện cần Bách đồng ý vì `calculator.tsx` là phần của Bách.
- Catalog hiện chỉ có 3 ngành (455 dòng). File `docs/data/fees_day_du.csv` có đủ 3.479 dòng nếu sau này mở rộng.
