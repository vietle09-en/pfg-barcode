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

onmessage = async (e) => {
  const m = e.data;
  if (m.type === "cfg") { opts = { ...opts, ...m.opts }; return; }
  if (m.type !== "frame") return;
  const t0 = performance.now();
  try {
    const res = await ZXingWASM.readBarcodes(m.img, opts);
    const hit = res.find(r => r.isValid && r.text);
    postMessage({ type: "result", text: hit ? hit.text : null, format: hit ? hit.format : null, ms: performance.now() - t0 });
  } catch (err) {
    postMessage({ type: "result", text: null, error: String(err), ms: performance.now() - t0 });
  }
};
