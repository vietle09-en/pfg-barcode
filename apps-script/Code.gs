// =====================================================================
//  PFG Barcode → Google Sheets "PFG barcode_output"   (v1.6: phân loại Nhập kho)
//  Dán file này vào Apps Script (Tiện ích mở rộng → Apps Script), chạy hàm caiDat() 1 lần,
//  rồi triển khai Web App. Xem HUONG_DAN_GOOGLE_SHEETS.md.
// =====================================================================

// ID file Google Sheet nhận dữ liệu (lấy từ link .../spreadsheets/d/<ID>/edit)
const SHEET_ID = "1atERS0Dg4I7QheLoM-1liw_WsBSabOsyTh1ndLXWLEI";

// ---------- Quản lý tài khoản ----------
// Tab "Người dùng": Email | Họ tên | Trạng thái | Ghi chú | Lần đăng nhập cuối
// Chỉ email có Trạng thái = "Hoạt động" mới đăng nhập / gửi dữ liệu được. Đổi sang "Khoá" là chặn ngay
// (máy đang dùng bị đăng xuất ở lần có mạng kế tiếp).
// false = TẠM TẮT bắt đăng nhập: nhận dữ liệu không cần phiên, Người quét lấy theo tên trên máy.
// true = bắt đăng nhập (chỉ email Hoạt động mới gửi được). Phải khớp LOGIN trong config.js.
const REQUIRE_LOGIN = false;
const USER_TAB = "Người dùng";
const ACTIVE = "Hoạt động", LOCKED = "Khoá";
const SESSION_DAYS = 7;      // đăng nhập 1 lần dùng được 7 ngày, tự gia hạn mỗi lần mở app có mạng
const OTP_MINUTES = 10;      // mã email có hiệu lực 10 phút
const OTP_TRIES = 5;         // nhập sai 5 lần thì huỷ mã
const OTP_PER_HOUR = 5;      // mỗi email tối đa 5 mã / giờ

// ---------- Dữ liệu quét ----------
// App CHỈ ghi vào các cột "Dữ liệu quét". Các cột khác (Khoang, Mã hàng, Tên hàng, Năm/Tháng nhập,
// Tháng/Ngày/Ca SX, Ghi chú, mk, mv) KHÔNG bị đụng tới: để trống cho công thức hoặc thủ kho điền.
// Người quét = Họ tên trong tab "Người dùng" của tài khoản đang đăng nhập (không tin tên do máy gửi lên).
const TABS = {
  NHAP:    { name: "Nhập kho", key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 },
             // Phân loại (v1.6): máy chủ tự điền từ mã vạch + tab "Danh mục"
             phanloai: { khoang: 1, mahang: 3, tenhang: 4, namNhap: 9, thangNhap: 10, thangSX: 11, ngaySX: 12, caSX: 13 } },
  KIEMKE:  { name: "Kiểm kê",  key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 } },
  DOIKINH: { name: "Dời kính", key: 5, cols: { pl: 2, ma: 5, sl: 6, tg: 7, nguoi: 8 } },
  XUAT:    { name: "Xuất kho", key: 2, cols: { stt: 1, ma: 2, sl: 3, tg: 4 }, timeFmt: "d/m/yyyy hh:mm:ss" },   // giữ nguyên mẫu: không có tên, giờ 2 chữ số như mẫu
};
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
    sh.getRange(1, 1, 1, 5).setValues([["Email", "Họ tên", "Trạng thái", "Ghi chú", "Lần đăng nhập cuối"]]).setFontWeight("bold");
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 260); sh.setColumnWidth(2, 180); sh.setColumnWidth(5, 160);
  }
  const rule = SpreadsheetApp.newDataValidation().requireValueInList([ACTIVE, LOCKED], true).build();
  sh.getRange(2, 3, Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
  sh.getRange(2, 5, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat(TIME_FMT);
  MailApp.getRemainingDailyQuota();   // để Google hỏi cấp quyền gửi email ngay lúc cài đặt
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e && e.postData && e.postData.contents); } catch (err) { return out_({ ok: false, error: "dữ liệu lỗi" }); }
  if (!req || typeof req !== "object") return out_({ ok: false, error: "dữ liệu lỗi" });
  try {
    if (req.action === "otp") return out_(otp_(req));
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
function otp_(req) {
  const email = normEmail_(req.email);
  if (!email) return { ok: false, error: "email không hợp lệ" };
  const u = findUser_(email);
  if (!u) return { ok: false, error: "email chưa được cấp quyền — báo quản lý" };
  if (!u.active) return { ok: false, error: "tài khoản đang bị khoá — báo quản lý" };
  const cache = CacheService.getScriptCache();
  if (cache.get("otpwait_" + email)) return { ok: false, error: "vừa gửi mã, chờ 1 phút rồi gửi lại" };
  const n = Number(cache.get("otpn_" + email) || 0);
  if (n >= OTP_PER_HOUR) return { ok: false, error: "gửi mã quá nhiều lần, thử lại sau 1 giờ" };
  if (MailApp.getRemainingDailyQuota() < 1) return { ok: false, error: "hết lượt gửi email hôm nay — báo quản lý" };

  const code = String(parseInt(Utilities.getUuid().replace(/-/g, "").slice(0, 12), 16) % 1000000).padStart(6, "0");
  cache.put("otp_" + email, JSON.stringify({ h: sign_("otp|" + email + "|" + code), n: 0, exp: Date.now() + OTP_MINUTES * 60000 }), OTP_MINUTES * 60);
  cache.put("otpwait_" + email, "1", 60);
  cache.put("otpn_" + email, String(n + 1), 3600);
  MailApp.sendEmail({
    to: email,
    subject: "Mã đăng nhập PFG Barcode: " + code,
    body: "Mã đăng nhập PFG Barcode của bạn: " + code + "\n\nMã có hiệu lực " + OTP_MINUTES + " phút. Không đưa mã này cho người khác.\nNếu bạn không yêu cầu mã, hãy bỏ qua email này.",
  });
  return { ok: true };
}

function login_(req) {
  const email = normEmail_(req.email), code = String(req.code || "").trim();
  if (!email || !/^\d{6}$/.test(code)) return { ok: false, error: "email hoặc mã không hợp lệ" };
  const cache = CacheService.getScriptCache(), key = "otp_" + email;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: "máy chủ bận, thử lại" };
  try {
    let st = null; try { st = JSON.parse(cache.get(key)); } catch (err) {}
    if (!st || !st.exp || st.exp < Date.now()) return { ok: false, error: "mã đã hết hạn — bấm Gửi lại mã" };
    if (!same_(st.h, sign_("otp|" + email + "|" + code))) {
      st.n = (st.n || 0) + 1;
      if (st.n >= OTP_TRIES) { cache.remove(key); return { ok: false, error: "nhập sai quá " + OTP_TRIES + " lần — bấm Gửi lại mã" }; }
      cache.put(key, JSON.stringify(st), Math.max(1, Math.ceil((st.exp - Date.now()) / 1000)));
      return { ok: false, error: "mã không đúng (còn " + (OTP_TRIES - st.n) + " lần)" };
    }
    cache.remove(key);
  } finally { lock.releaseLock(); }
  const u = findUser_(email);
  if (!u || !u.active) return { ok: false, auth: true, error: "tài khoản không còn quyền — báo quản lý" };
  u.sheet.getRange(u.row, 5).setValue(new Date());
  return session_(u);
}

// Mở app có mạng: kiểm tra tài khoản còn quyền + gia hạn phiên
function me_(req) {
  const u = checkSession_(req.session);
  if (u.error) return { ok: false, auth: true, error: u.error };
  return session_(u);
}

function session_(u) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = u.email + "|" + exp;
  const tok = Utilities.base64EncodeWebSafe(Utilities.newBlob(payload).getBytes()) + "." + sign_("ses|" + payload);
  return { ok: true, email: u.email, name: u.name, session: tok, exp: exp };
}
function checkSession_(tok) {
  if (typeof tok !== "string" || tok.length > 600 || tok.indexOf(".") < 0) return { error: "chưa đăng nhập" };
  const parts = tok.split(".");
  let payload = "";
  try { payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString(); } catch (err) { return { error: "phiên đăng nhập lỗi" }; }
  if (!same_(parts[1], sign_("ses|" + payload))) return { error: "phiên đăng nhập không hợp lệ" };
  const i = payload.lastIndexOf("|"), email = payload.slice(0, i), exp = Number(payload.slice(i + 1));
  if (!(exp > Date.now())) return { error: "phiên đăng nhập hết hạn — đăng nhập lại" };
  const u = findUser_(email);
  if (!u) return { error: "tài khoản đã bị xoá — báo quản lý" };
  if (!u.active) return { error: "tài khoản đang bị khoá — báo quản lý" };
  return u;
}

function findUser_(email) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(USER_TAB);
  if (!sh) throw new Error("chưa có tab " + USER_TAB + " — chạy caiDat()");
  const last = sh.getLastRow();
  if (last < 2) return null;
  const vals = sh.getRange(2, 1, last - 1, 3).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (normEmail_(vals[i][0]) === email) {
      return { email: email, name: clean_(vals[i][1], 50) || email, active: norm_(vals[i][2]) === norm_(ACTIVE), row: i + 2, sheet: sh };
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
      put(p.khoang, info.map(x => x.khoang), "@");
      put(p.mahang, info.map(x => x.mahang), "@");
      put(p.tenhang, info.map(x => x.tenhang), "@");
      put(p.namNhap, info.map(x => x.namNhap), "@");
      put(p.thangNhap, info.map(x => x.thangNhap), "@");
      put(p.thangSX, info.map(x => x.thangSX), "@");
      put(p.ngaySX, info.map(x => x.ngaySX), "@");
      put(p.caSX, info.map(x => x.caSX));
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
function normEmail_(v) {
  const e = String(v == null ? "" : v).trim().toLowerCase();
  return e.length <= 100 && /^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(e) ? e : "";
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
