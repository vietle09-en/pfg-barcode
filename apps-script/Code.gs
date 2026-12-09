// =====================================================================
//  PFG Barcode → Google Sheets "PFG barcode_output"
//  Dán file này vào Apps Script (Tiện ích mở rộng → Apps Script) rồi triển khai Web App.
//  Xem HUONG_DAN_GOOGLE_SHEETS.md.
// =====================================================================

// ĐỔI mật khẩu này (≥ 12 ký tự), và ghi GIỐNG HỆT vào SHEETS_TOKEN trong config.js
const TOKEN = "doi-mat-khau-nay";

// ID file Google Sheet nhận dữ liệu (lấy từ link .../spreadsheets/d/<ID>/edit)
const SHEET_ID = "1atERS0Dg4I7QheLoM-1liw_WsBSabOsyTh1ndLXWLEI";

// Tên tab và vị trí cột (đánh số từ 1: A=1, B=2, …) theo biểu mẫu Cụ chốt 09/12/2026.
// App CHỈ ghi vào các cột "Dữ liệu quét". Các cột khác (Khoang, Mã hàng, Tên hàng, Năm/Tháng nhập,
// Tháng/Ngày/Ca SX, Ghi chú, mk, mv) KHÔNG bị đụng tới: để trống cho công thức hoặc thủ kho điền.
const TABS = {
  // Nhập kho: Khoang | Vị trí mới | Mã hàng | Tên hàng | Code | N-Kiện | RecordTime | Người quét | Năm nhập …
  NHAP:    { name: "Nhập kho", key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 } },
  // Kiểm kê: Khoang | Vị trí mới | Mã hàng | Tên hàng | Code | N-Kiện | RecordTime | Người quét | Ghi chú
  KIEMKE:  { name: "Kiểm kê",  key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 } },
  // Dời kính: Khoang | Vị trí mới | Mã hàng | Tên hàng | Code | N-Kiện | RecordTime | Người quét
  DOIKINH: { name: "Dời kính", key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 } },
  // Xuất kho (giữ nguyên mẫu): STT | Barcode | Quantity | RecordTime | mk | mv   — không có tên người quét
  XUAT:    { name: "Xuất kho", key: 2, cols: { stt: 1, ma: 2, sl: 3, tg: 4 } },
};
const MAX_ROWS = 500;                    // tối đa mỗi lần gửi (app tự chia lô)
const KEEP_DAYS = 30;                    // nhớ mã lô đã ghi trong 30 ngày để chống ghi trùng khi gửi lại
const TIME_FMT = "d/m/yyyy H:mm:ss";

function doPost(e) {
  let req;
  try { req = JSON.parse(e && e.postData && e.postData.contents); } catch (err) { return out_({ ok: false, error: "dữ liệu lỗi" }); }
  if (!req || typeof req !== "object") return out_({ ok: false, error: "dữ liệu lỗi" });
  if (typeof TOKEN !== "string" || TOKEN.length < 12 || TOKEN === "doi-mat-khau-nay") return out_({ ok: false, error: "máy chủ chưa đổi TOKEN" });
  if (req.token !== TOKEN) return out_({ ok: false, error: "sai mật khẩu" });
  if (req.action !== "sheet") return out_({ ok: false, error: "lệnh không hỗ trợ" });

  const tab = TABS[req.loai];
  if (!tab) return out_({ ok: false, error: "nghiệp vụ lạ" });
  const batch = String(req.batch || "");
  if (!/^[A-Za-z0-9-]{8,40}$/.test(batch)) return out_({ ok: false, error: "mã lô lạ" });
  if (!Array.isArray(req.rows) || !req.rows.length) return out_({ ok: false, error: "không có dòng" });
  if (req.rows.length > MAX_ROWS) return out_({ ok: false, error: "quá " + MAX_ROWS + " dòng/lần" });

  // Kiểm tra toàn bộ trước khi ghi: 1 dòng lỗi thì không ghi dòng nào
  const rows = [];
  for (let i = 0; i < req.rows.length; i++) {
    const r = req.rows[i] || {};
    const ma = clean_(r.ma, 128), sl = Number(r.sl), tg = new Date(r.tg);
    if (!ma) return out_({ ok: false, error: "dòng " + (i + 1) + ": thiếu mã" });
    if (!isFinite(sl) || sl < 0 || sl > 1000000) return out_({ ok: false, error: "dòng " + (i + 1) + ": số lượng lạ" });
    if (isNaN(tg.getTime())) return out_({ ok: false, error: "dòng " + (i + 1) + ": thời gian lạ" });
    rows.push({ ma: safeText_(ma), sl: sl, tg: tg, pl: safeText_(clean_(r.pl, 60)), nguoi: safeText_(clean_(r.nguoi, 50)) });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return out_({ ok: false, error: "máy chủ bận, thử lại" });
  try {
    const props = PropertiesService.getScriptProperties();
    const bk = "b_" + batch;
    if (props.getProperty(bk)) return out_({ ok: true, n: 0, again: true });   // lô này đã ghi rồi (gửi lại do mất mạng)

    const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(tab.name);
    if (!sh) return out_({ ok: false, error: "không thấy tab " + tab.name });

    // Dòng cuối = dòng cuối có mã ở cột Code/Barcode (không tính các cột công thức kéo sẵn)
    const maxR = sh.getMaxRows();
    const keyVals = sh.getRange(1, tab.key, maxR, 1).getValues();
    let last = 0;
    for (let i = keyVals.length - 1; i >= 0; i--) { if (String(keyVals[i][0]).trim() !== "") { last = i + 1; break; } }
    const start = last + 1, n = rows.length;
    if (start + n - 1 > maxR) sh.insertRowsAfter(maxR, start + n - 1 - maxR);

    const c = tab.cols;
    const put = (col, vals, fmt) => {
      const rg = sh.getRange(start, col, n, 1);
      if (fmt) rg.setNumberFormat(fmt);
      rg.setValues(vals.map(v => [v]));
    };
    put(c.ma, rows.map(r => r.ma), "@");            // mã vạch dạng chữ: giữ đủ 16–19 số, không thành E+15
    put(c.sl, rows.map(r => r.sl));
    put(c.tg, rows.map(r => r.tg), TIME_FMT);       // ngày giờ thật → dùng được trong công thức Năm/Tháng nhập
    if (c.pl) put(c.pl, rows.map(r => r.pl), "@");
    if (c.nguoi) put(c.nguoi, rows.map(r => r.nguoi), "@");
    if (c.stt) {
      // STT nối tiếp số lớn nhất đang có trong cột STT
      const sttVals = last ? sh.getRange(1, c.stt, last, 1).getValues() : [];
      let mx = 0; sttVals.forEach(v => { const x = Number(v[0]); if (Number.isInteger(x) && x > mx) mx = x; });
      put(c.stt, rows.map((r, i) => mx + i + 1));
    }
    SpreadsheetApp.flush();

    props.setProperty(bk, String(Date.now()));
    prune_(props);
    return out_({ ok: true, n: n, from: start });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err).slice(0, 80) });
  } finally {
    lock.releaseLock();
  }
}

// Mở link Web App bằng trình duyệt để kiểm tra máy chủ còn chạy
function doGet() { return out_({ ok: true, app: "PFG Barcode → Google Sheets" }); }

function clean_(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, "").trim().slice(0, max);
}
// Chống chèn công thức (ô bắt đầu bằng = + - @)
function safeText_(v) { return /^[=+\-@]/.test(v) ? "'" + v : v; }
function prune_(props) {
  const all = props.getProperties(), old = Date.now() - KEEP_DAYS * 86400000;
  Object.keys(all).forEach(k => { if (k.indexOf("b_") === 0 && Number(all[k]) < old) props.deleteProperty(k); });
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
