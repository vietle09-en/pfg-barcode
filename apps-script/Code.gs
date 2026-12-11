// =====================================================================
//  PFG Barcode → Google Sheets "PFG barcode_output"   (v1.8: biểu mẫu mới Nhập kho / Kiểm kê / Dời kính)
//  Dán file này vào Apps Script (Tiện ích mở rộng → Apps Script), chạy hàm caiDat() 1 lần,
//  rồi triển khai Web App. Xem HUONG_DAN_GOOGLE_SHEETS.md.
// =====================================================================

// ID file Google Sheet nhận dữ liệu (lấy từ link .../spreadsheets/d/<ID>/edit)
const SHEET_ID = "1atERS0Dg4I7QheLoM-1liw_WsBSabOsyTh1ndLXWLEI";

// ---------- Quản lý tài khoản (v1.7) ----------
// Tab "Người dùng": Tài khoản | Họ tên | Trạng thái | Mã PIN | Lần đăng nhập cuối | Ghi chú
// - "Lần đăng nhập cuối": ghi khi đăng nhập và mỗi lần mở app có mạng (v1.7.1).
// - Chỉ tài khoản có Trạng thái = "Hoạt động" và có Mã PIN mới đăng nhập / gửi dữ liệu được.
// - Mã PIN: 4–30 ký tự chữ/số, không khoảng trắng, PHÂN BIỆT hoa/thường (v1.7.1).
// - Đăng nhập 1 lần dùng mãi. Admin đổi Mã PIN, đổi sang "Khoá" hoặc xoá dòng thì máy đó bị đăng xuất
//   ở lần có mạng kế tiếp, và mọi lần gửi dữ liệu bị chặn ngay.
// - Tên tài khoản không phân biệt chữ hoa/thường.
// true = bắt đăng nhập. false = TẠM TẮT (nhận dữ liệu không cần đăng nhập). Phải khớp LOGIN trong config.js.
const REQUIRE_LOGIN = true;
const USER_TAB = "Người dùng";
const UCOL = { acc: 1, name: 2, status: 3, pin: 4, last: 5, note: 6 };
const ACTIVE = "Hoạt động", LOCKED = "Khoá";
const PIN_TRIES = 5;         // sai PIN 5 lần thì tạm khoá tài khoản 15 phút
const PIN_LOCK_MIN = 15;
const NEVER = 4102444800000; // phiên không hết hạn theo thời gian (01/01/2100)

// ---------- Dữ liệu quét ----------
// App CHỈ ghi vào các cột "Dữ liệu quét". Các cột khác (Khoang, Mã hàng, Tên hàng, Năm/Tháng nhập,
// Tháng/Ngày/Ca SX, Ghi chú, mk, mv) KHÔNG bị đụng tới: để trống cho công thức hoặc thủ kho điền.
// Người quét = Họ tên trong tab "Người dùng" của tài khoản đang đăng nhập (không tin tên do máy gửi lên).
// Biểu mẫu Cụ sửa ngày 11/12/2026 (v1.8): tiêu đề ở DÒNG 1, dữ liệu từ dòng 2. Số cột đánh từ 1 (A=1, B=2…).
// cols = dữ liệu quét; phanloai = máy chủ tự điền từ mã vạch + tab "Danh mục" + RecordTime.
const TABS = {
  // Nhập kho: Mã hàng | Tên hàng | Barcode | Quantity | RecordTime | Vị trí mới | Người quét | Khoang | Năm nhập | Tháng nhập | Tháng SX | Ngày SX | Ca SX | Ngày quét
  NHAP:    { name: "Nhập kho", key: 3, cols: { ma: 3, sl: 4, tg: 5, pl: 6, nguoi: 7 },
             phanloai: { mahang: 1, tenhang: 2, khoang: 8, namNhap: 9, thangNhap: 10, thangSX: 11, ngaySX: 12, caSX: 13, ngayQuet: 14 } },
  // Kiểm kê: Mã hàng | Tên hàng | Barcode | Quantity | RecordTime | Khoang | Vị trí mới | Người quét | Ghi chú | Ngày quét  (Ghi chú để trống cho thủ kho)
  KIEMKE:  { name: "Kiểm kê",  key: 3, cols: { ma: 3, sl: 4, tg: 5, pl: 7, nguoi: 8 },
             phanloai: { mahang: 1, tenhang: 2, khoang: 6, ngayQuet: 10 } },
  // Dời kính: Mã hàng | Tên hàng | Barcode | Quantity | RecordTime | Người quét | Vị trí mới | Khoang | Ngày quét
  DOIKINH: { name: "Dời kính", key: 3, cols: { ma: 3, sl: 4, tg: 5, nguoi: 6, pl: 7 },
             phanloai: { mahang: 1, tenhang: 2, khoang: 8, ngayQuet: 9 } },
  // Xuất kho (không đổi): STT | Barcode | Quantity | RecordTime | mk | mv
  XUAT:    { name: "Xuất kho", key: 2, cols: { stt: 1, ma: 2, sl: 3, tg: 4 }, timeFmt: "d/m/yyyy hh:mm:ss" },
};
const DATE_FMT = "d/m/yyyy";
const MAX_ROWS = 500;
// Tab danh mục quy cách: cột A = Mã đầu mã vạch (6 số: loại kính + chiều dày 2 số + STT 3 số), E = Mã hàng, F = Tên hàng
const CATALOG_TAB = "Danh mục";
const TZ = "Asia/Ho_Chi_Minh";
const NO_CATALOG = "Chưa có danh mục", BAD_CODE = "Mã sai cấu trúc";
const KEEP_DAYS = 30;
const TIME_FMT = "d/m/yyyy H:mm:ss";

// =====================================================================
//  Chạy 1 lần trong trình soạn Apps Script (chọn caiDat → ▶ Chạy): tạo tab Người dùng + khoá bí mật
// =====================================================================
function caiDat() {
  secret_();
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(USER_TAB);
  if (!sh) {
    sh = ss.insertSheet(USER_TAB);
    sh.getRange(1, 1, 1, 6).setValues([["Tài khoản", "Họ tên", "Trạng thái", "Mã PIN", "Lần đăng nhập cuối", "Ghi chú"]]).setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  const n = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, UCOL.status, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([ACTIVE, LOCKED], true).build());
  sh.getRange(2, UCOL.pin, n, 1).setNumberFormat("@");          // giữ số 0 đầu của PIN
  sh.getRange(2, UCOL.last, n, 1).setNumberFormat(TIME_FMT);
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e && e.postData && e.postData.contents); } catch (err) { return out_({ ok: false, error: "dữ liệu lỗi" }); }
  if (!req || typeof req !== "object") return out_({ ok: false, error: "dữ liệu lỗi" });
  try {
    if (req.action === "login") return out_(login_(req));
    if (req.action === "me") return out_(me_(req));
    if (req.action === "sheet") return out_(sheet_(req));
    return out_({ ok: false, error: "lệnh không hỗ trợ" });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err).slice(0, 80) });
  }
}
// Mở link Web App bằng trình duyệt để kiểm tra máy chủ còn chạy
function doGet() { return out_({ ok: true, app: "PFG Barcode → Google Sheets" }); }

// ---------- Đăng nhập ----------
function login_(req) {
  const acc = normAcc_(req.account), pin = String(req.pin == null ? "" : req.pin).trim();
  if (!acc || !/^\S{4,30}$/.test(pin)) return { ok: false, error: "nhập tài khoản và mật khẩu (4–30 ký tự, không khoảng trắng)" };
  const cache = CacheService.getScriptCache(), fk = "pinfail_" + acc;
  const fails = Number(cache.get(fk) || 0);
  if (fails >= PIN_TRIES) return { ok: false, error: "sai PIN quá " + PIN_TRIES + " lần — thử lại sau " + PIN_LOCK_MIN + " phút hoặc báo quản lý" };
  const u = findUser_(acc);
  if (!u) return { ok: false, error: "tài khoản không có trong danh sách — báo quản lý" };
  if (!u.active) return { ok: false, error: "tài khoản đang bị khoá — báo quản lý" };
  if (!u.pin) return { ok: false, error: "tài khoản chưa có mã PIN — báo quản lý" };
  if (!same_(sign_("pin|" + pin), sign_("pin|" + u.pin))) {
    cache.put(fk, String(fails + 1), PIN_LOCK_MIN * 60);
    const left = PIN_TRIES - fails - 1;
    return { ok: false, error: left > 0 ? "mã PIN không đúng (còn " + left + " lần)" : "sai PIN quá " + PIN_TRIES + " lần — thử lại sau " + PIN_LOCK_MIN + " phút" };
  }
  cache.remove(fk);
  touch_(u);
  return session_(u);
}

// Mở app có mạng: kiểm tra tài khoản còn quyền (PIN chưa đổi, chưa bị khoá/xoá), cập nhật họ tên
function me_(req) {
  const u = checkSession_(req.session);
  if (u.error) return { ok: false, auth: true, error: u.error };
  touch_(u);   // đăng nhập 1 lần dùng mãi -> ghi lại mỗi lần mở app có mạng để admin biết ai còn dùng
  return session_(u);
}
// Ghi "Lần đăng nhập cuối" (giờ máy chủ). Lỗi ghi không được làm hỏng đăng nhập.
function touch_(u) { try { u.sheet.getRange(u.row, UCOL.last).setValue(new Date()); } catch (err) {} }

// Phiên = tài khoản + dấu của PIN hiện tại (ký HMAC). Admin đổi PIN là phiên cũ hết hiệu lực.
function pinTag_(u) { return sign_("tag|" + u.acc + "|" + u.pin).slice(0, 16); }
function session_(u) {
  const payload = u.acc + "|" + pinTag_(u);
  const tok = Utilities.base64EncodeWebSafe(Utilities.newBlob(payload).getBytes()) + "." + sign_("ses|" + payload);
  return { ok: true, account: u.acc, name: u.name, session: tok, exp: NEVER };
}
function checkSession_(tok) {
  if (typeof tok !== "string" || tok.length > 600 || tok.indexOf(".") < 0) return { error: "chưa đăng nhập" };
  const parts = tok.split(".");
  let payload = "";
  try { payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString(); } catch (err) { return { error: "phiên đăng nhập lỗi" }; }
  if (!same_(parts[1], sign_("ses|" + payload))) return { error: "phiên đăng nhập không hợp lệ" };
  const i = payload.lastIndexOf("|"), acc = payload.slice(0, i), tag = payload.slice(i + 1);
  const u = findUser_(acc);
  if (!u) return { error: "tài khoản đã bị xoá — báo quản lý" };
  if (!u.active) return { error: "tài khoản đang bị khoá — báo quản lý" };
  if (!u.pin || !same_(tag, pinTag_(u))) return { error: "mã PIN đã được đổi — đăng nhập lại" };
  return u;
}

function findUser_(acc) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(USER_TAB);
  if (!sh) throw new Error("chưa có tab " + USER_TAB + " — chạy caiDat()");
  const last = sh.getLastRow();
  if (last < 2) return null;
  const vals = sh.getRange(2, 1, last - 1, UCOL.pin).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (normAcc_(vals[i][UCOL.acc - 1]) === acc) {
      return { acc: acc, name: clean_(vals[i][UCOL.name - 1], 50) || acc, active: norm_(vals[i][UCOL.status - 1]) === norm_(ACTIVE),
               pin: String(vals[i][UCOL.pin - 1]).trim().replace(/^'/, ""), row: i + 2, sheet: sh };
    }
  }
  return null;
}

// ---------- Ghi dữ liệu quét ----------
function sheet_(req) {
  const u = checkSession_(req.session);
  if (u.error && REQUIRE_LOGIN) return { ok: false, auth: true, error: u.error };
  const tab = TABS[req.loai];
  if (!tab) return { ok: false, error: "nghiệp vụ lạ" };
  const batch = String(req.batch || "");
  if (!/^[A-Za-z0-9-]{8,40}$/.test(batch)) return { ok: false, error: "mã lô lạ" };
  if (!Array.isArray(req.rows) || !req.rows.length) return { ok: false, error: "không có dòng" };
  if (req.rows.length > MAX_ROWS) return { ok: false, error: "quá " + MAX_ROWS + " dòng/lần" };

  const acc = u.error ? "" : safeText_(u.name);   // có đăng nhập hợp lệ: tên theo tài khoản
  const rows = [];
  for (let i = 0; i < req.rows.length; i++) {
    const r = req.rows[i] || {};
    const ma = clean_(r.ma, 128), sl = Number(r.sl), tg = new Date(r.tg);
    if (!ma) return { ok: false, error: "dòng " + (i + 1) + ": thiếu mã" };
    if (!isFinite(sl) || sl < 0 || sl > 1000000) return { ok: false, error: "dòng " + (i + 1) + ": số lượng lạ" };
    if (isNaN(tg.getTime())) return { ok: false, error: "dòng " + (i + 1) + ": thời gian lạ" };
    rows.push({ ma: safeText_(ma), sl: sl, tg: tg, pl: safeText_(clean_(r.pl, 60)), nguoi: acc || safeText_(clean_(r.nguoi, 50)) });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: "máy chủ bận, thử lại" };
  try {
    const props = PropertiesService.getScriptProperties();
    const bk = "b_" + batch;
    if (props.getProperty(bk)) return { ok: true, n: 0, again: true };   // lô này đã ghi rồi (gửi lại do mất mạng)

    const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(tab.name);
    if (!sh) return { ok: false, error: "không thấy tab " + tab.name };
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
    put(c.ma, rows.map(r => r.ma), "@");
    put(c.sl, rows.map(r => r.sl));
    put(c.tg, rows.map(r => r.tg), tab.timeFmt || TIME_FMT);
    if (c.pl) put(c.pl, rows.map(r => r.pl), "@");
    if (c.nguoi) put(c.nguoi, rows.map(r => r.nguoi), "@");
    if (c.stt) {
      const sttVals = last ? sh.getRange(1, c.stt, last, 1).getValues() : [];
      let mx = 0; sttVals.forEach(v => { const x = Number(v[0]); if (Number.isInteger(x) && x > mx) mx = x; });
      put(c.stt, rows.map((r, i) => mx + i + 1));
    }
    if (tab.phanloai) {
      const p = tab.phanloai, cat = catalog_(), info = rows.map(r => classify_(r, cat));
      // Mỗi tab chỉ ghi các cột phân loại có trong mẫu của nó (Ca SX là số, còn lại dạng chữ giữ số 0 đầu)
      // Ca SX là số, Ngày quét là ngày thật (lọc/nhóm theo ngày được), còn lại dạng chữ giữ số 0 đầu
      Object.keys(p).forEach(k => put(p[k], info.map(x => x[k]), k === "caSX" ? null : k === "ngayQuet" ? DATE_FMT : "@"));
    }
    SpreadsheetApp.flush();
    props.setProperty(bk, String(Date.now()));
    prune_(props);
    return { ok: true, n: n, from: start };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Tiện ích ----------
function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty("SECRET");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty("SECRET", s); }
  return s;
}
function sign_(v) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(v, secret_())); }
function same_(a, b) {   // so sánh không lộ thời gian
  a = String(a || ""); b = String(b || "");
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function normAcc_(v) {   // tài khoản: không phân biệt hoa/thường, bỏ khoảng trắng
  const a = String(v == null ? "" : v).trim().toLowerCase();
  return /^[a-z0-9._-]{2,40}$/.test(a) ? a : "";
}
function norm_(v) { return String(v == null ? "" : v).normalize("NFC").trim().toLowerCase(); }
function clean_(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, "").trim().slice(0, max);
}
function safeText_(v) { return /^[=+\-@]/.test(v) ? "'" + v : v; }
// ---------- Phân loại theo quy định mã sản phẩm ----------
// Mã vạch 16 số (có thể thêm 1 chữ cái cuối, VD "B"): VD 1040400712263093
//   1 | 04 | 040 | 07 | 12 | 26 | 3 | 093
//   loại kính (1 trắng, 2 siêu trắng) | chiều dày | STT quy cách | ngày | tháng | năm SX | ca SX | kiện thứ
function parseCode_(code) {
  const m = /^([12])(\d{2})(\d{3})(\d{2})(\d{2})(\d{2})(\d)(\d{3})[A-Z]?$/.exec(String(code).replace(/^'/, ""));
  if (!m) return null;
  const dd = Number(m[4]), mm = Number(m[5]);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
  return { key: m[1] + m[2] + m[3], dd: m[4], mm: m[5], yy: m[6], ca: Number(m[7]) };
}
function catalog_() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(CATALOG_TAB);
  const map = {};
  if (!sh || sh.getLastRow() < 2) return map;
  sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach(v => {
    const k = String(v[0]).trim();
    if (/^[12]\d{5}$/.test(k) && !map[k]) map[k] = { ma: clean_(v[4], 30), ten: clean_(v[5], 120) };
  });
  return map;
}
function classify_(r, cat) {
  const pl = String(r.pl || "").replace(/^'/, "");
  const out = {
    khoang: /^[A-Za-z]/.test(pl) ? pl.charAt(0).toUpperCase() : "",
    namNhap: Utilities.formatDate(r.tg, TZ, "yyyy"),
    // Ngày quét = ngày của RecordTime theo giờ Việt Nam (chỉ ngày, 0 giờ)
    ngayQuet: Utilities.parseDate(Utilities.formatDate(r.tg, TZ, "yyyy-MM-dd"), TZ, "yyyy-MM-dd"),
    thangNhap: Utilities.formatDate(r.tg, TZ, "MMyy"),
    mahang: "", tenhang: "", thangSX: "", ngaySX: "", caSX: "",
  };
  const c = parseCode_(r.ma);
  if (!c) { out.mahang = BAD_CODE; return out; }
  const hit = cat[c.key];
  out.mahang = hit ? hit.ma : NO_CATALOG;
  out.tenhang = hit ? safeText_(hit.ten) : "";
  out.thangSX = c.mm + c.yy;
  out.ngaySX = c.dd + c.mm + c.yy;
  out.caSX = c.ca;
  return out;
}

function prune_(props) {
  const all = props.getProperties(), old = Date.now() - KEEP_DAYS * 86400000;
  Object.keys(all).forEach(k => { if (k.indexOf("b_") === 0 && Number(all[k]) < old) props.deleteProperty(k); });
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
