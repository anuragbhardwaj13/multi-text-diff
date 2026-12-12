import { h, download, btn, fileButton, toast, seg, status, kv, debounce, fmtBytes } from "../ui.js";
import { ratio } from "./convert.js";

/** Drop zone that also takes a pasted image. Returns { node, off }. */
function imageInput(label, onImage, { paste = true } = {}) {
  const take = async (file) => {
    if (!file) return;
    const img = new Image(), url = URL.createObjectURL(file);
    img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); return toast("That file isn't an image this browser can open"); }
    if (!img.naturalWidth) return toast("That image has no size");
    onImage(img, file);
  };
  const node = h("div", { class: "dropzone" }, label, fileButton("Choose image", "image/*", take), paste ? h("span", { class: "muted small" }, "or drop it here, or paste a screenshot") : null);
  node.addEventListener("dragover", (e) => { e.preventDefault(); node.classList.add("drop"); });
  node.addEventListener("dragleave", () => node.classList.remove("drop"));
  node.addEventListener("drop", (e) => { e.preventDefault(); node.classList.remove("drop"); take(e.dataTransfer.files[0]); });
  const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); take(f); } };
  if (paste) document.addEventListener("paste", onPaste);
  return { node, off: () => document.removeEventListener("paste", onPaste) };
}
const copyCanvas = async (cv) => {
  try { await navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise((r) => cv.toBlob(r)) })]); toast("Image copied"); } catch { toast("This browser can't copy images. Use Download."); }
};

// ── Screenshot marker ─────────────────────────────────────────────

export function annotate(el) {
  let base = null, shapes = [], undo = [], tool = "arrow", color = "#e11d48", cur = null;
  const cv = h("canvas", { class: "shot" }), g = cv.getContext("2d");
  const wrap = h("div", { class: "shot-wrap", hidden: true }, cv);
  const unit = () => Math.max(2, Math.max(cv.width, cv.height) / 400);
  const rect = (s) => [Math.min(s.x, s.x2), Math.min(s.y, s.y2), Math.abs(s.x2 - s.x), Math.abs(s.y2 - s.y)];
  const paint = (s) => {
    const u = unit();
    g.save(); g.lineWidth = u * 1.5; g.lineCap = g.lineJoin = "round"; g.strokeStyle = g.fillStyle = s.color;
    if (s.t === "box") g.strokeRect(...rect(s));
    else if (s.t === "hide") { g.fillStyle = "#111"; g.fillRect(...rect(s)); }
    else if (s.t === "mark") { g.globalCompositeOperation = "multiply"; g.fillStyle = "#ffe600"; g.fillRect(...rect(s)); }
    else if (s.t === "pen") { g.beginPath(); s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
    else if (s.t === "arrow") {
      const a = Math.atan2(s.y2 - s.y, s.x2 - s.x), k = u * 7, bx = s.x2 - Math.cos(a) * k * 0.8, by = s.y2 - Math.sin(a) * k * 0.8;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(bx, by); g.stroke();
      g.beginPath(); g.moveTo(s.x2, s.y2); g.lineTo(s.x2 - Math.cos(a - 0.45) * k, s.y2 - Math.sin(a - 0.45) * k); g.lineTo(s.x2 - Math.cos(a + 0.45) * k, s.y2 - Math.sin(a + 0.45) * k); g.fill();
    } else if (s.t === "num") {
      const r = u * 6; g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.fill(); g.fillStyle = "#fff"; g.font = `700 ${r * 1.2}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s.n, s.x, s.y + r * 0.06);
    } else if (s.t === "text") {
      const z = u * 9; g.font = `600 ${z}px sans-serif`; g.textBaseline = "top"; g.lineWidth = z * 0.22; g.strokeStyle = "#fff"; g.strokeText(s.text, s.x, s.y); g.fillText(s.text, s.x, s.y);
    } else if (s.t === "crop") { const [x, y, w, hh] = rect(s); g.fillStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.rect(0, 0, cv.width, cv.height); g.rect(x, y, w, hh); g.fill("evenodd"); }
    g.restore();
  };
  const draw = () => { if (!base) return; cv.width = base.naturalWidth || base.width; cv.height = base.naturalHeight || base.height; g.drawImage(base, 0, 0); shapes.forEach(paint); if (cur) paint(cur); };
  const save = () => { undo.push([base, shapes.slice()]); if (undo.length > 50) undo.shift(); };
  const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(cv.width, (e.clientX - r.left) * cv.width / r.width)), Math.max(0, Math.min(cv.height, (e.clientY - r.top) * cv.height / r.height))]; };
  const typeAt = (x, y) => {
    const r = cv.getBoundingClientRect(), k = r.width / cv.width;
    const i = h("input", { class: "field shot-text", type: "text", placeholder: "Type, then Enter", style: { left: `${x * k + cv.offsetLeft}px`, top: `${y * k + cv.offsetTop}px` } });
    let done = false;
    const end = (ok) => { if (done) return; done = true; const v = i.value.trim(); i.remove(); if (ok && v) { save(); shapes.push({ t: "text", x, y, text: v, color }); draw(); } };
    i.addEventListener("keydown", (e) => { if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); });
    i.addEventListener("blur", () => end(true));
    wrap.append(i); setTimeout(() => i.focus());
  };
  cv.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const [x, y] = at(e);
    if (tool === "text") { e.preventDefault(); return typeAt(x, y); }
    if (tool === "num") { save(); shapes.push({ t: "num", x, y, color, n: shapes.filter((s) => s.t === "num").length + 1 }); return draw(); }
    cv.setPointerCapture(e.pointerId);
    cur = { t: tool, x, y, x2: x, y2: y, color, pts: [[x, y]] };
  });
  cv.addEventListener("pointermove", (e) => { if (!cur) return; [cur.x2, cur.y2] = at(e); cur.pts.push([cur.x2, cur.y2]); draw(); });
  cv.addEventListener("pointercancel", () => { cur = null; draw(); });
  cv.addEventListener("pointerup", () => {
    const s = cur; cur = null;
    if (!s) return;
    const [x, y, w, hh] = rect(s).map(Math.round), small = s.t === "pen" ? s.pts.length < 3 : s.t === "arrow" ? Math.hypot(w, hh) < 6 : w < 4 || hh < 4;
    if (small) return draw();
    save();
    if (s.t === "crop") { draw(); const c = h("canvas"); c.width = w; c.height = hh; c.getContext("2d").drawImage(cv, x, y, w, hh, 0, 0, w, hh); base = c; shapes = []; } else shapes.push(s);
    draw();
  });
  const back = () => { const u = undo.pop(); if (u) { [base, shapes] = u; draw(); } };
  const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && base && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); back(); } };
  document.addEventListener("keydown", onKey);
  const need = (f) => () => (base ? f() : toast("Add a screenshot first"));
  const inp = imageInput("Add a screenshot", (img) => { if (base) save(); base = img; shapes = []; wrap.hidden = false; bar.hidden = false; inp.node.classList.add("slim"); draw(); });
  const col = h("input", { type: "color", value: color, "aria-label": "Colour", class: "colorpick", oninput: (e) => { color = e.target.value; } });
  const bar = h("div", { class: "opts", hidden: true }, seg([["arrow", "Arrow"], ["box", "Box"], ["text", "Text"], ["num", "Steps 1 2 3"], ["pen", "Pen"], ["mark", "Highlight"], ["hide", "Black out"], ["crop", "Crop"]], tool, (v) => { tool = v; }), col,
    btn("Undo", back, "ghost"), btn("Download", need(() => cv.toBlob((b) => download(b, "screenshot.png"))), "ghost"), btn("Copy image", need(() => copyCanvas(cv))));
  el.append(inp.node, bar, wrap, h("p", { class: "muted small" }, "Black out paints solid over the pixels, so what's underneath isn't in the image you save."));
  return () => { inp.off(); document.removeEventListener("keydown", onKey); };
}

// ── Image compare ─────────────────────────────────────────────────

export function compareImages(el) {
  const im = [null, null];
  let mode = "slide", pos = 50, tol = 10;
  const cv = h("canvas", { class: "shot", style: { cursor: "default" } }), g = cv.getContext("2d", { willReadFrequently: true }), s = status();
  const slider = h("input", { type: "range", min: 0, max: 100, value: 50, "aria-label": "Position", style: { width: "100%" }, oninput: () => { if (mode === "diff") tol = +slider.value; else pos = +slider.value; draw(); } });
  const hint = h("span", { class: "muted small" });
  const px = (img, w, hh) => { const c = h("canvas"); c.width = w; c.height = hh; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, hh).data; };
  const draw = () => {
    if (!im[0] || !im[1]) return;
    const w = Math.max(im[0].naturalWidth, im[1].naturalWidth), hh = Math.max(im[0].naturalHeight, im[1].naturalHeight);
    out.hidden = false; cv.width = w; cv.height = hh;
    if (mode === "slide") {
      const x = w * pos / 100;
      g.drawImage(im[1], 0, 0); g.save(); g.beginPath(); g.rect(0, 0, x, hh); g.clip(); g.clearRect(0, 0, x, hh); g.drawImage(im[0], 0, 0); g.restore(); g.fillStyle = "#e11d48"; g.fillRect(x - w / 800, 0, Math.max(2, w / 400), hh);
      hint.textContent = "Left is A, right is B";
    } else if (mode === "fade") { g.drawImage(im[0], 0, 0); g.globalAlpha = pos / 100; g.drawImage(im[1], 0, 0); g.globalAlpha = 1; hint.textContent = "Slide from A to B"; }
    hint.textContent = mode === "diff" ? `Ignore differences below ${tol}%` : hint.textContent;
    const size = im[0].naturalWidth !== im[1].naturalWidth || im[0].naturalHeight !== im[1].naturalHeight ? ` · sizes differ: A ${im[0].naturalWidth}×${im[0].naturalHeight}, B ${im[1].naturalWidth}×${im[1].naturalHeight}` : "";
    if (mode !== "diff") return s.set(size.slice(3), size ? "warn" : "");
    const a = px(im[0], w, hh), b = px(im[1], w, hh), out8 = g.createImageData(w, hh), o = out8.data, lim = tol / 100 * 255;
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
      if (d > lim) { n++; o[i] = 225; o[i + 1] = 29; o[i + 2] = 72; } else o[i] = o[i + 1] = o[i + 2] = 205 + (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) * 0.18;
      o[i + 3] = 255;
    }
    g.putImageData(out8, 0, 0);
    const pc = n / (w * hh) * 100;
    s.set((n ? `${n.toLocaleString("en")} pixels differ (${pc < 0.01 ? "under 0.01" : pc.toFixed(2)}%)` : `No differences above ${tol}%`) + size, n || size ? "warn" : "ok");
  };
  const slot = (i, name) => {
    const pv = h("div", { class: "thumb" });
    const x = imageInput(name, (img, f) => { im[i] = img; pv.replaceChildren(h("img", { src: img.src, alt: name }), h("span", { class: "muted small" }, `${f.name} · ${img.naturalWidth}×${img.naturalHeight}`)); draw(); }, { paste: false });
    x.node.append(pv);
    return x.node;
  };
  const out = h("div", { hidden: true }, h("div", { class: "opts" }, seg([["slide", "Slider"], ["fade", "Fade"], ["diff", "Differences"]], mode, (v) => { mode = v; slider.value = v === "diff" ? tol : pos; draw(); }), hint), slider, s, h("div", { class: "shot-wrap" }, cv));
  el.append(h("div", { class: "grid2" }, slot(0, "A: design or before"), slot(1, "B: build or after")), out);
}

// ── Resize / convert ──────────────────────────────────────────────

export function resizeImage(el) {
  let img = null, file = null, blob = null, st = { w: 0, h: 0, fmt: "image/webp", q: 82 }, run = 0;
  const pv = h("img", { class: "preview", alt: "Result" }), info = h("div", { class: "block" }), body = h("div", { hidden: true });
  const W = h("input", { class: "field", type: "number", min: 1, style: { width: "90px" }, "aria-label": "Width" }), H = h("input", { class: "field", type: "number", min: 1, style: { width: "90px" }, "aria-label": "Height" });
  const q = h("input", { type: "range", min: 10, max: 100, value: st.q }), ql = h("span", { class: "muted" });
  const go = debounce(() => {
    if (!img || !st.w || !st.h) return;
    if (st.w > 12000 || st.h > 12000) return toast("Keep each side under 12,000 pixels");
    const id = ++run, c = h("canvas"); c.width = st.w; c.height = st.h;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
    if (st.fmt === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, st.w, st.h); }
    g.drawImage(img, 0, 0, st.w, st.h);
    ql.textContent = st.fmt === "image/png" ? "PNG is lossless" : `${st.q}%`; q.hidden = st.fmt === "image/png";
    c.toBlob((b) => {
      if (id !== run) return;
      if (!b) return toast("The image is too big for this browser");
      blob = b; URL.revokeObjectURL(pv.src); pv.src = URL.createObjectURL(b);
      const d = Math.round((1 - b.size / file.size) * 100);
      info.replaceChildren(kv([["Before", `${img.naturalWidth} × ${img.naturalHeight}, ${fmtBytes(file.size)}`, false], ["After", `${st.w} × ${st.h}, ${fmtBytes(b.size)} (${d >= 0 ? `${d}% smaller` : `${-d}% bigger`})`, false], b.type !== st.fmt ? ["Note", `This browser can't write that format, so it's ${b.type}`, false] : null]));
    }, st.fmt, st.q / 100);
  }, 120);
  const setW = (w) => { st.w = Math.max(1, Math.round(w)); st.h = Math.max(1, Math.round(st.w * img.naturalHeight / img.naturalWidth)); W.value = st.w; H.value = st.h; go(); };
  W.addEventListener("input", () => { if (+W.value > 0) { st.w = Math.round(+W.value); st.h = Math.max(1, Math.round(st.w * img.naturalHeight / img.naturalWidth)); H.value = st.h; go(); } });
  H.addEventListener("input", () => { if (+H.value > 0) { st.h = Math.round(+H.value); st.w = Math.max(1, Math.round(st.h * img.naturalWidth / img.naturalHeight)); W.value = st.w; go(); } });
  q.addEventListener("input", () => { st.q = +q.value; go(); });
  const inp = imageInput("Add an image", (i, f) => { img = i; file = f; body.hidden = false; inp.node.classList.add("slim"); setW(i.naturalWidth); });
  body.append(h("div", { class: "opts" }, W, "×", H, ...[100, 75, 50, 25].map((p) => btn(`${p}%`, () => setW(img.naturalWidth * p / 100), "tiny ghost")), seg([["image/webp", "WebP"], ["image/jpeg", "JPG"], ["image/png", "PNG"]], st.fmt, (v) => { st.fmt = v; go(); }), h("span", { class: "opt" }, "Quality", q, ql),
    btn("Download", () => blob && download(blob, `${file.name.replace(/\.[^.]+$/, "") || "image"}-${st.w}x${st.h}.${blob.type.split("/")[1].replace("jpeg", "jpg")}`))), info, h("div", { class: "shot-wrap" }, pv));
  el.append(inp.node, body, h("p", { class: "muted small" }, "Saving again removes hidden data such as the GPS location. Animated images keep only the first frame."));
  return inp.off;
}

// ── Contrast ──────────────────────────────────────────────────────

const parseColor = (s) => { const c = h("canvas"); c.width = c.height = 1; const g = c.getContext("2d"); if (!s.trim() || !CSS.supports("color", s.trim())) return null; g.fillStyle = s.trim(); g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return d[3] === 255 ? [d[0], d[1], d[2]] : null; };
const toHex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
/** Closest shade of `fg` (mixed towards black or white) that reaches `want` against `bg`. */
export function nearestPassing(fg, bg, want) {
  for (let i = 0; i <= 100; i++) {
    for (const end of [0, 255]) { const c = fg.map((x) => Math.round(x + (end - x) * i / 100)); if (ratio(c, bg) >= want) return c; }
  }
  return null;
}
export function contrast(el, ctx) {
  const st = ctx.store, mk = (k, d) => h("input", { class: "field", type: "text", spellcheck: false, value: st.get(k, d), style: { width: "140px" } });
  const f = mk("f", "#8a8a8a"), b = mk("b", "#ffffff"), out = h("div");
  const pick = (t) => { const p = h("input", { type: "color", class: "colorpick", oninput: () => { t.value = p.value; run(); } }); t.pick = p; return p; };
  const run = () => {
    st.set("f", f.value); st.set("b", b.value);
    const x = parseColor(f.value), y = parseColor(b.value);
    if (!x || !y) { const s = status(); s.set(`I can't read the ${!x ? "text" : "background"} colour. Use a solid one, like #1a73e8 or navy.`, "err"); return out.replaceChildren(s); }
    f.pick.value = toHex(x); b.pick.value = toHex(y);
    const r = ratio(x, y), pill = (n) => h("span", { class: `tag ${r >= n ? "pill-ok" : "pill-err"}` }, r >= n ? "Pass" : "Fail");
    const fix = r < 4.5 ? nearestPassing(x, y, 4.5) : null;
    out.replaceChildren(h("div", { class: "contrast-demo", style: { background: toHex(y), color: toHex(x) } }, h("b", {}, "Pay ₹499"), h("span", {}, "This is what normal text looks like with these two colours.")),
      h("div", { class: "stat-grid" }, h("div", { class: "stat" }, h("b", {}, `${(Math.floor(r * 100) / 100).toFixed(2)} : 1`), h("span", {}, "Contrast"))),
      h("div", { class: "block" }, kv([["Normal text, AA (4.5)", pill(4.5), false], ["Large text, AA (3)", pill(3), false], ["Icons and buttons (3)", pill(3), false], ["Normal text, AAA (7)", pill(7), false], ["Large text, AAA (4.5)", pill(4.5), false]])),
      ...(fix ? [h("div", { class: "opts", style: { marginTop: "12px" } }, h("span", {}, `Nearest text colour that passes AA: `), h("span", { class: "tag", style: { background: toHex(y), color: toHex(fix) } }, toHex(fix)), btn("Use it", () => { f.value = toHex(fix); run(); }, "tiny"))] : []));
  };
  el.append(h("div", { class: "opts" }, h("label", { class: "opt" }, "Text", pick(f), f), h("label", { class: "opt" }, "Background", pick(b), b), btn("Swap", () => { [f.value, b.value] = [b.value, f.value]; run(); }, "ghost")), out);
  [f, b].forEach((i) => i.addEventListener("input", debounce(run, 60)));
  run();
}
