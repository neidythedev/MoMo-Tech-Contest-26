# Test thủ công: AI điền thông tin + tìm phí sàn

Cách test: mở trang chủ, xóa ô tin nhắn, dán câu ở cột "Tin nhắn", bấm **✦ Để AI điền thông tin**, rồi so với cột "Kết quả đúng".

Kết quả thật ghi ngày 27/11/2026 (chạy trên máy với `gemini-3.5-flash-lite`).

> AI có thể đọc khác nhau một chút giữa các lần (ví dụ tự hiểu số lượng là 1). Phần **phí sàn** luôn lấy từ bảng phí, không do AI đoán.

## A. Đọc tin nhắn và tìm đúng phí

| # | Tin nhắn | Kết quả đúng | Thực tế |
|---|---|---|---|
| A1 | Mình bán áo khoác nữ trên Shopee, giá vốn 150k, bán 300k, khách lấy 2 cái | Shopee · Thời trang · **Thời Trang Nữ › Áo khoác · 15,5%** · giá 300.000 · vốn 150.000 · SL 2 · không ô nào đỏ | Đạt |
| A2 | ao khoac nam shopee von 150k ban 300k 1 cai *(không dấu)* | **Thời Trang Nam › Áo khoác · 16,5%** | Đạt |
| A3 | Quần jean nữ trên TikTok Shop vốn 120k bán 250k, 1 cái | TikTok Shop · **Quần nữ › Quần jean · 15%** | Đạt |
| A4 | Vở kẻ ngang nhập 8k, bán 15k, khách lấy 50 cuốn trên Shopee | Văn phòng phẩm · **Tập, Vở Các Loại · 13%** · SL 50 | Đạt |
| A5 | Kem chống nắng nhập 90k bán 180k trên Shopee, 1 tuýp | Agent tự tìm ra ngành **Sắc đẹp** · **Kem chống nắng cho mặt · 17%** | Đạt |

## B. Hỏi lại khi không rõ nhóm

| # | Tin nhắn | Kết quả đúng | Thực tế |
|---|---|---|---|
| B1 | Áo khoác giá vốn 150k bán 300k trên Shopee, 1 cái | Dưới mục Ngành hàng hiện 2 nút: **Nam 16,5% / Nữ 15,5%**. Bấm "Nữ" → ô phí chọn 15,5%, các nút biến mất | Đạt |

## C. Thiếu thông tin → tô đỏ

| # | Tin nhắn | Kết quả đúng | Thực tế |
|---|---|---|---|
| C1 | Khách hỏi mua áo khoác nữ giá 300k trên Shopee | Ô **Giá vốn** đỏ (có thể cả **Số lượng** nếu AI không tự hiểu là 1). Dòng chat chữ đỏ: *"Tin nhắn chưa có giá vốn…"* | Đạt (AI tự hiểu SL = 1) |
| C2 | Son môi nhập 80k bán 159k, 1 thỏi | Khung chọn **sàn** đỏ. Phí vẫn tìm được: Trang điểm môi · 17% | Đạt |
| C3 | Mình định bán giá 200k, vốn 100k trên Shopee, 1 cái | Ô **Tên sản phẩm** đỏ + nhắc *"Nhập tên sản phẩm để tìm đúng phí sàn"* | Đạt |
| C4 | Sau C1, gõ số vào ô Giá vốn | Ô đó **hết đỏ ngay**, ô khác vẫn đỏ | Đạt |

## D. Facebook và ngoài bảng phí

| # | Tin nhắn | Kết quả đúng | Thực tế |
|---|---|---|---|
| D1 | Khách trả 220k cho áo khoác mình đang chào 260k trên Facebook, giá vốn 150k, 1 cái | Facebook · giá chào 260.000 · giá khách trả 220.000 · không đòi ngành, không tìm phí sàn | Đạt |
| D2 | Bán tai nghe bluetooth trên Shopee vốn 200k bán 350k, 1 cái | Ngành khác · không tìm được nhóm phí | **Lỗi đã biết**, xem bên dưới |

## E. Gemini quá tải hoặc hết lượt

| # | Cách tạo | Kết quả đúng |
|---|---|---|
| E1 | Bấm khi Gemini quá tải / hết hạn mức | Dòng chat đỏ *"Trợ lý AI đang quá tải. Vui lòng thử lại sau ít phút hoặc nhập thông số bằng tay."* Không treo quá ~60 giây, không hiện lỗi JSON |

## F. Trang so sánh `/so-sanh`

Bấm nút **"So sánh phí trước / sau"** ở thanh trên cùng.

| # | Bấm ví dụ | Kết quả đúng |
|---|---|---|
| F1 | Áo khoác nữ trên Shopee | Trước 16,5% → Sau **15,5%**, phí thấp hơn **3.000đ** |
| F2 | Áo khoác (chưa rõ nam/nữ) | Cột Sau hỏi lại nam (16,5%) / nữ (15,5%) |
| F3 | Quần jean nam trên Shopee | Sau **14,5%** |

## Lỗi đã biết

- **Shopee + "Ngành khác" → phí sàn = 0%** (D2). Bảng phí chỉ có 3 ngành, nên ngành khác không có mức phí, và app tính như không mất phí sàn → lãi bị **tính cao hơn thực tế**. Theo đặc tả của Trân, Shopee ngoài 3 ngành phải **hỏi người bán nhập tỉ lệ**. Cần sửa: tô đỏ ô "Phí sàn theo ngành" và nhắc người bán nhập. (TikTok ngoài 3 ngành dùng tạm 14%, không bị lỗi này.)
- **Hết hạn mức Gemini miễn phí**: gọi nhiều trong ngày sẽ bị lỗi 429. App vẫn báo lỗi rõ ràng (E1), nhưng cần đổi model còn hạn mức hoặc dùng key trả phí trước khi giám khảo dùng thử.
