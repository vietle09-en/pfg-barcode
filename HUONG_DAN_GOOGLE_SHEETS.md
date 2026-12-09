# Nối PFG Barcode với Google Sheets "PFG barcode_output" (v1.4)

Làm **một lần** bằng tài khoản Google đang sở hữu file Sheet. Mất khoảng 10 phút.

## Bước 1: Dán mã Apps Script
1. Mở Sheet **PFG barcode_output**, chọn **Tiện ích mở rộng → Apps Script**.
2. Xoá hết nội dung trong `Code.gs`, rồi dán toàn bộ file `apps-script/Code.gs` của repo vào.
3. Ở dòng `const TOKEN = "doi-mat-khau-nay";`, đổi thành mật khẩu riêng (ít nhất 12 ký tự, chỉ dùng chữ không dấu và số).
4. Bấm 💾 **Lưu**.
5. (Nên làm) Vào ⚙︎ **Cài đặt dự án**, đặt Múi giờ = `(GMT+07:00) Bangkok/Hà Nội`. Trong Sheet, vào **Tệp → Cài đặt** và đặt múi giờ GMT+7.

## Bước 2: Triển khai Web App
1. Bấm **Triển khai → Tùy chọn triển khai mới**, chọn loại **Ứng dụng web**.
2. **Thực thi dưới dạng:** Tôi (tài khoản của Cụ). **Người có quyền truy cập:** Bất kỳ ai.
3. Bấm **Triển khai** rồi cấp quyền (Google sẽ cảnh báo "ứng dụng chưa xác minh": chọn Nâng cao → Đi tới… → Cho phép).
4. Copy **URL ứng dụng web**, dạng `https://script.google.com/macros/s/XXXX/exec`.
5. Để kiểm tra, mở URL đó bằng trình duyệt. Nếu thấy `{"ok":true,...}` là máy chủ đã chạy.

## Bước 3: Sửa `config.js` trong repo
```js
SHEETS_URL: "https://script.google.com/macros/s/XXXX/exec",
SHEETS_TOKEN: "<đúng mật khẩu TOKEN ở bước 1>",
```
Commit lên nhánh `main`. Sau 1–2 phút GitHub Pages cập nhật, đóng hẳn app rồi mở lại.
Nếu cấu hình sai, mục **Cài đặt** trong app sẽ báo ⚠︎ và nút chia sẻ vẫn gửi file như cũ.

## Cách dùng
Ở màn **Danh sách**, bấm nút chia sẻ (góc trên) và chọn:
- **📊 Gửi lên Google Sheets:** chỉ gửi những dòng chưa có trên Sheet. Bấm lại nhiều lần cũng không bị ghi trùng.
- **📄 Gửi file (Zalo…):** gửi file như v1.3.

## App ghi vào cột nào
| Tab | App ghi | App KHÔNG đụng tới |
|---|---|---|
| Nhập kho | Vị trí mới (= ô phân loại), Code, N-Kiện, RecordTime, Người quét | Khoang, Mã hàng, Tên hàng, Năm/Tháng nhập, Tháng/Ngày/Ca SX |
| Kiểm kê | Vị trí mới (= ô phân loại), Code, N-Kiện, RecordTime, Người quét | Khoang, Mã hàng, Tên hàng, Ghi chú |
| Dời kính | Vị trí mới (= ô phân loại), Code, N-Kiện, RecordTime, Người quét | Khoang, Mã hàng, Tên hàng |
| Xuất kho | STT (nối tiếp), Barcode, Quantity, RecordTime | mk, mv (thủ kho điền) |

- Dữ liệu được ghi nối tiếp sau **dòng cuối có mã** ở cột Code (Xuất kho: cột Barcode). Các cột công thức kéo sẵn không ảnh hưởng.
- Cột Code/Barcode có định dạng chữ nên giữ đủ 16 số, không bị đổi thành dạng E+15.
- RecordTime được ghi là ngày giờ thật, nên công thức Năm/Tháng nhập có thể dùng `YEAR(G4)`, `MONTH(G4)`.
- Dòng ví dụ có sẵn trong mẫu (dòng 3 của Nhập kho, Kiểm kê, Dời kính; dòng 2–4 của Xuất kho) vẫn còn nguyên. Cụ tự xoá nếu không cần.

## Lưu ý bảo mật
`SHEETS_TOKEN` nằm trong `config.js`, là file công khai trên GitHub Pages. Mật khẩu này chặn được gửi nhầm, nhưng không chặn được người cố ý đọc mã nguồn để gửi dữ liệu rác. Nếu thấy dữ liệu lạ trên Sheet, hãy đổi TOKEN ở cả hai nơi rồi **Triển khai → Quản lý → Chỉnh sửa → Phiên bản mới**.
Mỗi lần sửa `Code.gs` cũng phải triển khai **phiên bản mới** như vậy thì máy chủ mới chạy bản sửa.
