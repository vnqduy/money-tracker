# Hướng dẫn Money Tracker v2.1 (JPY-Only)

Ứng dụng quản lý chi tiêu cá nhân gọn nhẹ, không quảng cáo, chỉ dùng **JPY**, chạy bằng **GitHub Pages (PWA)** + **Google Apps Script** + **Google Sheets**.

---

## 1. Cài đặt / Cập nhật Backend Apps Script

1. Tạo hoặc mở Google Sheet cơ sở dữ liệu → **Extensions → Apps Script**.
2. Dán toàn bộ nội dung [`apps-script/Code.gs`](apps-script/Code.gs) vào `Code.gs` và **Save (`Cmd+S`)**.
3. Lần đầu cài mới: chọn hàm `setupSheets` → bấm **Run** để tạo 7 tab (`Transactions`, `Accounts`, `Categories`, `Budgets`, `Templates`, `Recurring`, `Settings`), sau đó cấu hình `APP_PIN` trong **Project Settings → Script Properties**.
4. **Deploy → Manage deployments → ✎ → Version: `New version` → Deploy** (giữ nguyên URL `/exec` cũ).

---

## 2. Kết nối PWA trên điện thoại

1. Mở trang GitHub Pages của bạn (sau khi push thư mục `pwa/`).
2. Vào **⚙ Cài đặt** → dán **Web App URL (`/exec`)** và **`APP_PIN`** → bấm **Lưu & Kiểm tra** (hoặc **Sync Now**).
3. Menu trình duyệt → **Add to Home Screen** để cài như app.

---

## 3. Quy tắc ghi chép nhanh (< 20 giây/ngày)

- **1 hóa đơn = 1 dòng** (không tách `Tax`, không tách từng món nhỏ).
- **Thanh Gõ nhanh (Quick Parse):** hỗ trợ viết tắt ví (`pp`, `ppc`, `cash`, `suica`, `myple`, `chk`, `sav`, `pay`), số tắt (`k`, `man`), tag (`#tag`), và preset (`uni`, `dorm`, `topup suica 1k`).
- **Lệch ví → bấm `⚖ Chốt dư`** trong tab **Tài khoản** để ghi dòng `reconcile` (tách hoàn toàn khỏi thống kê Thu/Chi & Ngân sách).
- **Định kỳ ngày 25:** bấm xác nhận dải **Cố định (`Recurring`)** ở đầu sổ chi, chốt số dư các ví chính, và theo dõi tiến độ tiết kiệm hàng tháng trên tab **Ngân sách**.

---

## 4. Sao lưu & Bảo mật

- Thư mục `data/`, `*.mmbak`, `*.sqlite`, `*.db`, `*.csv`, và file backup `*.json` đã được chặn trong `.gitignore`.
- Có thể xuất **CSV (Sạch / Đầy đủ)** và **JSON** ngay trong tab **Ngân sách**.
