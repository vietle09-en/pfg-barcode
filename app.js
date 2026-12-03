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

// ---------- Làm sạch dữ liệu nhập ----------
// Bỏ ký tự điều khiển & ký tự đảo chiều chữ (dùng để giả mạo hiển thị), cắt độ dài tối đa
const LIM = {code:128, note:120, pl:60, name:50, qty:1000000};
function clean(v, max){
  return String(v ?? "").replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").trim().slice(0, max);
}
const LOAI = {NHAP:"Nhập kho", XUAT:"Xuất kho", KIEMKE:"Kiểm kê"};
const K_REC = "pfg_records_v1", K_SET = "pfg_settings_v1";
const $ = id => document.getElementById(id);

// ---------- Lưu trữ trên máy ----------
const store = {
  get(k, d){ try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch(e){ return d; } },
  // Trả về true nếu lưu được; false nếu bộ nhớ máy đầy / bị chặn
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ console.warn(e); return false; } }
};
let records = store.get(K_REC, []);
if (!Array.isArray(records)) records = [];
records = records.filter(r => r && typeof r==="object" && typeof r.ma==="string" && typeof r.id==="string");
let settings = store.get(K_SET, null);
if (!settings || typeof settings!=="object") settings = {name:"", kho:(CFG.KHO||[])[0]||"", fast:false};
const saveRecords = () => {
  const ok = store.set(K_REC, records);
  if (!ok){ toast("⛔ Bộ nhớ máy đầy — chưa lưu được. Hãy Gửi ngay rồi xoá bớt danh sách.", 5000); }
  return ok;
};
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
  if (navigator.vibrate) navigator.vibrate(80);
}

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
}

// ---------- Chỉ mục chống trùng mã (theo từng nghiệp vụ) — tra cứu tức thì ----------
let codeIdx = {};
function rebuildIdx(){ codeIdx={}; records.forEach(r=>{ (codeIdx[r.loai] ||= new Set()).add(r.ma); }); }
const hasCode = (lo, ma) => !!(codeIdx[lo] && codeIdx[lo].has(ma));
rebuildIdx();
function warnDup(code){
  errBeep(); toast("Mã này đã được quét", 2000);
  $("lastCode").textContent=code;
  $("lastInfo").textContent="⚠︎ Mã này đã được quét"; $("lastInfo").classList.add("warnTxt");
  $("lastCard").classList.remove("dup","flash"); void $("lastCard").offsetWidth; $("lastCard").classList.add("dup");
}

// ---------- Phân loại (Nhập kho, Xuất kho, Kiểm kê) ----------
const PL_LOAI = ["NHAP","XUAT","KIEMKE"];
const hasPL = () => PL_LOAI.includes(loai);
const curPL = () => hasPL() ? clean($("phanLoai").value, LIM.pl) : "";

// ---------- Điều hướng ----------
let cur = "home", loai = null, listMode = "all";
function show(scr){
  document.querySelectorAll(".screen").forEach(s=>s.classList.toggle("on", s.id==="scr-"+scr));
  cur = scr;
  $("btnBack").classList.toggle("hide", scr==="home");
  $("btnRight").classList.toggle("gone", scr==="list");
  $("btnRight").classList.toggle("hide", scr!=="home");
  $("btnTrash").classList.toggle("gone", scr!=="list");
  $("btnShareAll").classList.toggle("gone", scr!=="list");
  document.body.classList.toggle("list", scr==="list");
  $("title").textContent = scr==="home" ? "PFG Barcode" : scr==="set" ? "Cài đặt" : (LOAI[loai]||"");
  if (scr!=="scan") stopScan();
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
  if (!settings.name){ toast("Nhập họ tên người quét trước"); show("set"); return; }
  loai = b.dataset.go; show("scan"); updateLast(); startScan();
});
$("btnList").onclick = () => show("list");

// ---------- Cài đặt ----------
function renderSettings(){
  $("setName").value = settings.name;
  const sel=$("setKho"); sel.innerHTML="";
  (CFG.KHO||[]).forEach(k=>{ const o=document.createElement("option"); o.value=o.textContent=k; sel.appendChild(o); });
  $("setFmt").value = fmtKey();
  sel.value = settings.kho; sel.parentElement.querySelector("label:nth-of-type(2)");
  sel.disabled = !(CFG.KHO||[]).length;
  $("setApi").textContent = API_URL ? "Đã cấu hình máy chủ Google Sheets." : "Gửi dữ liệu bằng file Excel qua nút Gửi ngay (chưa nối Google Sheets).";
}
$("btnSave").onclick = () => {
  const n=clean($("setName").value, LIM.name);
  if (!n){ toast("Chưa nhập họ tên"); return; }
  settings.name=n; settings.kho=$("setKho").value||""; settings.fmt=$("setFmt").value; store.set(K_SET, settings); sendCfg();
  toast("Đã lưu"); show("home");
};

// ---------- Máy quét (zxing-cpp WebAssembly, giải mã ở luồng riêng) ----------
const FMT_SETS = {
  auto:   ["Code128","Code39","Code93","EAN13","EAN8","UPCA","UPCE","ITF","Codabar","QRCode","DataMatrix"],
  linear: ["Code128","Code39","Code93","EAN13","EAN8","UPCA","UPCE","ITF","Codabar"],
  qr:     ["QRCode","DataMatrix"],
};
// Vùng giải mã (tỉ lệ so với khung camera đang hiển thị) — vùng nhỏ = giải mã nhanh
const REGIONS = { auto:{w:.94,h:.55}, linear:{w:.94,h:.34}, qr:{w:.62,h:.62} };
const MAX_W = 1280;            // ảnh cắt rộng hơn mức này thì thu nhỏ lại cho nhanh
const DUP_MS = 1000;           // khoảng vắng tối thiểu (ms) trước khi tính lại cùng 1 mã

let scanning=false, paused=false, lastHit={code:"",seen:0};
let stream=null, worker=null, workerReady=null, busy=false, frameCan=null, frameCtx=null;
const video=$("video"), guide=$("guide");
const scanStats={n:0, ms:0};

function fmtKey(){ return FMT_SETS[settings.fmt] ? settings.fmt : "auto"; }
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
        busy=false; scanStats.n++; scanStats.ms+=m.ms||0;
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

function nextFrame(){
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
  if (!frameCan){ frameCan=document.createElement("canvas"); frameCtx=frameCan.getContext("2d",{willReadFrequently:true}); }
  if (frameCan.width!==dw || frameCan.height!==dh){ frameCan.width=dw; frameCan.height=dh; }
  frameCtx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  const img=frameCtx.getImageData(0,0,dw,dh);
  busy=true;
  worker.postMessage({type:"frame", img}, [img.data.buffer]);
}

let startToken=0;   // mỗi lần bấm Quét/Dừng tăng 1 -> lần mở camera cũ tự huỷ, không báo lỗi nhầm
async function startScan(){
  if (scanning) return;
  const my=++startToken;
  unlockAudio();
  $("btnScan").textContent="… Đang mở";
  try{
    const [w, s] = await Promise.all([
      getWorker(),
      navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:"environment"}, width:{ideal:1920}, height:{ideal:1080}}})
    ]);
    if (my!==startToken || cur!=="scan"){ s.getTracks().forEach(t=>t.stop()); return; }  // đã rời màn quét
    stream=s; sendCfg();
    video.srcObject=stream; await video.play();
    if (my!==startToken){ return; }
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
function stopScan(){
  startToken++; scanning=false; busy=false;
  if (stream){ stream.getTracks().forEach(t=>t.stop()); stream=null; }
  video.srcObject=null; $("reader").classList.remove("live");
  $("btnScan").textContent="⛶ Quét";
}
$("btnScan").onclick = () => scanning ? stopScan() : startScan();

function onDecoded(text, format){
  if (paused) return;
  const raw=String(text ?? ""); const code=clean(raw, LIM.code+1); const now=Date.now();
  if (!code) return;
  if (code.length>LIM.code){ errBeep(); toast(`Mã không hợp lệ (dài quá ${LIM.code} ký tự)`); return; }
  // Chống quét trùng: còn thấy cùng mã trong khung thì không tính lại.
  // Phải đưa mã ra khỏi khung ≥ 1 giây (hoặc quét mã khác) mới tính lần mới.
  if (code===lastHit.code && now-lastHit.seen<DUP_MS){ lastHit.seen=now; return; }
  lastHit={code,seen:now};
  if (hasCode(loai, code)){ warnDup(code); return; }   // đã có trong nghiệp vụ này
  beep();
  guide.classList.remove("hit"); void guide.offsetWidth; guide.classList.add("hit");
  lastFmt = format || "";
  if (settings.fast){ addRecord(code, 1, ""); }
  else openSheet(code);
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
$("btnManual").onclick = () => { lastFmt=""; openSheet(""); };
$("fCancel").onclick = closeSheet;
$("fOk").onclick = () => {
  const code=clean($("fCode").value, LIM.code), qty=parseFloat(String($("fQty").value).replace(",","."));
  if (!code){ toast("Chưa có mã"); return; }
  if (!isFinite(qty) || qty<=0 || qty>LIM.qty){ toast("Số lượng không hợp lệ"); return; }
  if (hasCode(loai, code)){ errBeep(); toast("Mã này đã được quét", 2000); return; }
  if (addRecord(code, qty, clean($("fNote").value, LIM.note))) closeSheet();
};
$("phanLoai").oninput = e => { settings.pl = settings.pl||{}; settings.pl[loai]=clean(e.target.value, LIM.pl); store.set(K_SET, settings); };
$("fastMode").onchange = e => { settings.fast=e.target.checked; store.set(K_SET, settings); };

// ---------- Ghi nhận ----------
function addRecord(code, qty, note){
  const r={id:uid(), loai, ma:code, sl:qty, ghichu:note, nguoi:settings.name, kho:settings.kho, phanloai:curPL(), fmt:lastFmt, tg:new Date().toISOString(), sent:false};
  records.push(r);
  if (!saveRecords()){ records.pop(); errBeep(); return false; }   // bộ nhớ đầy: hoàn tác, không ghi nhận giả
  (codeIdx[loai] ||= new Set()).add(code); updateLast(r);
  $("lastCard").classList.remove("flash"); void $("lastCard").offsetWidth; $("lastCard").classList.add("flash");
  lastFmt=""; scheduleSync();
  return true;
}
function updateLast(r){
  $("lastInfo").classList.remove("warnTxt");
  r = r || [...records].reverse().find(x=>x.loai===loai);
  $("lastCode").textContent = r ? r.ma : "—";
  $("lastInfo").textContent = r ? `SL ${r.sl}${r.fmt?" · loại "+r.fmt:""} · ${fmtTime(r.tg)} · ${r.sent?"✓ đã gửi":"⏳ chờ gửi"}` : "Ấn [Quét] để bắt đầu";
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
  [...rows].reverse().forEach(r=>{
    const li=document.createElement("li");
    li.innerHTML=`<span class="st"></span><div class="c"><b></b><span class="muted"></span></div>`;
    li.querySelector(".st").textContent = r.sent?"✅":"⏳";
    li.querySelector("b").textContent=r.ma;
    li.querySelector(".muted").textContent=`${r.phanloai?r.phanloai+" · ":""}SL ${r.sl} · ${fmtTime(r.tg)}${r.ghichu?" · "+r.ghichu:""}`;
    if (!r.sent){
      const d=document.createElement("button"); d.className="del"; d.textContent="✕"; d.ariaLabel="Xoá";
      d.onclick=async()=>{ if(await ask("Xoá dòng này?", `${r.ma} (SL ${r.sl})`)){ records=records.filter(x=>x.id!==r.id); rebuildIdx(); saveRecords(); renderList(); refreshSync(); } };
      li.appendChild(d);
    }
    ul.appendChild(li);
  });
}
// ---------- File Excel .xlsx ----------
const XLSX_COLS = [
  {title:"Loại", type:"text", width:11}, {title:"Mã vạch", type:"text", width:24}, {title:"SL", type:"number", width:7},
  {title:"Ghi chú", type:"text", width:20}, {title:"Người quét", type:"text", width:18}, {title:"Kho", type:"text", width:14},
  {title:"Thời gian quét", type:"date", width:20}, {title:"Loại mã", type:"text", width:11},
];
function buildXlsx(rows){
  const base = rows.map(r=>[LOAI[r.loai], r.ma, Number(r.sl), r.ghichu, r.nguoi, r.kho, new Date(r.tg), r.fmt||""]);
  if (!hasPL()) return PFGXlsx.build({ sheetName: LOAI[loai], columns: XLSX_COLS, rows: base });
  const cols=[...XLSX_COLS]; cols.splice(2,0,{title:"Phân loại", type:"text", width:18});
  return PFGXlsx.build({ sheetName: LOAI[loai], columns: cols, rows: base.map((b,i)=>{ const x=[...b]; x.splice(2,0,rows[i].phanloai||""); return x; }) });
}
if (IS_DEV) window.__pfgBuildXlsx = buildXlsx; // chỉ dùng khi kiểm thử
// Gửi file qua bảng chia sẻ của điện thoại (Zalo, Mail…). Trả về true nếu đã gửi/lưu, false nếu người dùng huỷ.
async function shareRows(rows, tag){
  const d=new Date(), p2=n=>String(n).padStart(2,"0");
  const ten=settings.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").replace(/[^A-Za-z0-9]/g,"");
  const name=`${loai}_${tag}_${ten}_${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.xlsx`;
  const file=new File([buildXlsx(rows)], name, {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  if (navigator.canShare && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file], title:name}); return true; }
    catch(e){ if (e.name==="AbortError") return false; }
  }
  const a=document.createElement("a"); a.href=URL.createObjectURL(file); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
  return true;
}
function markSent(rows){
  const ids=new Set(rows.map(r=>r.id));
  records.forEach(r=>{ if(ids.has(r.id)) r.sent=true; });
  saveRecords(); renderList(); refreshSync();
}
// Gửi ngay: file Excel gồm các dòng CHƯA gửi
$("btnSync").onclick=async()=>{
  const rows=records.filter(x=>x.loai===loai && !x.sent);
  if (!rows.length){ toast("Không còn dòng nào chưa gửi. Muốn gửi lại cả danh sách: bấm biểu tượng chia sẻ ở trên."); return; }
  if (await shareRows(rows, "MOI")){ markSent(rows); toast(`Đã gửi ${rows.length} dòng`); }
  if (API_URL) syncNow();
};
// Chia sẻ toàn bộ danh sách của nghiệp vụ
$("btnShareAll").onclick=async()=>{
  const rows=records.filter(x=>x.loai===loai);
  if (!rows.length){ toast("Chưa có dữ liệu"); return; }
  if (await shareRows(rows, "TOANBO")){ markSent(rows); toast(`Đã gửi toàn bộ ${rows.length} dòng`); }
};
// Xoá toàn bộ: chỉ cho xoá khi TẤT CẢ đã gửi
$("btnTrash").onclick=async()=>{
  const rows=records.filter(x=>x.loai===loai);
  if (!rows.length){ toast("Danh sách đang trống"); return; }
  const unsent=rows.filter(r=>!r.sent).length;
  if (unsent){ await ask("Bạn không xoá được.", `Còn ${unsent} dòng chưa gửi. Hãy bấm "Gửi ngay" trước.`, {yes:null}); return; }
  if (await ask("Bạn có đồng ý xoá file không?", `Xoá ${rows.length} dòng ${LOAI[loai]} khỏi máy.`, {yes:"Xác nhận", no:"Huỷ"})){
    records=records.filter(x=>x.loai!==loai); rebuildIdx(); saveRecords(); renderList(); refreshSync(); toast("Đã xoá");
  }
};

// ---------- Đồng bộ Google Sheets ----------
let syncing=false, lastErr="";
function refreshSync(){
  const inLoai = (cur==="scan"||cur==="list") && loai;
  const pend=records.filter(r=>!r.sent && (!inLoai || r.loai===loai)).length;
  const bar=$("syncBar");
  if (API_PROBLEM) bar.textContent = `⚠︎ Không gửi Google Sheets: ${API_PROBLEM}. Dữ liệu vẫn gửi bằng Excel qua nút Gửi ngay.`;
  else if (!API_URL) bar.textContent = pend ? `⏳ ${pend} dòng ${inLoai?LOAI[loai]+" ":""}chưa gửi — vào Danh sách, bấm Gửi ngay` : `✅ ${inLoai?LOAI[loai]+": ":""}không có dòng nào chưa gửi`;
  else if (syncing) bar.textContent="⇪ Đang gửi…";
  else if (pend===0) bar.textContent="✅ Đã gửi hết lên Google Sheets";
  else bar.textContent=`⏳ ${pend} dòng chờ gửi${lastErr?" · lỗi: "+lastErr:""}${navigator.onLine?"":" · mất mạng"}`;
  renderBadges();
}
function renderBadges(){
  Object.keys(LOAI).forEach(k=>{
    const b=$("b-"+k); if(!b) return;
    const p=records.filter(r=>r.loai===k && !r.sent).length;
    b.hidden = p===0; b.textContent = p+" chờ gửi";
  });
}
// Gom các lần quét liên tiếp thành 1 lần gửi (đỡ gọi Google nhiều lần khi quét nhanh)
let syncTimer=null;
function scheduleSync(){ refreshSync(); clearTimeout(syncTimer); syncTimer=setTimeout(syncNow, 1200); }
async function syncNow(){
  refreshSync();
  if (syncing || !API_URL || !navigator.onLine) return;
  const pend=records.filter(r=>!r.sent).slice(0,200);
  if (!pend.length) return;
  syncing=true; refreshSync();
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(), 20000);
    const res=await fetch(API_URL,{method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
      credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer", signal:ctl.signal,
      body:JSON.stringify({token:CFG.TOKEN, rows:pend.map(({sent,...r})=>r)})});
    clearTimeout(to);
    const j=await res.json();
    if (!j || j.ok!==true) throw new Error(clean(j && j.error, 60)||"máy chủ từ chối");
    // chỉ nhận ID đúng là của các dòng vừa gửi
    const sentIds=new Set(pend.map(r=>r.id));
    const okIds=new Set((Array.isArray(j.saved)?j.saved:[]).filter(x=>typeof x==="string" && sentIds.has(x)));
    records.forEach(r=>{ if(okIds.has(r.id)) r.sent=true; });
    saveRecords(); lastErr="";
  }catch(e){ lastErr=(e.message||"không kết nối được").slice(0,60); }
  syncing=false; refreshSync();
  if (cur==="list") renderList();
  if (cur==="scan") updateLast();
  if (!lastErr && records.some(r=>!r.sent)) setTimeout(syncNow, 300); // còn lô sau
}
window.addEventListener("online", syncNow);
window.addEventListener("offline", refreshSync);
document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible") syncNow(); else stopScan(); });
setInterval(syncNow, 30000);

// ---------- Khởi động ----------
$("fastMode").checked = !!settings.fast;
// Tự kiểm tra đủ file trên máy chủ (hay quên upload khi cập nhật)
const REQUIRED_FILES = ["config.js","app.js","app.css","xlsx-lite.js","scan-worker.js","zxing-reader.js","zxing_reader.wasm","manifest.webmanifest","sw.js"];
let missingFiles = [];
async function checkFiles(){
  if (!navigator.onLine) return;
  const miss = [];
  await Promise.all(REQUIRED_FILES.map(f => fetch(f+"?check="+Date.now(), {method:"HEAD", cache:"no-store"})
    .then(r => { if (!r.ok) miss.push(f); }).catch(()=>{})));
  missingFiles = miss.sort();
  if (miss.length){
    const bar=$("fileWarn"); bar.hidden=false;
    bar.textContent = "⛔ Trên GitHub đang THIẾU file: " + missingFiles.join(", ") + ". App sẽ không quét được cho tới khi upload đủ.";
  }
}
checkFiles();
refreshSync(); syncNow();
if (!settings.name) show("set");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
