# Nối PFG Barcode với Google Sheets "PFG barcode_output" + quản lý tài khoản (v1.7)

Làm **một lần** bằng tài khoản Google đang sở hữu file Sheet (tài khoản admin). Mất khoảng 15 phút.

## Bước 1: Dán mã Apps Script và cài đặt
1. Mở Sheet **PFG barcode_output**, chọn **Tiện ích mở rộng → Apps Script**.
2. Xoá hết nội dung trong `Code.gs`, rồi dán toàn bộ file `apps-script/Code.gs` của repo vào. Bấm 💾 **Lưu**.
3. Trên thanh công cụ, chọn hàm **caiDat** rồi bấm ▶ **Chạy**, và cấp quyền khi Google hỏi (quyền sửa Sheet). Hàm này sẽ:
   - tạo tab **Người dùng** (nếu chưa có) gồm Tài khoản | Họ tên | Trạng thái | Mã PIN | Lần đăng nhập cuối | Ghi chú;
   - tạo khoá bí mật để ký phiên đăng nhập (khoá được cất trong Apps Script, không nằm trong app).
4. (Nên làm) Vào ⚙︎ **Cài đặt dự án**, đặt Múi giờ = `(GMT+07:00) Bangkok/Hà Nội`. Trong Sheet, vào **Tệp → Cài đặt** và đặt múi giờ GMT+7.

## Bước 2: Triển khai Web App
1. Bấm **Triển khai → Tùy chọn triển khai mới**, chọn loại **Ứng dụng web**.
2. **Thực thi dưới dạng:** Tôi (tài khoản admin). **Người có quyền truy cập:** Bất kỳ ai.
   (Mục này phải để "Bất kỳ ai" thì điện thoại mới gọi tới được. Việc chặn người lạ do bước đăng nhập Tài khoản + PIN lo.)
3. Bấm **Triển khai** rồi copy **URL ứng dụng web**, dạng `https://script.google.com/macros/s/XXXX/exec`.

## Bước 3: Sửa `config.js` trong repo
```js
SHEETS_URL: "https://script.google.com/macros/s/XXXX/exec",
```
Commit lên nhánh `main`. Sau 1–2 phút GitHub Pages cập nhật, đóng hẳn app rồi mở lại.
**Từ lúc này mọi người phải đăng nhập mới dùng được app.** Để trống `SHEETS_URL` thì app quay về như v1.3 (không đăng nhập, chỉ gửi file).

## Quản lý tài khoản (admin làm trên tab "Người dùng")
Tab **Người dùng**: Tài khoản | Họ tên | Trạng thái | Mã PIN | Lần đăng nhập cuối | Ghi chú

| Việc | Cách làm |
|---|---|
| Thêm người | Thêm 1 dòng: Tài khoản (chữ không dấu, không khoảng trắng), Họ tên, Trạng thái **Hoạt động**, Mã PIN 4–30 ký tự chữ/số (phân biệt hoa/thường) |
| Đổi PIN | Sửa ô Mã PIN. Máy người đó bị đăng xuất ở lần mở app có mạng kế tiếp, phải nhập PIN mới |
| Tạm khoá | Đổi Trạng thái thành **Khoá** |
| Xoá hẳn | Xoá dòng |
| Đổi tên hiện trên Sheet | Sửa Họ tên (máy nhận tên mới ở lần mở app có mạng kế tiếp) |

- Khoá, xoá hoặc đổi PIN thì mọi lần gửi dữ liệu của phiên cũ bị chặn ngay.
- **Người quét** ghi trên Sheet lấy theo Họ tên của tài khoản, người quét không tự gõ được.
- **Lần đăng nhập cuối**: máy chủ ghi khi đăng nhập và mỗi lần người dùng mở app có mạng (biết ai còn dùng).
- Tài khoản không phân biệt chữ hoa/thường (Camht = camht).
- Cột Mã PIN để định dạng **Văn bản thuần tuý** để giữ số 0 đầu (0557). Nếu thêm dòng mà PIN mất số 0, gõ dấu `'` trước PIN.
- Chỉ ai có quyền **sửa** file Sheet mới quản lý được tài khoản, và ai **xem** được file thì thấy được PIN. Hãy giới hạn quyền xem/sửa Sheet.

## Người dùng đăng nhập thế nào
1. Mở app, nhập **Tài khoản** và **Mã PIN** do quản lý cấp, bấm Đăng nhập.
2. Đăng nhập 1 lần dùng mãi (cả khi mất mạng), cho đến khi quản lý đổi PIN, khoá hoặc xoá tài khoản.
3. Sai PIN 5 lần thì tài khoản bị tạm khoá 15 phút. Mã PIN phân biệt chữ hoa/thường.
4. Đăng xuất: **Cài đặt → Đăng xuất** (chỉ được khi đã gửi hết dữ liệu).

## Gửi dữ liệu
Ở màn **Danh sách**, bấm nút chia sẻ (góc trên) và chọn:
- **📊 Gửi lên Google Sheets:** chỉ gửi những dòng chưa có trên Sheet. Bấm lại nhiều lần cũng không bị ghi trùng.
- **📄 Gửi file (Zalo…):** gửi file như v1.3.

## App ghi vào cột nào (biểu mẫu 11/12/2026, v1.8)
Nhập kho, Kiểm kê, Dời kính: **tiêu đề ở dòng 1, dữ liệu ghi từ dòng 2**, nối tiếp sau dòng cuối có Barcode (cột C).

| Tab | Thứ tự cột (máy chủ điền hết, trừ cột ghi "để trống") |
|---|---|
| Nhập kho | Mã hàng · Tên hàng · Barcode · Quantity · RecordTime · Vị trí mới · Người quét · Khoang · Năm nhập · Tháng nhập · Tháng SX · Ngày SX · Ca SX · Ngày quét |
| Kiểm kê | Mã hàng · Tên hàng · Barcode · Quantity · RecordTime · Khoang · Vị trí mới · Người quét · Ghi chú (để trống cho thủ kho) · Ngày quét |
| Dời kính | Mã hàng · Tên hàng · Barcode · Quantity · RecordTime · Người quét · Vị trí mới · Khoang · Ngày quét |
| Xuất kho (không đổi) | STT (nối tiếp) · Barcode · Quantity · RecordTime · mk, mv (để trống cho thủ kho) |

- **Ngày quét** = ngày của RecordTime theo giờ Việt Nam, lưu dạng ngày (d/m/yyyy), dùng để lọc hoặc nhóm theo ngày.
- Cột Barcode lưu dạng chữ nên giữ đủ 16 số, không thành E+15.
- **Nếu sau này đổi thứ tự cột hoặc thêm cột trong biểu mẫu**, phải sửa bảng `TABS` trong `Code.gs` cho khớp, rồi triển khai phiên bản mới. Nếu không, máy chủ sẽ ghi lệch cột.

## Giới hạn cần biết
- App là trang web tĩnh, nên màn đăng nhập trên máy chỉ là lớp ngoài. **Lớp chặn thật nằm ở máy chủ:** không có phiên đăng nhập hợp lệ của một tài khoản đang Hoạt động thì không ghi được vào Sheet.
- Nút **Gửi file (Zalo…)** chỉ bị chặn ở lớp ngoài, trên máy. Người nhận file trong Zalo vẫn là người kiểm soát cuối cùng.
- Mỗi lần sửa `Code.gs` phải vào **Triển khai → Quản lý → Chỉnh sửa → Phiên bản mới** thì máy chủ mới chạy bản sửa.
- Nếu nghi lộ khoá bí mật: vào **Cài đặt dự án → Thuộc tính tập lệnh**, xoá `SECRET`, rồi chạy lại `caiDat`. Mọi máy sẽ phải đăng nhập lại.

## Tạm tắt / bật lại bắt đăng nhập 
Có **2 công tắc phải đổi cùng lúc**:

| Chỗ | Tắt bắt đăng nhập | Bật lại |
|---|---|---|
| `config.js` (GitHub) | `LOGIN: false,` | `LOGIN: true,` |
| `Code.gs` (Apps Script) | `const REQUIRE_LOGIN = false;` | `const REQUIRE_LOGIN = true;` |

Sửa `Code.gs` xong phải **Triển khai → Quản lý → ✏︎ Chỉnh sửa → Phiên bản: Phiên bản mới → Triển khai** (giữ nguyên link /exec).
Khi tắt: ai mở app cũng quét và gửi Google Sheets được, Người quét lấy theo Họ tên gõ trên máy. Tab "Người dùng" vẫn giữ nguyên, bật lại là dùng tiếp.
Nếu app đã tắt mà máy chủ chưa triển khai lại, lúc gửi Sheets app sẽ báo "máy chủ vẫn đang bắt đăng nhập…".

## Phân loại dữ liệu (v1.6)
Máy chủ tự điền thêm các cột phân loại theo đúng mẫu từng tab:

| Tab | Cột máy chủ tự điền |
|---|---|
| Nhập kho | Khoang, Mã hàng, Tên hàng, Năm nhập, Tháng nhập, Tháng SX, Ngày SX, Ca SX |
| Kiểm kê | Khoang, Mã hàng, Tên hàng (cột Ghi chú để trống cho thủ kho) |
| Dời kính | Khoang, Mã hàng, Tên hàng |
| Xuất kho | Không phân loại; giữ đúng mẫu 6 cột, RecordTime dạng d/m/yyyy hh:mm:ss |

Cách tách mã vạch (theo QUY CACH MA SP): `1 | 04 | 040 | 07 | 12 | 26 | 3 | 093` lần lượt là loại kính (1 trắng, 2 siêu trắng), chiều dày, STT quy cách, ngày, tháng, năm SX, ca SX, kiện thứ. Mã có thêm 1 chữ cái cuối (ví dụ `B`) vẫn đọc được.

| Cột | Lấy từ | Ví dụ |
|---|---|---|
| Khoang | chữ cái đầu của Vị trí mới | C09/4 → C |
| Mã hàng, Tên hàng | tab **Danh mục**, tra theo 6 số đầu mã vạch | 104040 → TD09BN, Kính trắng 4x3353x2134 BN |
| Năm nhập, Tháng nhập | RecordTime, giờ Việt Nam | 2026, 1226 |
| Tháng SX, Ngày SX, Ca SX | mã vạch | 1226, 071226, 3 |

- Mã có cấu trúc đúng nhưng chưa có trong Danh mục: Mã hàng ghi **Chưa có danh mục** (ngày, ca SX vẫn được tách). Thêm quy cách đó vào tab Danh mục thì các lần quét sau sẽ ra đúng.
- Mã sai cấu trúc (không đủ 16 số, ngày hoặc tháng vô lý): Mã hàng ghi **Mã sai cấu trúc**.
- Giá trị được ghi cố định, nên sửa Danh mục sau này không làm đổi dữ liệu đã nhập.

**Cài đặt (1 lần):**
1. Mở Sheet PFG barcode_output, vào **Tệp → Nhập → Tải lên**, chọn file `Danh muc quy cach - nhap vao Google Sheet.xlsx`, rồi chọn **Chèn (các) trang tính mới**. Đổi tên tab thành đúng **Danh mục** nếu tên khác.
2. Dán `apps-script/Code.gs` mới vào Apps Script, Lưu, rồi vào **Triển khai → Quản lý → ✏︎ → Phiên bản mới → Triển khai**.

## Chuyển sang đăng nhập Tài khoản + PIN (v1.7): thứ tự triển khai
1. Tab **Người dùng** đã có danh sách tài khoản + PIN (cột Mã PIN để dạng văn bản).
2. Dán `apps-script/Code.gs` v1.7 vào Apps Script → Lưu → **Triển khai → Quản lý → ✏︎ → Phiên bản mới → Triển khai**.
3. Merge PR lên `main` (config.js `LOGIN: true`). Đóng hẳn app, mở lại: hiện màn nhập Tài khoản + Mã PIN.

Làm bước 2 trước bước 3. Nếu merge trước khi máy chủ chạy bản mới, mọi người sẽ không đăng nhập được cho đến khi xong bước 2.
