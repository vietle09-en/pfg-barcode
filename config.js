// =====================================================================
//  CẤU HÌNH — người quản trị sửa 2 dòng này TRƯỚC khi đưa app lên mạng
// =====================================================================
window.PFG_CONFIG = {
  // Link Web App của Apps Script (bước 2 trong HUONG_DAN). Dạng:
  // https://script.google.com/macros/s/XXXXXXXX/exec
  API_URL: "",

  // Mật khẩu chung, phải GIỐNG HỆT biến TOKEN trong Code.gs
  TOKEN: "doi-mat-khau-nay",

  // Gửi dữ liệu lên Google Sheets "PFG barcode_output" bằng nút chia sẻ (xem HUONG_DAN_GOOGLE_SHEETS.md).
  // Để trống SHEETS_URL thì nút chia sẻ chỉ gửi file như v1.3.
  SHEETS_URL: "",
  // Phải GIỐNG HỆT biến TOKEN trong apps-script/Code.gs (≥ 12 ký tự, không dùng mật khẩu mặc định)
  SHEETS_TOKEN: "doi-mat-khau-nay",

  // Danh sách kho cho người quét chọn (để trống [] nếu không cần)
  KHO: ["Kho chính"],
};
