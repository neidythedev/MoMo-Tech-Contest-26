# Họp tối 26/11 — Module, task, phân công

**Hạn nộp vòng loại: 03/12** (đề MoMo). Chung kết 11/12 dùng lại slide nộp vòng loại, **không sửa được**.
Chủ đề: **Trợ lý AI** (trợ lý bán hàng + trợ lý tài chính).

## 1. Bài nộp bắt buộc (đề MoMo)
| # | Thành phần | Yêu cầu |
|---|---|---|
| N1 | Hướng dẫn sử dụng | PDF, tối đa 1 trang A4, có link app (+ tài khoản thử nếu cần đăng nhập) |
| N2 | Mã nguồn | File .zip + README: cách chạy, công nghệ, thư viện mã nguồn mở, công cụ AI đã dùng |
| N3 | Slide | PDF, tối đa 10 trang, nêu vấn đề + giải pháp |
| N4 | Video | MP4, tối đa 3 phút, quay app chạy thật |

App phải **chạy online**, giám khảo tự dùng được, và **AI phải là phần cốt lõi**.

## 2. Các module chính
| Module | Làm gì |
|---|---|
| M1. Bảng phí + công thức | JSON phí 2 sàn × 3 ngành; hàm tính lãi ròng, giá hòa vốn, giá cho lãi X% |
| M2. Agent phí sàn | Search phí Shopee/TikTok qua Gemini + Google Search, ghi **đề xuất** cập nhật bảng phí, người duyệt mới dùng |
| M3. Agent logistics | Như M2 nhưng cho phí vận chuyển, phí hàng >10kg... |
| M4. Agent tổng hợp | Hiểu câu hỏi/đoạn chat, gọi M1 để tính, soạn 2–3 phương án báo giá + tin nhắn |
| M5. Kiểm tra số | Mọi con số AI viết ra phải khớp kết quả M1; cấm gợi ý giao dịch ngoài sàn |
| M6. Giao diện web | Ô nhập → thông số sửa được → kết quả → nút copy tin nhắn; hiện các bước agent làm |
| M7. Deploy | Link online, API key, cache, chạy dự phòng khi AI lỗi/hết lượt |

## 3. Danh sách task + phân công
| Người | Vai trò | Task | Xong trước |
|---|---|---|---|
| **Bách** | AI/Dev: "bộ não" | M1 code công thức + unit test (theo ca test của Trân); M4 agent tổng hợp; M5 kiểm tra số | M1: 27/11 · M4–M5: 29/11 |
| **Thiện** | AI/Dev: search + app | Dựng project + deploy link rỗng (M7); M2 + M3 agent cập nhật bảng phí + trang admin duyệt; M6 giao diện theo wireframe của Trân; chạy dự phòng khi AI lỗi | Link online: 27/11 · Agent search: 28/11 · Giao diện: 29/11 |
| **Trân** | Product + DB | Bảng phí thật 2 sàn × 3 ngành (nguồn + ngày) dạng JSON; 10 ca test tính tay; wireframe giao diện + 3 ví dụ mẫu; hỏi 3–5 nhà bán; N1 hướng dẫn, N3 slide, N4 video | Bảng phí + ca test + wireframe: 27/11 · Slide: 01/12 · Video: 02/12 |
| **Cả đội** | | Test ~20 tình huống khó; README + zip (N2); nộp bài | 02/12, nộp sáng 03/12 |

**Chỗ nối giữa các người (chốt ngay tối nay):**
- Trân → Bách: định dạng JSON bảng phí + 10 ca test (input → kết quả mong đợi).
- Bách → Thiện: định dạng kết quả agent tổng hợp trả ra (số, phương án, tin nhắn, các bước), để Thiện vẽ giao diện.
- Thiện → Bách: định dạng kết quả agent search trả ra (số, link, ngày).

## 4. Lịch
- **27/11:** M1 xong + có test; bảng phí xong; app rỗng đã có link online.
- **28–29/11:** M2–M6 chạy được từ đầu đến cuối.
- **30/11:** test, sửa lỗi; chuyển API key trả phí.
- **01/12:** chốt slide (lưu ý: không sửa được sau khi nộp).
- **02/12:** quay video, viết hướng dẫn 1 trang, README, nén zip.
- **03/12:** nộp buổi sáng, giữ buổi chiều dự phòng.

## 5. Công nghệ (đề xuất chốt)
| Phần | Chọn | Lý do |
|---|---|---|
| Web + API | **Next.js (TypeScript)**, 1 repo | Giao diện và backend chung một chỗ, 3 người dễ làm chung |
| Giao diện | Tailwind + shadcn/ui | Có sẵn component, làm nhanh |
| AI | **Gemini API** (SDK `@google/genai`) | Có function calling (agent tổng hợp) + Google Search (agent search) |
| Dữ liệu | **Supabase (Postgres, gói free)** | Bảng phí, cache kết quả search, log câu hỏi. Trân phụ trách |
| Test | Vitest | Chạy 10 ca test công thức |
| Deploy | **Vercel** | Có link công khai ngay, tự deploy khi push code |

## 5b. Flow hoạt động
Ví dụ: *"Áo nhập 140k, khách hỏi lấy 30 cái giá 185k trên TikTok Shop, có nên chốt không?"*

1. **Người bán gõ câu hỏi** hoặc dán đoạn chat vào web.
2. **Agent tổng hợp đọc câu hỏi** và rút ra: giá vốn 140k, giá bán 185k, số lượng 30, sàn TikTok, ngành thời trang. Thiếu thông tin gì thì hỏi lại người bán.
3. **Lấy bảng phí đã duyệt** trong Supabase → phí sàn 15% (cập nhật ngày ...).
4. *(Agent phí sàn + agent logistics KHÔNG chạy ở đây. Chúng chạy riêng, xem 5c.)*
5. **Agent tổng hợp gọi công thức** (code, không phải AI): lãi 7.775đ/áo (4,2%), hòa vốn ~175.500đ, giá cho lãi 10% là 200.000đ. Agent tự thử thêm vài mức giá.
6. **Agent viết** 2–3 phương án báo giá + tin nhắn gửi khách.
7. **Kiểm tra số:** con số nào trong lời AI viết không khớp kết quả công thức thì bắt viết lại.
8. **Hiện kết quả:** số liệu + thông số sửa được (sửa là tính lại ngay) + các bước agent đã làm + nút copy tin nhắn.

**Dự phòng:** AI lỗi hoặc hết lượt thì vẫn hiện form nhập tay và tính bằng công thức. App không bao giờ trắng trang.

## 5c. Agent phí sàn / logistics lấy dữ liệu thế nào
- **Không scrape.** Trang phí của sàn thường cần đăng nhập, render bằng JS, có thể vi phạm điều khoản, và 7 ngày thì không kịp.
- **Cách làm:** gọi Gemini API, bật công cụ **Google Search**. Prompt dạng "Phí cố định TikTok Shop ngành thời trang hiện tại là bao nhiêu? Trả JSON kèm link nguồn". Gemini tự search, đọc kết quả, rồi trả về số + link nguồn.
- **Vai trò:** agent "cập nhật bảng phí", chạy khi bấm nút ở trang admin (hoặc 1 lần/ngày), **không chạy mỗi lần người dùng hỏi**.
  1. Agent search → ghi **đề xuất** vào bảng `fee_proposals` (số mới, số cũ, link).
  2. Trân mở link kiểm tra → bấm Duyệt → số vào bảng `fees` chính thức.
  3. App người dùng chỉ đọc bảng `fees` đã duyệt.
- Ngày 1, Trân dùng chính agent này để lập bảng phí ban đầu nhanh hơn (vẫn phải kiểm lại từng link).

## 5d. Quy trình xây dựng dự án
1. **Tối nay:** chốt 3 định dạng dữ liệu (mục 3) + tạo repo GitHub + Supabase + Vercel.
2. **27/11 sáng:** Thiện dựng khung Next.js, deploy link rỗng. Từ đây mỗi lần push là có bản online mới.
3. **27/11:** 3 người làm song song, mỗi người 1 nhánh git:
   - Bách: công thức + test (dùng ca test của Trân).
   - Thiện: agent cập nhật bảng phí + trang admin duyệt.
   - Trân: tạo bảng trong Supabase, nhập bảng phí, viết ca test, vẽ wireframe.
4. **28–29/11:** Bách làm agent tổng hợp + kiểm tra số; Thiện làm giao diện chính. Ghép lại thành luồng chạy đầu-cuối.
5. **30/11:** cả đội test ~20 tình huống, sửa lỗi.
6. **01–03/12:** slide, video, hướng dẫn, README, nộp.

**Quy tắc:** merge vào `main` khi test công thức pass; ai làm xong phần mình thì giúp Trân phần tài liệu.

## 6. Bài toán phụ (chỉ làm nếu dư thời gian)
- **Cảnh báo chat khách đáng ngờ** (link lạ, đòi chuyển khoản ngoài sàn, giả mạo xác nhận thanh toán), giúp chạm thêm chủ đề **Chống lừa đảo**.
- Nêu hướng mở rộng trong slide: ví điện tử như MoMo có thể gắn trợ lý vào app cho chủ shop (đúng vế "đội ngũ fintech" của đề).

## 7. Cần chốt trong buổi họp
1. 3 "chỗ nối" ở mục 3 (định dạng dữ liệu giữa các người).
2. Dùng Gemini free hay trả phí ngay?
3. Phí sàn tính trên giá trước hay sau voucher?
4. Có làm bài toán phụ chống lừa đảo không?
