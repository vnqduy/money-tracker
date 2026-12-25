# Hướng dẫn cài đặt Money Tracker (Tiếng Việt)

Ứng dụng quản lý chi tiêu gọn nhẹ, không quảng cáo, không tốn tiền server hay API. Kiến trúc giống hệt `daily-paper-swipe`: **GitHub Pages (PWA)** + **Google Apps Script** + **Google Sheets**.

---

## Bước 1: Tạo Google Sheet & Backend Apps Script

1. Tạo một **Google Sheet** mới (ví dụ đặt tên `Money Tracker DB`).
2. Vào **Extensions (Tiện ích mở rộng) → Apps Script**.
3. Xóa code mẫu trong `Code.gs`, dán toàn bộ nội dung file [`apps-script/Code.gs`](apps-script/Code.gs) vào và bấm **Save (`Cmd+S` / `Ctrl+S`)**.
4. Ở thanh công cụ phía trên, chọn hàm **`setupSheets`** rồi bấm **Run (Chạy)**.
   - Lần đầu Google sẽ hỏi cấp quyền → chọn tài khoản của bạn → **Advanced → Go to ... (unsafe) → Allow**.
   - Hàm sẽ tự tạo 6 tab: `Transactions`, `Accounts`, `Categories`, `Budgets`, `Templates`, `Settings` kèm dữ liệu khởi tạo sạch (bạn hoàn toàn có thể sửa/thêm/xóa ngay trong app sau này).
5. Vào **Project Settings (biểu tượng ⚙) → Script Properties → Add script property**:
   - `APP_PIN` *(bắt buộc)*: mã PIN cá nhân (vd: 6 chữ số) để bảo vệ endpoint.
   - `TIMEZONE` *(tùy chọn, mặc định `Asia/Tokyo`)*: đổi thành `Asia/Ho_Chi_Minh` nếu cần.
   - `SPREADSHEET_ID` *(chỉ cần nếu bạn tạo Apps Script độc lập, không mở từ Sheet)*.
6. Bấm **Deploy → New deployment**:
   - Chọn loại: **Web app**
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Bấm **Deploy**, sau đó copy **Web app URL** (kết thúc bằng `/exec`).

---

## Bước 2: Đưa PWA lên GitHub Pages

1. Tạo 1 repo mới trên GitHub (ví dụ `money-tracker`), push toàn bộ thư mục này lên nhánh `main`.
2. Vào **Settings → Pages → Build and deployment → Source**: chọn **GitHub Actions**.
3. GitHub sẽ tự chạy workflow `.github/workflows/pages.yml` và publish thư mục `pwa/` lên:
   `https://<username>.github.io/money-tracker/`

> **Mẹo dùng ngay không cần GitHub:** bạn có thể mở trực tiếp `pwa/index.html` trên trình duyệt laptop ở chế độ **Local-only** trước, mọi dữ liệu vẫn lưu trong trình duyệt và xuất CSV/JSON bình thường.

---

## Bước 3: Kết nối điện thoại & cài như App

1. Mở link GitHub Pages trên điện thoại (Safari/Chrome).
2. Bấm biểu tượng **⚙ (Settings)** ở góc trên phải:
   - Dán **Web App URL (`/exec`)**
   - Nhập **`APP_PIN`**
   - Bấm **Save & Test / Lưu & Kiểm tra**.
3. Bấm menu trình duyệt → **Add to Home Screen (Thêm vào màn hình chính)** để mở như app native toàn màn hình.

---

## Cách cập nhật `Code.gs` sau này

Khi sửa `Code.gs`, nhớ vào **Deploy → Manage deployments → biểu tượng bút chì → Version: New version → Deploy** để URL `/exec` cũ nhận code mới (không cần đổi URL trên điện thoại).

## Sao lưu dữ liệu (Backup)

- Dữ liệu gốc luôn nằm gọn trong Google Sheet của bạn (có lịch sử phiên bản tự động của Google).
- Trong tab **Budget**, bạn còn có nút **Export CSV** (có UTF-8 BOM nên mở Excel không lỗi font tiếng Việt/Nhật) và **Export JSON**.
