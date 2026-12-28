// Luồng giải mã riêng: zxing-cpp (WebAssembly). Màn hình không bị đơ khi đang giải mã.
importScripts("zxing-reader.js");

let opts = { tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 1, formats: [] };

ZXingWASM.prepareZXingModule({
  overrides: {
    locateFile: (path, prefix) =>
      path.endsWith(".wasm") ? new URL("zxing_reader.wasm", self.location.href).href : prefix + path,
  },
  fireImmediately: true,
}).then(() => postMessage({ type: "ready" }))
  .catch(err => postMessage({ type: "fail", error: String(err) }));

// Khung hình camera (VideoFrame): chỉ lấy mặt phẳng sáng tối Y rồi trải thành ảnh xám cho bộ giải mã
let buf = null;
async function anhTuKhung(vf, rect) {
  try {
    const n = vf.allocationSize({ rect });
    if (!buf || buf.length !== n) buf = new Uint8Array(n);
    const [y] = await vf.copyTo(buf, { rect });
    const w = rect.width, h = rect.height, px = new Uint32Array(w * h);
    for (let r = 0, o = 0; r < h; r++) for (let i = y.offset + r * y.stride, e = i + w; i < e; i++) px[o++] = 0xff000000 | (buf[i] * 0x010101);
    return new ImageData(new Uint8ClampedArray(px.buffer), w, h);
  } finally { vf.close(); }
}

onmessage = async (e) => {
  const m = e.data;
  if (m.type === "cfg") { opts = { ...opts, ...m.opts }; return; }
  if (m.type !== "frame") return;
  let t0 = performance.now();
  try {
    let img = m.img;
    if (m.vf) {
      try { img = await anhTuKhung(m.vf, m.rect); }
      catch (err) { postMessage({ type: "result", text: null, vfErr: true, ms: 0 }); return; }
    }
    t0 = performance.now();   // ms = riêng thời gian giải mã
    const res = await ZXingWASM.readBarcodes(img, opts);
    const hit = res.find(r => r.isValid && r.text);
    postMessage({ type: "result", text: hit ? hit.text : null, format: hit ? hit.format : null, ms: performance.now() - t0 });
  } catch (err) {
    postMessage({ type: "result", text: null, error: String(err), ms: performance.now() - t0 });
  }
};
