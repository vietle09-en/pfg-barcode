// =====================================================================
//  CẤU HÌNH — người quản trị sửa 2 dòng này TRƯỚC khi đưa app lên mạng
// =====================================================================
window.PFG_CONFIG = {
  // Link Web App của Apps Script (bước 2 trong HUONG_DAN). Dạng:
  // https://script.google.com/macros/s/XXXXXXXX/exec
  API_URL: "",

  // Mật khẩu chung, phải GIỐNG HỆT biến TOKEN trong Code.gs
  TOKEN: "doi-mat-khau-nay",

  // Link Web App của apps-script/Code.gs (xem HUONG_DAN_GOOGLE_SHEETS.md).
  // Có link: BẮT BUỘC đăng nhập bằng email (quản lý ở tab "Người dùng") + nút chia sẻ có thêm Gửi Google Sheets.
  // Để trống: app chạy như v1.3 (không đăng nhập, chỉ gửi file).
  SHEETS_URL: "https://script.google.com/macros/s/AKfycbzKTpAGd4VceGFxBW30ahtOE8oR5KWsBhCkuEr6TfFKk23YIj7oXesD3VTz02Dl0XP3yA/exec",
  // false = TẠM TẮT bắt đăng nhập bằng email (ai mở app cũng quét + gửi được). true = bắt đăng nhập.
  // Phải khớp REQUIRE_LOGIN trong apps-script/Code.gs.
  LOGIN: false,

  // Danh sách kho cho người quét chọn (để trống [] nếu không cần)
  KHO: ["Kho chính"],
};
