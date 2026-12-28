"use strict";
// ---------- Chống bị nhúng vào trang lạ (clickjacking) ----------
if (window.top !== window.self){
  document.documentElement.classList.add("framed");
  try{ window.top.location = window.self.location.href; }catch(e){}
  throw new Error("PFG Barcode không chạy khi bị nhúng vào trang khác");
}
const IS_DEV = ["localhost","127.0.0.1"].includes(location.hostname);   // chỉ máy kiểm thử mới mở hàm test
const CFG = window.PFG_CONFIG || {};
const DEFAULT_TOKEN = "doi-mat-khau-nay";
// Chỉ gửi dữ liệu tới đúng máy chủ Google Apps Script (chống cấu hình nhầm gửi dữ liệu ra ngoài)
const API_OK = typeof CFG.API_URL==="string" && (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(CFG.API_URL) || (IS_DEV && CFG.API_URL.startsWith(location.origin+"/")));
const TOKEN_OK = typeof CFG.TOKEN==="string" && CFG.TOKEN.length>=12 && CFG.TOKEN!==DEFAULT_TOKEN;
const API_URL = API_OK && TOKEN_OK ? CFG.API_URL : "";
const API_PROBLEM = !CFG.API_URL ? "" : !API_OK ? "API_URL không hợp lệ" : !TOKEN_OK ? "TOKEN còn mặc định hoặc quá ngắn (cần ≥ 12 ký tự)" : "";
// Gửi Google Sheets bằng nút chia sẻ (v1.4, Cụ chốt 09/12/2026) — cấu hình riêng, KHÔNG bật khoá trùng máy chủ (API_URL)
const SHEETS_OK = typeof CFG.SHEETS_URL==="string" && (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(CFG.SHEETS_URL) || (IS_DEV && CFG.SHEETS_URL.startsWith(location.origin+"/")));
const SHEETS_URL = SHEETS_OK ? CFG.SHEETS_URL : "";
const SHEETS_PROBLEM = !CFG.SHEETS_URL ? "" : !SHEETS_OK ? "SHEETS_URL không hợp lệ" : "";
// Đăng nhập Tài khoản + PIN (v1.7): bật khi có SHEETS_URL và LOGIN !== false. Quản lý ở tab "Người dùng".
// Lưu ý: app là trang tĩnh nên chặn trên máy chỉ là lớp ngoài; chặn thật nằm ở máy chủ (mọi lần gửi đều kiểm tra phiên).
// LOGIN:false trong config.js = TẠM TẮT bắt đăng nhập (vẫn gửi Google Sheets được). Bật lại: LOGIN:true.
const AUTH_ON = !!SHEETS_URL && CFG.LOGIN !== false;
const K_AUTH = "pfg_auth_v2";   // v2: tài khoản + PIN (phiên email v1 bỏ)

// ---------- Làm sạch dữ liệu nhập ----------
// Bỏ ký tự điều khiển & ký tự đảo chiều chữ (dùng để giả mạo hiển thị), cắt độ dài tối đa
const LIM = {code:128, note:120, pl:60, name:50, qty:1000000};
function clean(v, max){
  return String(v ?? "").replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").trim().slice(0, max);
}
const LOAI = {NHAP:"Nhập kho", XUAT:"Xuất kho", KIEMKE:"Kiểm kê", DOIKINH:"Dời kính"};
const K_REC = "pfg_records_v1", K_LOG = "pfg_log_v1", K_SET = "pfg_settings_v1";
const $ = id => document.getElementById(id);

// ---------- Lưu trữ trên máy ----------
const store = {
  get(k, d){ try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch(e){ return d; } },
  // Trả về true nếu lưu được; false nếu bộ nhớ máy đầy / bị chặn
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ console.warn(e); return false; } }
};
let records = store.get(K_REC, []);
if (!Array.isArray(records)) records = [];
const recOK = r => r && typeof r==="object" && typeof r.ma==="string" && typeof r.id==="string";
records = records.filter(recOK);
// Nhật ký quét (v1.9.1): mỗi lần quét chỉ ghi thêm vào đoạn ngắn này, không ghi lại cả danh sách -> danh sách dài không làm chậm.
// Đủ LOG_MAX dòng, dừng quét hoặc rời màn quét thì gộp vào danh sách chính. Mở app: ghép lại, bỏ dòng trùng id.
const LOG_MAX = 40;
let recLog = store.get(K_LOG, []);
recLog = Array.isArray(recLog) ? recLog.filter(recOK) : [];
if (recLog.length){ const ids=new Set(records.map(r=>r.id)); records.push(...recLog.filter(r=>!ids.has(r.id))); }
let settings = store.get(K_SET, null);
if (!settings || typeof settings!=="object") settings = {name:"", kho:(CFG.KHO||[])[0]||"", fast:false};
// Không còn chọn kho trong Cài đặt: luôn dùng kho mặc định trong config.js (cột Kho trong Excel giữ nguyên)
if (!settings.kho) settings.kho = (CFG.KHO||[])[0]||"";
let auth = store.get(K_AUTH, null);
if (!auth || typeof auth!=="object" || typeof auth.session!=="string" || typeof auth.account!=="string" || typeof auth.exp!=="number") auth = null;
const authValid = () => !!auth && auth.exp > Date.now();
const needLogin = () => AUTH_ON && !authValid();
// Tên người quét lấy theo tài khoản (tab "Người dùng"), không tự gõ
if (AUTH_ON && auth && auth.name) settings.name = auth.name;
const saveRecords = () => {
  const ok = store.set(K_REC, records);
  if (!ok){ toast("⛔ Bộ nhớ máy đầy — chưa lưu được. Hãy bấm nút chia sẻ (góc trên màn Danh sách) rồi xoá bớt danh sách.", 5000); }
  else if (recLog.length){ recLog=[]; try{ localStorage.removeItem(K_LOG); }catch(e){} }   // danh sách chính đã có đủ -> bỏ nhật ký
  return ok;
};
// Lưu 1 dòng vừa quét (đã nằm trong records)
function saveNew(r){
  recLog.push(r);
  if (recLog.length<LOG_MAX && store.set(K_LOG, recLog)) return true;
  if (saveRecords()) return true;
  recLog.pop(); return false;
}
// ---------- Lịch sử khoá trên máy (vẫn giữ sau khi xoá danh sách) ----------
// Cụ chốt 08/12/2026 21:23: Nhập kho, Xuất kho, Kiểm kê KHÔNG còn khoá vĩnh viễn.
// Trùng = mã đang có trong danh sách trên máy của nghiệp vụ đó. Gửi rồi xoá danh sách -> quét lại coi là mã mới.
// (Lịch sử cũ vẫn để nguyên trong máy nhưng không dùng để chặn nữa.)
const K_HIST = "pfg_hist_v1", HIST_LOAI = ["NHAP","XUAT","KIEMKE"];
let hist = store.get(K_HIST, null);
if (!hist || typeof hist!=="object") hist = {};
HIST_LOAI.forEach(k=>{ if(!Array.isArray(hist[k])) hist[k]=[]; });
const saveHist = () => store.set(K_HIST, hist);
function histAdd(lo, codes){ if (!HIST_LOAI.includes(lo)) return; const st=new Set(hist[lo]); codes.forEach(c=>st.add(c)); hist[lo]=[...st]; saveHist(); }
function histDel(lo, code){ hist[lo]=hist[lo].filter(c=>c!==code); saveHist(); }
// Đợt kiểm kê do máy chủ quyết định (chưa nối máy chủ: đợt kết thúc khi xoá danh sách Kiểm kê)
const curDot = () => API_URL ? (settings.dot||"") : "";
function setDot(d){
  if (typeof d!=="string" || !d || d===settings.dot) return;
  settings.dot=d; store.set(K_SET, settings);
  hist.KIEMKE=[]; saveHist(); rebuildIdx();
}
// Mở khoá 1 lần (sau khi quản lý mở khoá hàng trả về)
const allowOnce = {NHAP:new Set(), XUAT:new Set(), KIEMKE:new Set(), DOIKINH:new Set()};

// ID ngẫu nhiên an toàn (crypto) để chống trùng khi gửi lại
const uid = () => { const a=new Uint32Array(2); crypto.getRandomValues(a); return Date.now().toString(36)+"-"+a[0].toString(36)+a[1].toString(36); };

// ---------- Tiện ích giao diện ----------
let toastT;
function toast(msg, ms=2200){ const t=$("toast"); t.textContent=msg; t.style.display="block"; clearTimeout(toastT); toastT=setTimeout(()=>t.style.display="none", ms); }
function fmtTime(iso){ const d=new Date(iso); return d.toLocaleString("vi-VN",{hour:"2-digit",minute:"2-digit",second:"2-digit",day:"2-digit",month:"2-digit"}); }
let audioCtx;
function unlockAudio(){   // iPhone chỉ cho phát âm thanh sau khi người dùng chạm màn hình
  try{ audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)(); if (audioCtx.state==="suspended") audioCtx.resume(); }catch(e){}
}
function beep(){
  try{
    unlockAudio();
    const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.frequency.value=1800; g.gain.value=0.15; o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime+0.12);
  }catch(e){}
  haptic(150);
  okFlash();
}
// Rung: Android dùng navigator.vibrate. iPhone (Safari) KHÔNG hỗ trợ vibrate -> thử cách bật/tắt công tắc
// <input type="checkbox" switch> (iOS 18+ phát rung nhẹ). Không đảm bảo trên mọi đời iPhone.
let hapticLbl=null;
function haptic(ms){
  try{
    if (navigator.vibrate && navigator.vibrate(ms)) return;
    if (!hapticLbl){
      const id="pfgHaptic", cb=document.createElement("input");
      cb.type="checkbox"; cb.id=id; cb.setAttribute("switch",""); cb.tabIndex=-1; cb.className="s-haptic"; cb.setAttribute("aria-hidden","true");
      hapticLbl=document.createElement("label"); hapticLbl.htmlFor=id; hapticLbl.className="s-haptic"; hapticLbl.setAttribute("aria-hidden","true");
      document.body.append(cb, hapticLbl);
    }
    hapticLbl.click();
  }catch(e){}
}
// Màn hình nháy xanh khi quét thành công
function okFlash(){ const f=$("okFlash"); if(!f) return; f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }

// Hộp thoại: ask(tiêu đề, nội dung, {yes:"Xác nhận", no:"Huỷ"}) -> Promise<true/false>. Truyền yes:null để chỉ có nút Đóng.
function ask(title, msg, o={}){
  return new Promise(res=>{
    $("dlgTitle").textContent=title; $("dlgMsg").textContent=msg||"";
    const y=$("dlgYes"), n=$("dlgNo");
    y.hidden = o.yes===null; y.textContent=o.yes||"Xác nhận"; n.textContent=o.yes===null?"Đóng":(o.no||"Huỷ");
    const done=v=>{ $("dlg").classList.remove("on"); y.onclick=n.onclick=null; res(v); };
    y.onclick=()=>done(true); n.onclick=()=>done(false);
    $("dlg").classList.add("on");
  });
}
function errBeep(){
  try{ unlockAudio(); const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type="square"; o.frequency.value=380; g.gain.value=0.12; o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime+0.35); }catch(e){}
  if (navigator.vibrate) navigator.vibrate([120,80,120]);
  else { haptic(0); setTimeout(()=>haptic(0), 200); }   // iPhone: rung 2 nhịp (không đảm bảo mọi đời máy)
}

// ---------- Chỉ mục chống trùng mã (theo từng nghiệp vụ) — tra cứu tức thì ----------
let codeIdx = {};
function rebuildIdx(){
  codeIdx={};
  HIST_LOAI.forEach(k=>{ codeIdx[k]=new Set(); });
  records.forEach(r=>{
    if (r.loai==="KIEMKE" && (r.dot||"")!==curDot()) return;   // kiểm kê đợt cũ không khoá đợt mới
    (codeIdx[r.loai] ||= new Set()).add(r.ma);
  });
}
// Dời kính: khoá theo CÙNG 1 người + CÙNG danh sách đang lưu trên máy (Cụ chốt 07/12/2026).
// Xoá danh sách thì quét lại được; không ghi vào lịch sử khoá vĩnh viễn.
const hasDoiKinh = ma => records.some(r=>r.loai==="DOIKINH" && r.ma===ma && r.nguoi===settings.name);
const hasCode = (lo, ma) => lo==="DOIKINH" ? hasDoiKinh(ma) : !(allowOnce[lo] && allowOnce[lo].has(ma)) && !!(codeIdx[lo] && codeIdx[lo].has(ma));
rebuildIdx();
function warnDup(code){
  const msg = loai==="DOIKINH" ? "Mã này đã được quét" : "Mã trùng lặp — đã có trong danh sách";
  errBeep(); toast(msg, 2000);
  $("lastCode").textContent=code;
  $("lastInfo").textContent="⚠︎ "+msg; $("lastInfo").classList.add("warnTxt");
  $("lastCard").classList.remove("dup","flash"); void $("lastCard").offsetWidth; $("lastCard").classList.add("dup");
  const can = !!API_URL && (loai==="NHAP" || loai==="XUAT");
  $("btnUnlock").hidden = !can; $("btnUnlock").dataset.ma = code;
}

// Mã không đúng quy định mã kính: báo lý do, KHÔNG ghi vào danh sách
function warnSaiMa(code, loi){
  errBeep(); toast("Không nhận: "+loi, 3000);
  $("lastCode").textContent=code.length>40 ? code.slice(0,40)+"…" : code;
  $("lastInfo").textContent="⚠︎ Không nhận: "+loi; $("lastInfo").classList.add("warnTxt");
  $("lastCard").classList.remove("dup","flash"); void $("lastCard").offsetWidth; $("lastCard").classList.add("dup");
  $("btnUnlock").hidden=true;
}

// ---------- Phân loại (Nhập kho, Xuất kho, Kiểm kê) ----------
const PL_LOAI = ["NHAP","KIEMKE","DOIKINH"];   // Xuất kho không nhập phân loại (Cụ chốt 07/12/2026)
const hasPL = () => PL_LOAI.includes(loai);
const curPL = () => hasPL() ? clean($("phanLoai").value, LIM.pl) : "";
// Nhập kho, Kiểm kê, Dời kính: phải điền "Nhập phân loại" mới được quét (Cụ chốt 08/12/2026)
const missingPL = () => hasPL() && !curPL();
function warnPL(){ errBeep(); toast("Nhập phân loại trước khi quét", 2500); $("plCard").classList.remove("dup"); void $("plCard").offsetWidth; $("plCard").classList.add("dup"); $("phanLoai").focus(); }

// ---------- Điều hướng ----------
let cur = "home", loai = null, listMode = "all";
function show(scr){
  if (needLogin()) scr = "login";
  document.querySelectorAll(".screen").forEach(s=>s.classList.toggle("on", s.id==="scr-"+scr));
  cur = scr;
  $("btnBack").classList.toggle("hide", scr==="home" || scr==="login");
  $("btnRight").classList.toggle("gone", scr==="list");
  $("btnRight").classList.toggle("hide", scr!=="home");
  if (scr==="login") renderLogin();
  $("btnTrash").classList.toggle("gone", scr!=="list");
  $("btnShareAll").classList.toggle("gone", scr!=="list");
  document.body.classList.toggle("list", scr==="list");
  $("title").textContent = scr==="home" ? "PFG Barcode" : scr==="set" ? "Cài đặt" : scr==="login" ? "Đăng nhập" : (LOAI[loai]||"");
  if (scr!=="scan") stopScan();
  resetXacNhan();
  lastHit={code:"",seen:0};   // đổi màn hình/nghiệp vụ thì quên mã vừa thấy
  if (scr==="list") renderList();
  if (scr==="scan"){ const pl=hasPL(); $("plCard").hidden=!pl; $("phanLoai").value = pl ? ((settings.pl||{})[loai]||"") : ""; }
  if (scr==="home") renderBadges();
  refreshSync();
  if (scr==="set") renderSettings();
}
$("btnBack").onclick = () => { if (cur==="list") show("scan"); else show("home"); };
$("btnRight").onclick = () => show("set");
document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => {
  if (needLogin()){ show("login"); return; }
  if (!settings.name){ toast("Nhập họ tên người quét trước"); show("set"); return; }
  loai = b.dataset.go; show("scan"); updateLast();
  if (missingPL()){ toast("Nhập phân loại rồi bấm Quét", 2500); $("phanLoai").focus(); } else startScan();
});
$("btnList").onclick = () => show("list");

// ---------- Cài đặt ----------
function renderSettings(){
  $("setName").value = settings.name;
  $("camInfo").textContent = scanStats.cach ? ` · camera: ${scanStats.cach} ${scanStats.diem[scanStats.cach]} ms` : "";   // để tra cứu khi máy quét chậm
  // Có đăng nhập: họ tên theo tài khoản (quản lý sửa trên Sheet), không sửa trên máy
  $("setName").readOnly = AUTH_ON; $("btnSave").hidden = AUTH_ON; $("userCard").hidden = !AUTH_ON;
  $("setUser").textContent = auth ? auth.account : "";
  $("dotCard").hidden = !API_URL; $("dotNow").textContent = settings.dot || "(chưa nhận từ máy chủ)";
  $("setApi").textContent = SHEETS_URL ? "Nút chia sẻ ở màn Danh sách: chọn gửi file (Zalo…) hoặc gửi lên Google Sheets."
    : SHEETS_PROBLEM ? `⚠︎ Chưa gửi được Google Sheets: ${SHEETS_PROBLEM}. Hiện chỉ gửi file qua nút chia sẻ.`
    : API_URL ? "Đã cấu hình máy chủ Google Sheets." : "Gửi dữ liệu bằng file Excel qua nút chia sẻ ở màn Danh sách (chưa nối Google Sheets).";
}
$("btnSave").onclick = () => {
  const n=clean($("setName").value, LIM.name);
  if (!n){ toast("Chưa nhập họ tên"); return; }
  settings.name=n; store.set(K_SET, settings);
  toast("Đã lưu"); show("home");
};

// ---------- Máy quét (zxing-cpp WebAssembly, giải mã ở luồng riêng) ----------
const FMT_SETS = {
  // Mã vạch thẳng + QR. Bỏ DataMatrix (không có trên tem) -> giải mã nhanh gần gấp đôi, tỉ lệ đọc không đổi (đo 07/12/2026)
  // v1.9 (28/12/2026): bỏ EAN/UPC, ITF, Codabar — không chứa được mã kính 16–17 ký tự theo quy định, hoặc không có số kiểm tra nên dễ đọc sai
  auto:   ["Code128","Code39","Code93","QRCode"],
  linear: ["Code128","Code39","Code93","EAN13","EAN8","UPCA","UPCE","ITF","Codabar"],
  qr:     ["QRCode","DataMatrix"],
};
// Vùng giải mã (tỉ lệ so với khung camera đang hiển thị) — vùng nhỏ = giải mã nhanh
const REGIONS = { auto:{w:.94,h:.55}, linear:{w:.94,h:.34}, qr:{w:.62,h:.62} };
const MAX_W = 1280;            // ảnh cắt rộng hơn mức này thì thu nhỏ lại cho nhanh
const DUP_MS = 1000;           // khoảng vắng tối thiểu (ms) trước khi tính lại cùng 1 mã

let scanning=false, paused=false, lastHit={code:"",seen:0};
let stream=null, worker=null, workerReady=null, busy=false;
const video=$("video"), guide=$("guide");
const scanStats={n:0, ms:0};

// Loại mã cố định: tự nhận mã vạch thẳng + QR (không còn ô chọn trong Cài đặt)
function fmtKey(){ return "auto"; }
function applyGuide(){
  const r=REGIONS[fmtKey()];
  guide.style.width=(r.w*100)+"%"; guide.style.height=(r.h*100)+"%";
  guide.style.left=((1-r.w)/2*100)+"%"; guide.style.top=((1-r.h)/2*100)+"%";
}
function getWorker(){
  if (workerReady) return workerReady;
  workerReady = new Promise((resolve,reject)=>{
    try{ worker=new Worker("scan-worker.js"); }catch(e){ reject(e); return; }
    worker.onmessage = e => {
      const m=e.data;
      if (m.type==="ready") resolve(worker);
      else if (m.type==="fail") reject(new Error(m.error));
      else if (m.type==="result"){
        busy=false; scanStats.n++; scanStats.ms+=m.ms||0; if (m.vfErr) loaiVf(); else doCachLay(m);
        if (m.text) onDecoded(m.text, m.format);
        nextFrame();
      }
    };
    worker.onerror = e => { e.preventDefault && e.preventDefault(); reject(new Error("không tải được scan-worker.js")); };
  });
  workerReady.catch(()=>{ workerReady=null; });
  return workerReady;
}
function sendCfg(){ if (worker) worker.postMessage({type:"cfg", opts:{formats:FMT_SETS[fmtKey()]}}); }
getWorker().then(sendCfg).catch(()=>{});   // nạp sẵn bộ giải mã ngay khi mở app

// ---------- Cách lấy ảnh từ camera (v1.9.1) ----------
// Trên Android, khâu chép ảnh từ camera ra bộ nhớ nặng hơn cả khâu giải mã và mỗi đời máy nhanh chậm khác nhau.
// -> Thử lần lượt các cách ngay trong lúc đang quét, rồi dùng cách nhanh nhất của chính máy đó. iPhone giữ nguyên cách cũ.
//   sw  = canvas trong RAM (cách cũ) · gpu = canvas trên GPU · vf = lấy thẳng phần sáng tối (đen trắng) của khung hình, chép ở luồng giải mã
const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
const CACH = IS_APPLE ? ["sw"] : (typeof VideoFrame==="function" ? ["vf"] : []).concat(["sw","gpu"]);
const DO_BO = 2, DO_LAY = 4;   // mỗi cách: bỏ 2 khung đầu (khởi động), đo 4 khung
const NGHI_MS = 50;            // Android: khi chưa thấy mã thì tối đa ~20 khung/giây cho máy đỡ nóng; đang xác nhận mã thì chạy hết tốc độ
let cach = CACH.length>1 ? "" : "sw", cachDo={}, khung={c:"",t:0};
function chonCach(){ return cach || CACH.find(c=>(cachDo[c]||[]).length<DO_BO+DO_LAY) || "sw"; }
function doCachLay(m){
  if (cach || !khung.c) return;
  (cachDo[khung.c] ||= []).push(performance.now()-khung.t-(m.ms||0));
  if (CACH.every(c=>(cachDo[c]||[]).length>=DO_BO+DO_LAY)) chotCach();
}
function chotCach(){
  const diem=c=>{ const a=cachDo[c].slice(DO_BO).sort((x,y)=>x-y); return (a[1]+a[2])/2; };
  cach=CACH.reduce((a,b)=>diem(b)<diem(a)?b:a);
  scanStats.cach=cach; scanStats.diem=Object.fromEntries(CACH.map(c=>[c, Math.round(diem(c)*10)/10]));
}
function loaiVf(){
  const i=CACH.indexOf("vf"); if (i>=0) CACH.splice(i,1);
  if (cach==="vf") cach="sw"; else if (!cach && CACH.every(c=>(cachDo[c]||[]).length>=DO_BO+DO_LAY)) chotCach();
}
const canv={};
function layCanvas(c, w, h){
  const o = canv[c] ||= (()=>{ const el=document.createElement("canvas"); return {el, ctx:el.getContext("2d",{willReadFrequently:c==="sw"})}; })();
  if (o.el.width!==w || o.el.height!==h){ o.el.width=w; o.el.height=h; }
  return o.ctx;
}

function nextFrame(){
  if (!scanning) return;
  const cho = IS_APPLE || (xnDung.n && performance.now()-khung.t<XN_MS && Date.now()-xnDung.t<XN_MS) ? 0 : NGHI_MS-(performance.now()-khung.t);
  if (cho>4){ setTimeout(xinKhung, cho); return; }
  xinKhung();
}
function xinKhung(){
  if (!scanning) return;
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(grab);
  else requestAnimationFrame(grab);
}
function grab(){
  if (!scanning || busy) return;
  if (paused || video.readyState<2 || !video.videoWidth){ setTimeout(nextFrame, 120); return; }
  // Phần ảnh đang thấy trên màn hình (video hiển thị kiểu "cover" nên bị cắt bớt mép)
  const vw=video.videoWidth, vh=video.videoHeight, cw=video.clientWidth||vw, ch=video.clientHeight||vh;
  const s=Math.max(cw/vw, ch/vh), visW=cw/s, visH=ch/s;
  const r=REGIONS[fmtKey()];
  const sw=visW*r.w, sh=visH*r.h, sx=(vw-sw)/2, sy=(vh-sh)/2;
  const k=Math.min(1, MAX_W/sw), dw=Math.round(sw*k), dh=Math.round(sh*k);
  const c=chonCach(); khung={c, t:performance.now()};
  busy=true;
  if (c==="vf"){
    let vf=null;
    try{
      vf=new VideoFrame(video);
      // Chỉ dùng khi khung hình đúng kiểu có mặt phẳng sáng tối riêng, không xoay, đúng cỡ (tránh cắt nhầm vùng)
      if (!/^(I420|NV12)$/.test(vf.format||"") || vf.rotation || vf.visibleRect.width!==vw || vf.visibleRect.height!==vh || k<1 && sw/dw>1.01) throw 0;
      const e=v=>Math.floor(v/2)*2;
      worker.postMessage({type:"frame", vf, rect:{x:vf.visibleRect.x+e(sx), y:vf.visibleRect.y+e(sy), width:e(sw), height:e(sh)}}, [vf]);
      return;
    }catch(err){   // máy này không dùng được -> loại cách này, chụp luôn khung này bằng cách cũ
      if (vf) try{ vf.close(); }catch(e){}
      loaiVf(); khung={c:"", t:performance.now()};
    }
  }
  const ctx=layCanvas(c==="gpu"?"gpu":"sw", dw, dh);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  const img=ctx.getImageData(0,0,dw,dh);
  worker.postMessage({type:"frame", img}, [img.data.buffer]);
}

let startToken=0;   // mỗi lần bấm Quét/Dừng tăng 1 -> lần mở camera cũ tự huỷ, không báo lỗi nhầm
async function startScan(){
  if (scanning) return;
  if (missingPL()){ warnPL(); return; }
  const my=++startToken;
  unlockAudio();
  $("btnScan").textContent="… Đang mở";
  try{
    const [w, s] = await Promise.all([
      getWorker(),
      navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:"environment"}, width:{ideal:1920}, height:{ideal:1080}}})
    ]);
    if (my!==startToken || cur!=="scan"){ s.getTracks().forEach(t=>t.stop()); return; }  // đã rời màn quét
    // Bấm Quét/đổi nghiệp vụ dồn dập: luồng camera cũ chưa tắt thì tắt trước, tránh camera bị giữ ngầm
    if (stream && stream!==s) stopTracks(stream);
    stream=s; sendCfg();
    video.srcObject=stream; await video.play();
    if (my!==startToken){ if (stream!==s) stopTracks(s); return; }
    const track=stream.getVideoTracks()[0];
    try{ await track.applyConstraints({advanced:[{focusMode:"continuous"}]}); }catch(e){}
    applyGuide(); $("reader").classList.add("live");
    scanning=true; paused=false; busy=false; $("btnScan").textContent="■ Dừng";
    nextFrame();
  }catch(e){
    if (my!==startToken || cur!=="scan" || (e && e.name==="AbortError")) return;   // bị huỷ giữa chừng: im lặng
    $("btnScan").textContent="⛶ Quét";
    if (stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; }
    const camErr = e && (e.name==="NotAllowedError" || e.name==="NotFoundError" || e.name==="NotReadableError");
    toast(camErr ? "Không mở được camera. Vào Cài đặt iPhone > Safari > Camera > Cho phép."
                 : "Không nạp được bộ giải mã ("+(e&&e.message||String(e))+")."+(missingFiles.length?" Thiếu file: "+missingFiles.join(", "):""), 8000);
    console.warn(e);
  }
}
function stopTracks(s){ try{ s.getTracks().forEach(t=>t.stop()); }catch(e){} }
function stopScan(){
  startToken++; scanning=false; busy=false;
  if (recLog.length) saveRecords();   // gộp nhật ký quét vào danh sách chính
  if (stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; }
  video.srcObject=null; $("reader").classList.remove("live");
  $("btnScan").textContent="⛶ Quét";
}
$("btnScan").onclick = () => scanning ? stopScan() : startScan();

// ---------- Quy định mã kính (Cụ chốt 28/12/2026, Sheet1 "Form đầu ra") ----------
// 1|04|040|07|12|26|3|093[B] = loại kính (1 trắng, 2 siêu trắng) | chiều dày | STT quy cách | ngày | tháng | năm SX | ca 1-3 | kiện
// Kính bình thường: 16 số. Kính trả lại: 17 ký tự, ký tự cuối là "B".
const MA_NAM = 10;   // ngày SX cũ quá số năm này coi là đọc sai
// Trả về "" nếu đúng quy định, ngược lại là lý do
function loiMa(code){
  if (code.length!==16 && code.length!==17) return `có ${code.length} ký tự, phải là 16 (kính trả lại: 17)`;
  if (!/^\d{16}/.test(code)) return "16 ký tự đầu phải là số";
  if (!/^[12]/.test(code)) return "số đầu phải là 1 hoặc 2";
  if (!/^[123]$/.test(code[12])) return "ký tự thứ 13 (ca) phải là 1, 2 hoặc 3";
  if (code.length===17 && code[16]!=="B") return 'ký tự thứ 17 phải là "B"';
  const dd=+code.slice(6,8), mm=+code.slice(8,10), yy=2000+Number(code.slice(10,12)), d=new Date(yy, mm-1, dd), now=new Date();
  const sx=`${code.slice(6,8)}/${code.slice(8,10)}/${yy}`;
  if (d.getMonth()!==mm-1 || d.getDate()!==dd) return `ngày sản xuất ${sx} không có thật`;
  if (d.getTime()>now.getTime()+86400000) return `ngày sản xuất ${sx} sau hôm nay`;
  if (yy<now.getFullYear()-MA_NAM) return `ngày sản xuất ${sx} quá cũ`;
  return "";
}
// Số kiểm tra của Code128 không bắt được mọi lỗi (tem mờ/xước có thể ra số khác mà vẫn "hợp lệ").
// -> Chỉ ghi khi các lần đọc được liên tiếp cho ra CÙNG một mã. Mã sai quy định cần nhiều lần hơn mới báo, tránh kêu nhầm khi đang lia máy.
const XN_MS = 1500, XN_DUNG = 2, XN_SAI = 3;
let xnDung={code:"",n:0,t:0}, xnSai={code:"",n:0,t:0};
function demXacNhan(o, code, now){
  if (o.code===code && now-o.t<XN_MS) o.n++; else { o.code=code; o.n=1; }
  o.t=now; return o.n;
}
function resetXacNhan(){ xnDung={code:"",n:0,t:0}; xnSai={code:"",n:0,t:0}; }

function onDecoded(text, format){
  if (paused) return;
  const raw=String(text ?? ""); const code=clean(raw, LIM.code+1); const now=Date.now();
  if (!code) return;
  // Chống quét trùng: còn thấy cùng mã trong khung thì không tính lại.
  // Phải đưa mã ra khỏi khung ≥ 1 giây (hoặc quét mã khác) mới tính lần mới.
  if (code===lastHit.code && now-lastHit.seen<DUP_MS){ lastHit.seen=now; return; }
  const loi=loiMa(code);
  if (loi ? demXacNhan(xnSai, code, now)<XN_SAI : demXacNhan(xnDung, code, now)<XN_DUNG) return;   // chưa đủ số lần đọc giống nhau
  resetXacNhan();
  lastHit={code,seen:now};
  if (loi){ warnSaiMa(code, loi); return; }
  if (missingPL()){ stopScan(); warnPL(); return; }   // xoá ô phân loại khi đang quét
  if (hasCode(loai, code)){ warnDup(code); return; }   // đã có trong nghiệp vụ này
  beep();
  guide.classList.remove("hit"); void guide.offsetWidth; guide.classList.add("hit");
  lastFmt = format || "";
  addRecord(code, 1, "");   // Quét nhanh luôn bật ngầm ở cả 4 nghiệp vụ (SL = 1, tự lưu, không hỏi) — Cụ chốt 07/12/2026
}
let lastFmt="";
if (IS_DEV){ window.__pfgSimulateScan = onDecoded; window.__pfgScanStats = scanStats; } // chỉ dùng khi kiểm thử

// ---------- Bảng nhập SL ----------
function openSheet(code){
  paused=true;
  $("fCode").value=code||""; $("fQty").value="1"; $("fNote").value="";
  $("sheet").classList.add("on");
  setTimeout(()=> (code ? $("fQty") : $("fCode")).select(), 50);
}
function closeSheet(){
  $("sheet").classList.remove("on"); paused=false;
}
$("fCancel").onclick = closeSheet;
$("fOk").onclick = () => {
  const code=clean($("fCode").value, LIM.code), qty=parseFloat(String($("fQty").value).replace(",","."));
  if (!code){ toast("Chưa có mã"); return; }
  if (!isFinite(qty) || qty<=0 || qty>LIM.qty){ toast("Số lượng không hợp lệ"); return; }
  if (hasCode(loai, code)){ errBeep(); toast("Mã này đã được quét", 2000); return; }
  if (addRecord(code, qty, clean($("fNote").value, LIM.note))) closeSheet();
};
$("phanLoai").oninput = e => { settings.pl = settings.pl||{}; settings.pl[loai]=clean(e.target.value, LIM.pl); store.set(K_SET, settings); };

// ---------- Ghi nhận ----------
function addRecord(code, qty, note){
  const r={id:uid(), loai, ma:code, sl:qty, ghichu:note, nguoi:settings.name, kho:settings.kho, phanloai:curPL(), fmt:lastFmt, dot: loai==="KIEMKE" ? curDot() : "", tg:new Date().toISOString(), sent:false};
  records.push(r);
  if (!saveNew(r)){ records.pop(); errBeep(); return false; }   // bộ nhớ đầy: hoàn tác, không ghi nhận giả
  allowOnce[loai].delete(code);
  (codeIdx[loai] ||= new Set()).add(code); updateLast(r);
  $("lastCard").classList.remove("flash"); void $("lastCard").offsetWidth; $("lastCard").classList.add("flash");
  lastFmt=""; scheduleSync();
  return true;
}
function updateLast(r){
  $("lastInfo").classList.remove("warnTxt"); $("btnUnlock").hidden = true;
  r = r || [...records].reverse().find(x=>x.loai===loai);
  $("lastCode").textContent = r ? r.ma : "—";
  const srvTxt = r && API_URL ? (r.srv==="ok" ? " · ✓ máy chủ xác nhận" : " · 🔄 chờ máy chủ") : "";
  $("lastInfo").textContent = r ? `SL ${r.sl}${r.fmt?" · loại "+r.fmt:""} · ${fmtTime(r.tg)}${srvTxt} · ${r.sent?"✓ đã gửi":"⏳ chờ gửi"}` : "Ấn [Quét] để bắt đầu";
  const n = records.filter(x=>x.loai===loai).length;
  $("btnList").textContent = `☰ Danh sách đã quét (${n})`;
}

// ---------- Danh sách ----------
$("tabAll").onclick=()=>{listMode="all";$("tabAll").classList.add("on");$("tabSum").classList.remove("on");renderList();};
$("tabSum").onclick=()=>{listMode="sum";$("tabSum").classList.add("on");$("tabAll").classList.remove("on");renderList();};
function renderList(){
  const ul=$("list"); ul.innerHTML="";
  const rows=records.filter(x=>x.loai===loai);
  $("listEmpty").hidden = rows.length>0;
  if (listMode==="sum"){
    const m=new Map();
    rows.forEach(r=>{ const o=m.get(r.ma)||{ma:r.ma,sl:0,n:0}; o.sl+=Number(r.sl); o.n++; m.set(r.ma,o); });
    [...m.values()].sort((a,b)=>a.ma.localeCompare(b.ma)).forEach(o=>{
      const li=document.createElement("li");
      li.innerHTML=`<div class="c"><b></b><span class="muted"></span></div>`;
      li.querySelector("b").textContent=o.ma;
      li.querySelector(".muted").textContent=`Tổng SL ${+o.sl.toFixed(3)} · ${o.n} lần quét`;
      ul.appendChild(li);
    });
    return;
  }
  const frag=document.createDocumentFragment();
  [...rows].reverse().forEach(r=>{
    const li=document.createElement("li");
    li.innerHTML=`<span class="st"></span><div class="c"><b></b><span class="muted"></span></div>`;
    li.querySelector(".st").textContent = r.sent ? "✅" : (API_URL && r.srv!=="ok" ? "🔄" : "⏳");
    li.querySelector("b").textContent=r.ma;
    li.querySelector(".muted").textContent=`${r.phanloai?r.phanloai+" · ":""}SL ${r.sl} · ${fmtTime(r.tg)}${r.ghichu?" · "+r.ghichu:""}`;
    if (!r.sent){
      const d=document.createElement("button"); d.className="del"; d.textContent="✕"; d.ariaLabel="Xoá";
      d.onclick=async()=>{
        if (!await ask("Xoá dòng này?", `${r.ma} (SL ${r.sl})`)) return;
        if (API_URL && syncing){ toast("Đang gửi lên máy chủ, thử lại sau vài giây"); return; }
        if (API_URL && r.srv==="ok"){
          const j=await api({action:"cancel", ids:[r.id]});
          if (!j || j.ok!==true){ toast("Cần mạng để huỷ dòng đã đăng ký trên máy chủ"+(j&&j.error?" ("+clean(j.error,60)+")":"")); return; }
        }
        records=records.filter(x=>x.id!==r.id); rebuildIdx(); saveRecords(); renderList(); refreshSync();
      };
      li.appendChild(d);
    }
    frag.appendChild(li);
  });
  ul.appendChild(frag);
}
// ---------- File Excel .xlsx ----------
// Cột file đầu ra theo mẫu Cụ chốt 08/12/2026:
// Xuất kho: STT | Barcode | Quantity | RecordTime | Name
// Nhập kho, Kiểm kê, Dời kính: STT | Barcode | Quantity | RecordTime | Type | Name   (Type = ô "Nhập phân loại")
// RecordTime ghi dạng chữ d/m/yyyy H:m:s như mẫu (vd. 8/12/2026 0:25:4).
const recTime = iso => { const d=new Date(iso); return `${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()} ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`; };
function outCols(){
  return [{title:"STT", type:"number", width:6}, {title:"Barcode", type:"text", width:24}, {title:"Quantity", type:"number", width:10},
    {title:"RecordTime", type:"text", width:20}, ...(hasPL()?[{title:"Type", type:"text", width:12}]:[]), {title:"Name", type:"text", width:16}];
}
const outRows = rows => rows.map((r,i)=>[i+1, r.ma, Number(r.sl), recTime(r.tg), ...(hasPL()?[r.phanloai||""]:[]), r.nguoi]);
function buildXlsx(rows){
  return PFGXlsx.build({ sheetName: LOAI[loai], columns: outCols(), rows: outRows(rows) });
}
const noAccent = v => v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D");
// File .csv cho Android (Chrome chỉ cho chia sẻ .csv, không cho .xlsx).
// Dấu chấm phẩy ";": Excel máy tính cài vùng Việt Nam tách cột theo ";" (dấu phẩy bị dồn 1 cột — Cụ thử thật 08/12),
// Google Sheets trên điện thoại tự nhận dấu phân cách.
// File chỉ gồm chữ không dấu (ASCII), KHÔNG có BOM: Google Sheets Android đọc UTF-8 thành mã Tây Âu -> "ï»¿STT", "HoÃ ng Cáº©m"
// (Cụ thử thật 08/12 20:29). Cụ chốt: được bỏ dấu tiếng Việt trong file .csv. File .xlsx (iPhone) vẫn giữ dấu.
// Mã vạch ghi dạng ="..." để Excel/Google Sheets giữ nguyên 16–19 số (không thành E+15). Ô chữ bắt đầu bằng = + - @ được thêm ' để chống chèn công thức.
function buildCsv(rows){
  const txt=v=>{ v=noAccent(String(v??"")).replace(/[\t\r\n]/g," ").replace(/[^\x20-\x7e]/g,"?"); if (/^[=+\-@]/.test(v)) v="'"+v; return /[",;]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v; };
  const asText=v=>'"=""'+noAccent(String(v??"")).replace(/[^\x20-\x7e]/g,"?").replace(/"/g,'""""')+'"""';   // giữ nguyên chữ, Excel/Sheets không tự đổi
  const num=n=>Number.isInteger(n) ? String(n) : txt(String(n));
  const cols=outCols();
  const cell=(v,c)=> c.title==="Barcode"||c.title==="RecordTime" ? asText(v) : c.type==="number" ? num(v) : txt(v);
  const lines=[cols.map(c=>txt(c.title)).join(";")].concat(outRows(rows).map(r=>r.map((v,k)=>cell(v,cols[k])).join(";")));
  return new TextEncoder().encode(lines.join("\r\n")+"\r\n");
}
if (IS_DEV){ window.__pfgBuildXlsx = buildXlsx; window.__pfgBuildCsv = buildCsv; } // chỉ dùng khi kiểm thử
// Gửi file qua bảng chia sẻ của điện thoại (Zalo, Mail…). Trả về true nếu đã gửi/lưu, false nếu người dùng huỷ.
// Tên file (Cụ chốt 08/12): nghiepvu_tennguoiquet_ngaythangnam_sttfilegui  (vd. NHAP_Vietle_08122026_1.csv)
// STT file gửi đếm riêng theo nghiệp vụ + người quét + ngày, chỉ tăng khi gửi thành công.
const K_FSTT = "pfg_filestt_v1";
async function shareRows(rows){
  const d=new Date(), p2=n=>String(n).padStart(2,"0");
  const ten=noAccent(settings.name).replace(/[^A-Za-z0-9]/g,"");
  const ngay=`${p2(d.getDate())}${p2(d.getMonth()+1)}${d.getFullYear()}`, key=`${loai}_${ten}_${ngay}`;
  const cnt=store.get(K_FSTT, {}), stt=(cnt.d===ngay && cnt[key]||0)+1;
  const base=`${key}_${stt}`, name=base+".xlsx";
  const ok = await shareFile(rows, base, name);
  if (ok){ const c=(cnt.d===ngay)?cnt:{d:ngay}; c[key]=stt; store.set(K_FSTT, c); }
  return ok;
}
async function shareFile(rows, base, name){
  const file=new File([buildXlsx(rows)], name, {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  // iPhone/iPad (Safari): chia sẻ được .xlsx.
  // Chrome (Android…): canShare() báo được nhưng share() TỪ CHỐI .xlsx (NotAllowedError) -> gửi thẳng .csv (nằm trong danh sách Chrome cho phép).
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints>1);
  let share=null, err="";
  if (navigator.canShare){
    if (isApple && navigator.canShare({files:[file]})) share=file;
    else { const csv=new File([buildCsv(rows)], base+".csv", {type:"text/csv"}); if (navigator.canShare({files:[csv]})) share=csv; }
  }
  if (share){
    try{ await navigator.share({files:[share], title:share.name}); return true; }
    catch(e){ if (e.name==="AbortError") return false; err=" ("+clean(e.name,40)+")"; }
  }
  const a=document.createElement("a"); a.href=URL.createObjectURL(file); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
  // Không mở được bảng chia sẻ (vd. mở link trong Zalo/Facebook) -> chỉ đánh dấu đã gửi khi người dùng xác nhận
  const why = navigator.share ? "Trình duyệt này không cho chia sẻ loại file này"+err+"." : "Trình duyệt này không mở được bảng chia sẻ (thường do mở link bên trong Zalo/Facebook — hãy mở bằng Chrome hoặc Safari).";
  return await ask("Không mở được bảng chia sẻ", `${why} File ${name} đã được tải về máy (mục Tải xuống). Bạn đã gửi file này đi chưa?`, {yes:"Đã gửi", no:"Chưa"});
}
function markSent(rows){
  const ids=new Set(rows.map(r=>r.id));
  records.forEach(r=>{ if(ids.has(r.id)) r.sent=true; });
  saveRecords(); renderList(); refreshSync();
}
// Nút "Gửi ngay" đã bỏ (Cụ chốt 08/12 20:33): gửi file bằng nút chia sẻ ở góc trên màn Danh sách.
// Có máy chủ: chỉ đưa vào file những dòng máy chủ đã xác nhận KHÔNG TRÙNG
const confirmed = r => !API_URL || r.srv==="ok";
// Chia sẻ toàn bộ danh sách của nghiệp vụ
$("btnShareAll").onclick=async()=>{
  const all=records.filter(x=>x.loai===loai), rows=all.filter(confirmed), wait=all.length-rows.length;
  if (!rows.length){ toast(wait ? `${wait} dòng đang chờ máy chủ kiểm tra trùng (cần mạng).` : "Chưa có dữ liệu"); return; }
  if (needLogin()){ show("login"); return; }
  // Đã cấu hình Google Sheets: cho chọn kênh gửi. Chưa cấu hình: gửi file như v1.3.
  const kenh = SHEETS_URL ? await askShare(rows) : "file";
  if (kenh==="sheet") await sendSheets(rows);
  else if (kenh==="file" && await shareRows(rows)){ markSent(rows); toast(`Đã gửi toàn bộ ${rows.length} dòng`+(wait?` · còn ${wait} dòng chờ máy chủ`:"")); }
  if (API_URL) syncNow();
};
// ---------- Gửi Google Sheets "PFG barcode_output" (v1.4) ----------
// Trả về "file" | "sheet" | null (huỷ)
function askShare(rows){
  return new Promise(res=>{
    const left=rows.filter(r=>!r.gs).length;
    $("shMsg").textContent = `${LOAI[loai]} · ${rows.length} dòng` + (left<rows.length ? ` · ${left} dòng chưa lên Google Sheets` : "");
    const done=v=>{ $("dlgShare").classList.remove("on"); $("shFile").onclick=$("shSheet").onclick=$("shNo").onclick=null; res(v); };
    $("shFile").onclick=()=>done("file"); $("shSheet").onclick=()=>done("sheet"); $("shNo").onclick=()=>done(null);
    $("dlgShare").classList.add("on");
  });
}
async function postSheets(payload){
  if (!navigator.onLine) return {ok:false, error:"mất mạng"};
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(), 30000);
    const res=await fetch(SHEETS_URL,{method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
      credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer", signal:ctl.signal,
      body:JSON.stringify({...payload, session: auth ? auth.session : ""})});
    clearTimeout(to);
    const j=await res.json();
    return (j && typeof j==="object") ? j : {ok:false, error:"phản hồi lạ"};
  }catch(e){ return {ok:false, error: e.name==="AbortError" ? "quá thời gian chờ" : (e.message||"không kết nối được").slice(0,60)}; }
}
// Chỉ gửi các dòng CHƯA lên Sheets. Mỗi lô ≤ 500 dòng có mã lô riêng, lưu trên máy:
// gửi lại (do mất mạng, hết giờ chờ) dùng lại đúng mã lô cũ -> máy chủ nhận ra và KHÔNG ghi trùng.
let gsBusy=false;
async function sendSheets(rows){
  if (gsBusy) return;
  const todo=rows.filter(r=>!r.gs);
  if (!todo.length){ toast(`Cả ${rows.length} dòng đã có trên Google Sheets`); return; }
  if (!navigator.onLine){ errBeep(); toast("Mất mạng — chưa gửi được Google Sheets. Có mạng thì bấm lại.", 3500); return; }
  gsBusy=true;
  const fresh=todo.filter(r=>!r.gsb);
  for (let i=0; i<fresh.length; i+=500){ const b=uid(); fresh.slice(i,i+500).forEach(r=>{ r.gsb=b; }); }
  saveRecords();
  const groups=new Map();
  todo.forEach(r=>{ if (!groups.has(r.gsb)) groups.set(r.gsb, []); groups.get(r.gsb).push(r); });
  let okN=0, err="";
  toast(`🔄 Đang gửi ${todo.length} dòng lên Google Sheets…`, 60000);
  for (const [b, g] of groups){
    const j=await postSheets({action:"sheet", loai, batch:b,
      rows:g.map(r=>({ma:r.ma, sl:r.sl, tg:r.tg, pl:r.phanloai||"", nguoi:r.nguoi||""}))});
    if (!j || j.ok!==true){
      err=clean(j && j.error, 60)||"máy chủ từ chối";
      if (j && j.auth===true && AUTH_ON){ gsBusy=false; $("toast").style.display="none"; forceLogout(err); return; }
      if (j && j.auth===true) err="máy chủ vẫn đang bắt đăng nhập — cần triển khai lại Code.gs với REQUIRE_LOGIN = false";
      break;
    }
    g.forEach(r=>{ r.gs=true; r.sent=true; }); okN+=g.length;
    saveRecords();
  }
  gsBusy=false; renderList(); refreshSync();
  if (err){ errBeep(); $("toast").style.display="none";
    await ask("Chưa gửi hết lên Google Sheets", `Đã gửi ${okN}/${todo.length} dòng. Lỗi: ${err}. Bấm nút chia sẻ → Google Sheets để gửi tiếp phần còn lại (không bị ghi trùng).`, {yes:null}); }
  else toast(`✅ Đã gửi ${okN} dòng lên Google Sheets`);
}
// Xoá toàn bộ: chỉ cho xoá khi TẤT CẢ đã gửi
$("btnTrash").onclick=async()=>{
  const rows=records.filter(x=>x.loai===loai);
  if (!rows.length){ toast("Danh sách đang trống"); return; }
  const unsent=rows.filter(r=>!r.sent).length;
  if (unsent){ await ask("Bạn không xoá được.", `Còn ${unsent} dòng chưa gửi. Hãy bấm nút chia sẻ (góc trên) để gửi trước.`, {yes:null}); return; }
  if (await ask("Bạn có đồng ý xoá file không?", `Xoá ${rows.length} dòng ${LOAI[loai]} khỏi máy.`, {yes:"Xác nhận", no:"Huỷ"})){
    // Xoá danh sách = hết trùng: quét lại các mã này được coi là mã mới (cả 4 nghiệp vụ, Cụ chốt 08/12/2026)
    records=records.filter(x=>x.loai!==loai); rebuildIdx(); saveRecords(); renderList(); refreshSync(); toast("Đã xoá");
  }
};

// ---------- Đồng bộ Google Sheets ----------
let syncing=false, lastErr="";
function refreshSync(){
  const inLoai = (cur==="scan"||cur==="list") && loai;
  const pend=records.filter(r=>!r.sent && (!inLoai || r.loai===loai)).length;
  const bar=$("syncBar");
  if (API_PROBLEM) bar.textContent = `⚠︎ Không gửi Google Sheets: ${API_PROBLEM}. Dữ liệu vẫn gửi bằng file qua nút chia sẻ.`;
  else if (!API_URL) bar.textContent = pend ? `⏳ ${pend} dòng ${inLoai?LOAI[loai]+" ":""}chưa gửi — vào Danh sách, bấm nút chia sẻ` : `✅ ${inLoai?LOAI[loai]+": ":""}không có dòng nào chưa gửi`;
  else if (syncing) bar.textContent="🔄 Đang kiểm tra trùng với máy chủ…";
  else {
    const wait=records.filter(r=>r.srv!=="ok" && (!inLoai || r.loai===loai)).length;
    if (wait) bar.textContent=`🔄 ${wait} dòng chờ máy chủ kiểm tra trùng${lastErr?" · lỗi: "+lastErr:""}${navigator.onLine?"":" · mất mạng"}`;
    else bar.textContent = pend ? `✅ Máy chủ đã xác nhận · ${pend} dòng chưa gửi file — bấm nút chia sẻ` : "✅ Máy chủ đã xác nhận hết, không còn dòng chưa gửi";
  }
  renderBadges();
}
function renderBadges(){
  Object.keys(LOAI).forEach(k=>{
    const b=$("b-"+k); if(!b) return;
    const p=records.filter(r=>r.loai===k && !r.sent).length;
    b.hidden = p===0; b.textContent = p+" chờ gửi";
  });
}
// Gọi máy chủ Google Apps Script (luôn kèm TOKEN; không gửi cookie/địa chỉ trang)
async function api(payload){
  if (!API_URL) return null;
  if (!navigator.onLine) return {ok:false, error:"mất mạng"};
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(), 20000);
    const res=await fetch(API_URL,{method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
      credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer", signal:ctl.signal,
      body:JSON.stringify({...payload, token:CFG.TOKEN})});
    clearTimeout(to);
    const j=await res.json();
    if (!j || typeof j!=="object") return {ok:false, error:"phản hồi lạ"};
    if (typeof j.dot==="string") setDot(clean(j.dot, 40));
    return j;
  }catch(e){ return {ok:false, error:(e.message||"không kết nối được").slice(0,60)}; }
}
// Gom các lần quét liên tiếp thành 1 lần gửi
let syncTimer=null;
function scheduleSync(){ refreshSync(); clearTimeout(syncTimer); syncTimer=setTimeout(syncNow, 400); }
async function syncNow(){
  refreshSync();
  if (syncing || !API_URL || !navigator.onLine) return;
  const pend=records.filter(r=>r.srv!=="ok").slice(0,200);
  if (!pend.length) return;
  syncing=true; refreshSync();
  const j=await api({action:"save", rows:pend.map(({sent,srv,...r})=>r)});
  if (!j || j.ok!==true) lastErr=clean(j && j.error, 60)||"máy chủ từ chối";
  else {
    lastErr="";
    const sentIds=new Set(pend.map(r=>r.id));       // chỉ nhận ID đúng là của các dòng vừa gửi
    const okIds=new Set((Array.isArray(j.saved)?j.saved:[]).filter(x=>typeof x==="string" && sentIds.has(x)));
    const dups=(Array.isArray(j.dup)?j.dup:[]).filter(d=>d && typeof d.id==="string" && sentIds.has(d.id));
    records.forEach(r=>{ if(okIds.has(r.id)) r.srv="ok"; });
    if (dups.length){
      // Kiện đã được máy khác quét trong cùng nghiệp vụ -> huỷ dòng trên máy này
      const dupIds=new Set(dups.map(d=>d.id)), removed=records.filter(r=>dupIds.has(r.id));
      records=records.filter(r=>!dupIds.has(r.id));
      removed.forEach(r=>{ if (r.loai!=="KIEMKE" || (r.dot||"")===curDot()) histAdd(r.loai, [r.ma]); });
      rebuildIdx();
      showServerDup(dups, removed);
    }
    saveRecords();
  }
  syncing=false; refreshSync();
  if (cur==="list") renderList();
  if (cur==="scan") updateLast();
  if (records.some(r=>r.srv!=="ok")){
    clearTimeout(retryTimer);
    retryTimer=setTimeout(syncNow, lastErr ? 5000 : 300);   // lỗi: thử lại sau 5 giây; còn lô sau: gửi tiếp
  }
}
let retryTimer=null;
async function showServerDup(dups, removed){
  errBeep();
  const d=dups[0], r=removed.find(x=>x.id===d.id) || {};
  const by=clean(d.by, 50) || "máy khác", at=d.at ? fmtTime(d.at) : "";
  const more = dups.length>1 ? ` (và ${dups.length-1} kiện khác)` : "";
  const msg = `Kiện ${clean(d.ma,128)} (${LOAI[r.loai]||""}) đã được ${by} quét${at?" lúc "+at:""}${more}. Dòng trên máy này đã bị huỷ.`;
  if (cur==="scan" && r.loai===loai){ warnDup(clean(d.ma,128)); }
  const can = dups.length===1 && (r.loai==="NHAP" || r.loai==="XUAT");
  const yes = await ask("Mã này đã được quét", msg, can ? {yes:"Mở khoá (quản lý)", no:"Đóng"} : {yes:null});
  if (yes && can) openUnlock(r.loai, r.ma);
}

// ---------- Đăng nhập bằng Tài khoản + mã PIN (v1.7, Cụ chốt 10/12/2026) ----------
// Admin đặt tài khoản + PIN ở tab "Người dùng". Đăng nhập 1 lần dùng mãi; admin đổi PIN / Khoá / xoá
// thì máy bị đăng xuất ở lần mở app có mạng kế tiếp (checkMe). Tài khoản không phân biệt hoa/thường.
function renderLogin(){
  if (!$("lgAcc").value && auth && auth.account) $("lgAcc").value = auth.account;
  $("lgMsg").textContent = navigator.onLine ? ($("lgMsg").textContent || "Nhập tài khoản và mã PIN do quản lý cấp.") : "⚠︎ Cần có mạng để đăng nhập.";
}
function lgMsg(t, bad){ $("lgMsg").textContent=t; $("lgMsg").classList.toggle("warnTxt", !!bad); if (bad) errBeep(); }
function saveAuth(){ if (auth) store.set(K_AUTH, auth); else { try{ localStorage.removeItem(K_AUTH); }catch(e){} } }
$("lgOk").onclick=async()=>{
  const account=clean($("lgAcc").value, 40).toLowerCase(), pin=clean($("lgPin").value, 30);
  if (!/^[a-z0-9._-]{2,40}$/.test(account)){ lgMsg("Nhập tài khoản (chữ không dấu, không khoảng trắng)", true); return; }
  if (!/^\S{4,30}$/.test(pin)){ lgMsg("Mật khẩu 4–30 ký tự, không khoảng trắng", true); return; }
  $("lgOk").disabled=true; lgMsg("🔄 Đang đăng nhập…");
  const j=await postSheets({action:"login", account, pin});
  $("lgOk").disabled=false;
  if (!j || j.ok!==true || typeof j.session!=="string"){ lgMsg("Không đăng nhập được: "+(clean(j&&j.error,90)||"lỗi"), true); return; }
  setAuth(j);
  $("lgPin").value=""; setPinVisible(false); lgMsg("");
  show("home"); toast(`Xin chào ${settings.name}`);
};
$("lgPin").addEventListener("keydown", e=>{ if (e.key==="Enter") $("lgOk").click(); });
// Nút Hiện/Ẩn mật khẩu (v1.7.2)
function setPinVisible(on){
  $("lgPin").type = on ? "text" : "password";
  $("lgEye").textContent = on ? "Ẩn" : "Hiện";
  $("lgEye").setAttribute("aria-pressed", on ? "true" : "false");
  $("lgEye").setAttribute("aria-label", on ? "Ẩn mật khẩu" : "Hiện mật khẩu");
}
$("lgEye").onclick=()=>{ setPinVisible($("lgPin").type==="password"); $("lgPin").focus(); };
function setAuth(j){
  auth={account:clean(j.account,40), name:clean(j.name,LIM.name)||clean(j.account,40), session:j.session, exp:Number(j.exp)||0};
  saveAuth(); settings.name=auth.name; store.set(K_SET, settings);
}
function forceLogout(why){
  auth=null; saveAuth(); stopScan();
  lgMsg("⛔ "+why+". Dữ liệu đã quét vẫn còn trên máy.", true);
  show("login");
}
// Mở app / quay lại app có mạng: kiểm tra tài khoản còn quyền (bị Khoá/xoá trên Sheet -> đăng xuất), gia hạn phiên
let lastMe=0;
async function checkMe(){
  if (!AUTH_ON || !authValid() || !navigator.onLine || Date.now()-lastMe<300000) return;
  lastMe=Date.now();
  const j=await postSheets({action:"me"});
  if (j && j.ok===true && typeof j.session==="string") setAuth(j);
  else if (j && j.auth===true) forceLogout(clean(j.error,80)||"phiên đăng nhập không hợp lệ");
}
$("btnLogout").onclick=async()=>{
  const unsent=records.filter(r=>!r.sent).length;
  if (unsent){ await ask("Chưa đăng xuất được", `Còn ${unsent} dòng chưa gửi. Gửi hết (nút chia sẻ ở màn Danh sách) rồi mới đăng xuất.`, {yes:null}); return; }
  if (!await ask("Đăng xuất?", "Lần sau phải nhập lại tài khoản và mã PIN.", {yes:"Đăng xuất", no:"Huỷ"})) return;
  auth=null; saveAuth(); lgMsg(""); show("login");
};

// ---------- Quản lý: mở khoá hàng trả về, mở đợt kiểm kê mới ----------
function askQL(title, msg, needReason){
  return new Promise(res=>{
    $("qlTitle").textContent=title; $("qlMsg").textContent=msg;
    $("qlPass").value=""; $("qlReason").value=""; $("qlReason").hidden=!needReason;
    const done=v=>{ $("dlgQL").classList.remove("on"); $("qlPass").value=""; $("qlYes").onclick=$("qlNo").onclick=null; res(v); };
    $("qlNo").onclick=()=>done(null);
    $("qlYes").onclick=()=>{
      const pass=$("qlPass").value, reason=clean($("qlReason").value, 200);
      if (!pass){ toast("Nhập mật khẩu quản lý"); return; }
      if (needReason && reason.length<3){ toast("Ghi lý do (ít nhất 3 ký tự)"); return; }
      done({pass, reason});
    };
    $("dlgQL").classList.add("on"); setTimeout(()=>$("qlPass").focus(), 50);
  });
}
async function openUnlock(lo, ma){
  if (!API_URL){ toast("Cần nối Google Sheets để mở khoá"); return; }
  const v=await askQL("Mở khoá kiện", `${LOAI[lo]} · ${ma}. Dùng cho hàng trả về / xuất nhầm. Mọi lần mở khoá đều được ghi lại trên Google Sheets.`, true);
  if (!v) return;
  const j=await api({action:"unlock", qlpass:v.pass, loai:lo, ma, reason:v.reason, nguoi:settings.name});
  if (!j || j.ok!==true){ errBeep(); toast("Không mở khoá được: "+(clean(j&&j.error,60)||"lỗi")); return; }
  histDel(lo, ma); allowOnce[lo].add(ma); rebuildIdx();
  if (cur==="scan"){ $("btnUnlock").hidden=true; $("lastInfo").classList.remove("warnTxt"); $("lastInfo").textContent="🔓 Đã mở khoá — quét lại kiện này để ghi nhận"; }
  toast("Đã mở khoá. Quét lại kiện để ghi nhận.");
}
$("btnUnlock").onclick=()=>openUnlock(loai, $("btnUnlock").dataset.ma);
$("btnNewDot").onclick=async()=>{
  const v=await askQL("Mở đợt kiểm kê mới", "Mọi điện thoại chuyển sang đợt mới: kiện đã kiểm ở đợt trước được quét lại.", false);
  if (!v) return;
  const j=await api({action:"newdot", qlpass:v.pass});
  if (!j || j.ok!==true){ errBeep(); toast("Không mở được đợt mới: "+(clean(j&&j.error,60)||"lỗi")); return; }
  renderSettings(); toast("Đã mở đợt "+settings.dot);
};
window.addEventListener("online", syncNow);
window.addEventListener("offline", refreshSync);
document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible"){ syncNow(); checkMe(); } else stopScan(); });
window.addEventListener("online", checkMe);
setInterval(syncNow, 30000);

// ---------- Khởi động ----------
// Tự kiểm tra đủ file trên máy chủ (hay quên upload khi cập nhật)
const REQUIRED_FILES = ["config.js","app.js","app.css","xlsx-lite.js","scan-worker.js","zxing-reader.js","zxing_reader.wasm","manifest.webmanifest","sw.js"];
let missingFiles = [];
async function checkFiles(){
  if (!navigator.onLine) return;
  const miss = [];
  // Một số máy chủ không trả lời HEAD -> thử lại bằng GET trước khi báo thiếu file
  const exists = f => fetch(f+"?check="+Date.now(), {method:"HEAD", cache:"no-store"})
    .then(r => r.ok || fetch(f+"?check="+Date.now(), {cache:"no-store"}).then(g => g.ok, () => true), () => true);
  await Promise.all(REQUIRED_FILES.map(f => exists(f).then(ok => { if (!ok) miss.push(f); })));
  missingFiles = miss.sort();
  if (miss.length){
    const bar=$("fileWarn"); bar.hidden=false;
    bar.textContent = "⛔ Trên GitHub đang THIẾU file: " + missingFiles.join(", ") + ". App sẽ không quét được cho tới khi upload đủ.";
  }
}
checkFiles();
// Android mở link bên trong Zalo/Facebook (WebView): không có bảng chia sẻ -> báo + nút mở bằng Chrome
if (/Android/i.test(navigator.userAgent) && !navigator.share){
  $("inAppWarn").hidden=false;
  $("openChrome").href = "intent://"+location.host+location.pathname+location.search+"#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url="+encodeURIComponent(location.href)+";end";
}
refreshSync(); syncNow();
if (API_URL) api({action:"info"}).then(()=>{ if (cur==="set") renderSettings(); });
if (needLogin()) show("login");
else { if (!settings.name) show("set"); checkMe(); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
