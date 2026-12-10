# Nối PFG Barcode với Google Sheets "PFG barcode_output" + quản lý tài khoản (v1.5)

Làm **một lần** bằng tài khoản Google đang sở hữu file Sheet (tài khoản admin). Mất khoảng 15 phút.

## Bước 1: Dán mã Apps Script và cài đặt
1. Mở Sheet **PFG barcode_output**, chọn **Tiện ích mở rộng → Apps Script**.
2. Xoá hết nội dung trong `Code.gs`, rồi dán toàn bộ file `apps-script/Code.gs` của repo vào. Bấm 💾 **Lưu**.
3. Trên thanh công cụ, chọn hàm **caiDat** rồi bấm ▶ **Chạy**, và cấp quyền khi Google hỏi (quyền sửa Sheet và quyền gửi email). Hàm này sẽ:
   - tạo tab **Người dùng** gồm các cột Email | Họ tên | Trạng thái | Ghi chú | Lần đăng nhập cuối;
   - tạo khoá bí mật để ký phiên đăng nhập (khoá được cất trong Apps Script, không nằm trong app).
4. (Nên làm) Vào ⚙︎ **Cài đặt dự án**, đặt Múi giờ = `(GMT+07:00) Bangkok/Hà Nội`. Trong Sheet, vào **Tệp → Cài đặt** và đặt múi giờ GMT+7.

## Bước 2: Triển khai Web App
1. Bấm **Triển khai → Tùy chọn triển khai mới**, chọn loại **Ứng dụng web**.
2. **Thực thi dưới dạng:** Tôi (tài khoản admin). **Người có quyền truy cập:** Bất kỳ ai.
   (Mục này phải để "Bất kỳ ai" thì điện thoại mới gọi tới được. Việc chặn người lạ đã do bước đăng nhập bằng email lo.)
3. Bấm **Triển khai** rồi copy **URL ứng dụng web**, dạng `https://script.google.com/macros/s/XXXX/exec`.

## Bước 3: Sửa `config.js` trong repo
```js
SHEETS_URL: "https://script.google.com/macros/s/XXXX/exec",
```
Commit lên nhánh `main`. Sau 1–2 phút GitHub Pages cập nhật, đóng hẳn app rồi mở lại.
**Từ lúc này mọi người phải đăng nhập mới dùng được app.** Để trống `SHEETS_URL` thì app quay về như v1.3 (không đăng nhập, chỉ gửi file).

## Quản lý tài khoản (admin làm trên tab "Người dùng")
| Việc cần làm | Cách làm |
|---|---|
| Thêm người | Thêm 1 dòng: Email, Họ tên, Trạng thái = **Hoạt động** |
| Tạm khoá | Đổi Trạng thái thành **Khoá** |
| Xoá hẳn | Xoá dòng đó |
| Đổi tên hiện trên Sheet | Sửa cột Họ tên (máy người đó nhận tên mới ở lần mở app có mạng kế tiếp) |

- Khi một tài khoản bị khoá hoặc xoá, mọi lần **gửi Google Sheets** của người đó bị chặn ngay. Máy của họ bị **đăng xuất** ở lần mở app có mạng kế tiếp.
- **Người quét** ghi trên Sheet lấy theo Họ tên của tài khoản. Người dùng không tự gõ tên trên máy được nữa.
- Cột **Lần đăng nhập cuối** do máy chủ tự ghi.
- Chỉ ai có quyền **sửa** file Sheet mới thêm hoặc khoá được tài khoản. Hãy giới hạn quyền sửa Sheet cho admin.

## Người dùng đăng nhập thế nào
1. Mở app, nhập email rồi bấm **Gửi mã đăng nhập**.
2. Mở hộp thư, lấy **mã 6 số** (mã có hiệu lực 10 phút, nhớ xem cả mục Thư rác), nhập vào app.
3. Một lần đăng nhập dùng được **7 ngày**, kể cả khi mất mạng. Mỗi lần mở app có mạng, hạn được gia hạn thêm 7 ngày.
4. Muốn đăng xuất: vào **Cài đặt → Đăng xuất**. App chỉ cho đăng xuất khi đã gửi hết dữ liệu.

Các mức chặn có sẵn: sai mã 5 lần thì mã bị huỷ; mỗi email chỉ nhận 1 mã/phút và tối đa 5 mã/giờ.

## Gửi dữ liệu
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
- Dòng ví dụ có sẵn trong mẫu vẫn còn nguyên. Cụ tự xoá nếu không cần.

## Giới hạn cần biết
- App là trang web tĩnh, nên màn đăng nhập trên máy chỉ là lớp ngoài. **Lớp chặn thật nằm ở máy chủ:** không có phiên đăng nhập hợp lệ của một email đang Hoạt động thì không ghi được vào Sheet.
- Nút **Gửi file (Zalo…)** chỉ bị chặn ở lớp ngoài, trên máy. Người nhận file trong Zalo vẫn là người kiểm soát cuối cùng.
- Google giới hạn số email Apps Script được gửi mỗi ngày. Theo tài liệu Google, Gmail thường được khoảng 100 người nhận/ngày, Google Workspace được nhiều hơn (con chưa kiểm tra lại con số này). Với khoảng 20 người, đăng nhập 7 ngày/lần thì dư sức.
- Mỗi lần sửa `Code.gs` phải vào **Triển khai → Quản lý → Chỉnh sửa → Phiên bản mới** thì máy chủ mới chạy bản sửa.
- Nếu nghi lộ khoá bí mật: vào **Cài đặt dự án → Thuộc tính tập lệnh**, xoá `SECRET`, rồi chạy lại `caiDat`. Mọi máy sẽ phải đăng nhập lại.

## Tạm tắt / bật lại bắt đăng nhập (v1.5.1)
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
