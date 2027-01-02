# Hướng dẫn Money Tracker v4.0 (TRMNL Ledger · JPY-Only)

Ứng dụng quản lý chi tiêu cá nhân tối giản, gọn gàng, không quảng cáo, chỉ dùng **JPY**, chạy bằng **GitHub Pages (PWA)** + **Google Apps Script** + **Google Sheets** (giữ nguyên backend v2.1).

---

## 1. Cấu trúc 3 tab thông minh

1. **`01 SỔ CHI` (`LEDGER`):** Thanh KPI chu kỳ (`THU`, `CHI SH`, `CÒN LẠI` + hạn mức/ngày) kèm thước tiến độ ngân sách, dòng gõ nhanh `> hallows 1240 pp`, dải khoản định kỳ chưa ghi (thu gọn được), bộ lọc gọn và danh sách giao dịch 2 cột thoáng mắt.
2. **`02 TỔNG QUAN` (`PULSE`):** Ngân sách sinh hoạt kèm vạch tiến độ theo ngày, thước mốc tiết kiệm Quỹ PhD 2028, phân bổ chi tiêu dạng thanh ngang (bấm để lọc sổ chi), và biểu đồ xu hướng 6 chu kỳ (bấm tên tháng để nhảy chu kỳ).
3. **`03 VÍ` (`WALLETS`):** Tổng hợp Tài sản / Công nợ / Ròng, chuyển ví nhanh, và nút **Chốt** số dư `[ADJ]` cho từng ví.

**Phím tắt trên máy tính:** `/` tìm kiếm · `q` gõ nhanh · `n` thêm giao dịch · `[` / `]` chuyển chu kỳ · `Esc` đóng hộp thoại.

---

## 2. Cài đặt / Cập nhật Backend Apps Script

1. Tạo hoặc mở Google Sheet cơ sở dữ liệu → **Extensions → Apps Script**.
2. Dán toàn bộ nội dung [`apps-script/Code.gs`](apps-script/Code.gs) vào `Code.gs` và **Save (`Cmd+S`)**.
3. Lần đầu cài mới: chọn hàm `setupSheets` → bấm **Run** để tạo 7 tab, sau đó cấu hình `APP_PIN` trong **Project Settings → Script Properties**.
4. **Deploy → Manage deployments → Edit → Version: `New version` → Deploy** (giữ nguyên URL `/exec` cũ).

---

## 3. Kết nối, Giao diện & Sao lưu

1. Mở trang GitHub Pages của bạn (sau khi push thư mục `pwa/`).
2. Vào **Cài đặt** (biểu tượng thanh trượt góc phải trên):
   - **`01 / GOOGLE SHEETS SYNC`:** dán **Web App URL (`/exec`)** và **`APP_PIN`** → **Lưu & Kiểm tra**.
   - **`02 / HIỂN THỊ & CHU KỲ`:** chọn Surface Mode (`PAPER` / `E-INK` / `INK`), ngôn ngữ (`Tiếng Việt` / `English`), ngày bắt đầu chu kỳ và mục tiêu tiết kiệm/PhD.
   - **`03 / SAO LƯU & XUẤT FILE`:** xuất/nhập **CSV** và **JSON** ngay tại đây.
3. Menu trình duyệt → **Add to Home Screen** để cài như app.

---

## 4. Quy tắc ghi chép nhanh (< 20 giây/ngày)

- **1 hóa đơn = 1 dòng.** Ô số tiền trong form hỗ trợ phép tính trực tiếp (`480+310`, `1.5k`).
- **Dòng gõ nhanh `>`:** hỗ trợ viết tắt ví (`pp`, `ppc`, `cash`, `suica`, `myple`, `chk`, `sav`, `pay`), số tắt (`k`, `man`), tag (`#tag`), và preset (`uni`, `dorm`, `topup suica 1k`).
- **Lệch ví → bấm `Chốt`** trong tab **Ví** để ghi dòng `[ADJ]` (không ảnh hưởng Thu/Chi & Ngân sách).
- Thư mục `data/`, `*.mmbak`, `*.sqlite`, `*.db`, `*.csv`, và file backup `*.json` đã được chặn trong `.gitignore`.
