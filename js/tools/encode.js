import { h, esc, transform, codeArea, pane, btn, copy, download, debounce, status, kv, readFile, fmtBytes, fileButton, table, toast } from "../ui.js";
import { highlightJSON } from "./json.js";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

export const b64encode = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const b64decode = (str) => {
  let s = str.replace(/^data:[^,]*,/, "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

// ── Base64 ────────────────────────────────────────────────────────

export function base64(el, ctx) {
  transform(el, ctx, {
    sampleText: "Hello, नमस्ते 👋 — {\"userId\":8812}",
    defaults: { mode: "enc", url: false, wrap: false },
    options: [
      { id: "mode", type: "seg", choices: [["enc", "Encode"], ["dec", "Decode"]] },
      { id: "url", type: "check", label: "URL-safe (- _ no padding)", when: (o) => o.mode === "enc" },
      { id: "wrap", type: "check", label: "Wrap at 76 (MIME)", when: (o) => o.mode === "enc" },
    ],
    run(s, o) {
      if (o.mode === "enc") {
        let r = b64encode(enc.encode(s));
        if (o.url) r = r.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        if (o.wrap) r = r.replace(/.{76}/g, "$&\n");
        return { text: r, info: `${enc.encode(s).length} bytes → ${r.length} chars` };
      }
      let bytes;
      try { bytes = b64decode(s); } catch { return { error: "Not valid Base64" }; }
      try {
        return { text: dec.decode(bytes), info: `${bytes.length} bytes decoded as UTF-8` };
      } catch {
        return { text: toHex(bytes).replace(/(..)/g, "$1 ").trim(), info: `${bytes.length} bytes — not UTF-8 text, shown as hex. Use Base64 ↔ File to download it.` };
      }
    },
  });
}

// ── Base64 ↔ File ─────────────────────────────────────────────────

const MAGIC = [
  ["89504e47", "image/png", "png"], ["ffd8ff", "image/jpeg", "jpg"], ["47494638", "image/gif", "gif"], ["52494646", "image/webp", "webp"],
  ["25504446", "application/pdf", "pdf"], ["504b0304", "application/zip", "zip"], ["1f8b", "application/gzip", "gz"],
  ["3c3f786d6c", "application/xml", "xml"], ["3c737667", "image/svg+xml", "svg"], ["7b", "application/json", "json"], ["000000", "video/mp4", "mp4"],
];
const sniff = (bytes) => {
  const hx = toHex(bytes.subarray(0, 8));
  return MAGIC.find(([m]) => hx.startsWith(m)) || ["", "application/octet-stream", "bin"];
};

export function base64File(el, ctx) {
  // File → Base64
  const outB64 = codeArea({ readonly: true, placeholder: "Choose or drop a file above" });
  outB64.classList.add("short", "wrap");
  const info = status();
  const prev = h("div");
  let dataUri = "", raw = "";
  const asUri = { v: true };
  const show = () => { outB64.value = asUri.v ? dataUri : raw; };
  const drop = h("label", { class: "pane-body", style: { display: "grid", placeItems: "center", minHeight: "120px", border: "1px dashed var(--line-strong)", margin: "12px", borderRadius: "6px", cursor: "pointer", color: "var(--muted)" } },
    "Drop a file here or click to choose",
    h("input", { type: "file", hidden: true, onchange: (e) => load(e.target.files[0]) }));
  drop.addEventListener("dragover", (e) => e.preventDefault());
  drop.addEventListener("drop", (e) => { e.preventDefault(); load(e.dataTransfer.files[0]); });
  async function load(f) {
    if (!f) return;
    dataUri = await readFile(f, "dataURL");
    raw = dataUri.slice(dataUri.indexOf(",") + 1);
    show();
    info.set(`${f.name} · ${f.type || "unknown type"} · ${fmtBytes(f.size)} → ${raw.length.toLocaleString()} Base64 chars`, "ok");
    prev.replaceChildren(f.type.startsWith("image/") ? h("img", { src: dataUri, style: { maxWidth: "100%", maxHeight: "220px", margin: "12px", border: "1px solid var(--line)" } }) : "");
  }
  const left = pane("File → Base64", h("div", { class: "out-col" }, drop, prev, outB64, info), [
    h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: true, onchange: (e) => { asUri.v = e.target.checked; show(); } }), "Data URI"),
    btn("Copy", () => copy(outB64.value), "tiny"),
  ]);

  // Base64 → File
  const inB64 = codeArea({ placeholder: "Paste Base64 or a data: URI" });
  inB64.classList.add("short", "wrap");
  const info2 = status();
  const prev2 = h("div");
  let blob = null, ext = "bin";
  const decode = () => {
    blob = null;
    prev2.replaceChildren();
    if (!inB64.value.trim()) { info2.set(""); return; }
    try {
      const bytes = b64decode(inB64.value);
      const declared = inB64.value.match(/^data:([^;,]+)/)?.[1];
      const [, mime, e] = sniff(bytes);
      const type = declared || mime;
      ext = (MAGIC.find(([, m]) => m === type) || [, , e])[2];
      blob = new Blob([bytes], { type });
      info2.set(`${fmtBytes(bytes.length)} · detected ${type}`, "ok");
      if (type.startsWith("image/")) prev2.append(h("img", { src: URL.createObjectURL(blob), style: { maxWidth: "100%", maxHeight: "220px", margin: "12px", border: "1px solid var(--line)" } }));
      else if (type === "application/pdf") prev2.append(h("iframe", { src: URL.createObjectURL(blob), style: { width: "100%", height: "320px", border: 0 } }));
    } catch {
      info2.set("Not valid Base64", "err");
    }
  };
  inB64.addEventListener("input", debounce(decode, 200));
  const right = pane("Base64 → File", h("div", { class: "out-col" }, inB64, prev2, info2), [
    btn("Download", () => (blob ? download(blob, `decoded.${ext}`) : toast("Nothing to download")), "tiny"),
  ]);
  el.append(h("div", { class: "panes" }, left, right));
}

// ── URL ───────────────────────────────────────────────────────────

export function url(el, ctx) {
  transform(el, ctx, {
    sampleText: "https://api.example.com/v1/search?q=hello world&city=Gurugram&tags=kyc,priority&name=Asha Verma",
    defaults: { mode: "enc", kind: "component", plus: false },
    options: [
      { id: "mode", type: "seg", choices: [["enc", "Encode"], ["dec", "Decode"]] },
      { id: "kind", type: "select", label: "Scope", choices: [["component", "Component (encodeURIComponent)"], ["uri", "Whole URL (encodeURI)"], ["all", "Every character"]], when: (o) => o.mode === "enc" },
      { id: "plus", type: "check", label: "Spaces as +", when: (o) => o.mode === "enc" },
    ],
    run(s, o) {
      if (o.mode === "dec") {
        try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch (e) { return { error: "Malformed percent-encoding" }; }
      }
      let r = o.kind === "uri" ? encodeURI(s) : o.kind === "all" ? [...enc.encode(s)].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join("") : encodeURIComponent(s);
      if (o.plus) r = r.replace(/%20/g, "+");
      return r;
    },
  });
}

// ── JWT ───────────────────────────────────────────────────────────

const rel = (sec) => {
  const d = sec * 1000 - Date.now();
  const a = Math.abs(d) / 1000;
  const u = a < 60 ? [a, "s"] : a < 3600 ? [a / 60, "min"] : a < 86400 ? [a / 3600, "h"] : [a / 86400, "d"];
  return `${d < 0 ? "" : "in "}${Math.round(u[0])} ${u[1]}${d < 0 ? " ago" : ""}`;
};

export function jwt(el, ctx) {
  const st = ctx.store;
  const sample = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI4ODEyIiwibmFtZSI6IkFzaGEgVmVybWEiLCJyb2xlIjoicWEiLCJpYXQiOjE3OTY0NzA0MDAsImV4cCI6NDEwMjQ0NDgwMH0.27aNC4U_IT1t6hTLi_uQfIoP5mJeItZ12wb7ILthNE4"; // HS256, secret: your-256-bit-secret
  const input = codeArea({ placeholder: "Paste a JWT (with or without “Bearer ”)", value: st.get("input", "") });
  input.classList.add("short", "wrap");
  const secret = h("input", { class: "field", type: "text", placeholder: "HMAC secret to verify (HS256/384/512) — optional", style: { flex: 1, minWidth: "240px" }, value: st.get("secret", "") });
  const out = h("div");
  const s = status();
  const run = async () => {
    st.set("input", input.value);
    st.set("secret", secret.value);
    const tok = input.value.trim().replace(/^Bearer\s+/i, "");
    out.replaceChildren();
    if (!tok) { s.set(""); return; }
    const parts = tok.split(".");
    if (parts.length < 2) { s.set("A JWT has three dot-separated parts.", "err"); return; }
    let head, body;
    try {
      head = JSON.parse(dec.decode(b64decode(parts[0])));
      body = JSON.parse(dec.decode(b64decode(parts[1])));
    } catch { s.set("Couldn't decode the header or payload as JSON.", "err"); return; }
    const now = Date.now() / 1000;
    const claims = [];
    for (const k of ["iat", "nbf", "exp", "auth_time"]) if (typeof body[k] === "number") claims.push([k, `${new Date(body[k] * 1000).toISOString()} (${rel(body[k])})`]);
    for (const k of ["iss", "sub", "aud", "jti", "scope", "azp"]) if (body[k] != null) claims.push([k, typeof body[k] === "string" ? body[k] : JSON.stringify(body[k])]);
    let state = "ok", msg = "Decoded";
    if (typeof body.exp === "number" && body.exp < now) { state = "err"; msg = `Expired ${rel(body.exp)}`; }
    else if (typeof body.nbf === "number" && body.nbf > now) { state = "warn"; msg = `Not valid yet (nbf ${rel(body.nbf)})`; }
    else if (typeof body.exp === "number") msg = `Valid — expires ${rel(body.exp)}`;

    if (secret.value && /^HS(256|384|512)$/.test(head.alg)) {
      const hash = `SHA-${head.alg.slice(2)}`;
      const key = await crypto.subtle.importKey("raw", enc.encode(secret.value), { name: "HMAC", hash }, false, ["sign"]);
      const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${parts[0]}.${parts[1]}`)));
      const ok = b64encode(sig).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") === parts[2];
      msg += ok ? " · signature verified ✓" : " · signature does NOT match this secret";
      if (!ok) state = "err";
    } else if (secret.value) msg += ` · can't verify ${head.alg} with a shared secret`;
    s.set(msg, state);

    const block = (title, obj) => h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, title), btn("Copy", () => copy(JSON.stringify(obj, null, 2)), "tiny ghost")),
      h("pre", { class: "rich", style: { minHeight: 0, margin: 0 }, html: highlightJSON(JSON.stringify(obj, null, 2)) }));
    out.append(
      h("div", { class: "grid2" }, block(`Header · ${head.alg || "?"}`, head), block("Payload", body)),
      claims.length ? h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Claims")), kv(claims)) : "",
    );
  };
  const deb = debounce(run, 150);
  input.addEventListener("input", deb);
  secret.addEventListener("input", deb);
  el.append(
    pane("Token", h("div", { class: "out-col" }, input, s), [btn("Sample", () => { input.value = sample; run(); }, "tiny ghost"), btn("Clear", () => { input.value = ""; run(); }, "tiny ghost")]),
    h("div", { class: "opts", style: { marginTop: "12px" } }, secret),
    out,
    h("p", { class: "muted small" }, "Decoding happens in this tab. The token is never sent anywhere."),
  );
  run();
}

// ── Hash ──────────────────────────────────────────────────────────

export function md5(bytes) {
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32);
  const len = bytes.length;
  const n = (((len + 8) >> 6) + 1) * 16;
  const w = new Uint32Array(n);
  for (let i = 0; i < len; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8);
  w[len >> 2] |= 0x80 << ((len % 4) * 8);
  w[n - 2] = (len * 8) >>> 0;
  w[n - 1] = Math.floor(len / 0x20000000);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let blk = 0; blk < n; blk += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + w[blk + g]) >>> 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      A = D; D = C; C = B;
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  return [a0, b0, c0, d0].map((x) => [0, 8, 16, 24].map((s) => ((x >>> s) & 255).toString(16).padStart(2, "0")).join("")).join("");
}

export function hash(el, ctx) {
  const st = ctx.store;
  const input = codeArea({ placeholder: "Text to hash — or open a file", value: st.get("input", "hello world") });
  input.classList.add("short");
  const key = h("input", { class: "field", type: "text", placeholder: "HMAC key (optional)", value: st.get("key", ""), style: { minWidth: "220px" } });
  const o = Object.assign({ upper: false, b64: false }, st.get("opts", {}));
  const out = h("div", { class: "block" });
  let fileBytes = null, fileName = "";
  const run = async () => {
    st.set("input", input.value); st.set("key", key.value); st.set("opts", o);
    const data = fileBytes || enc.encode(input.value);
    const fmt = (bytes) => { const x = o.b64 ? b64encode(bytes) : toHex(bytes); return o.upper && !o.b64 ? x.toUpperCase() : x; };
    const rows = [];
    if (key.value) {
      const k = enc.encode(key.value);
      for (const alg of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) {
        const ck = await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: alg }, false, ["sign"]);
        rows.push([`HMAC-${alg}`, fmt(new Uint8Array(await crypto.subtle.sign("HMAC", ck, data)))]);
      }
    } else {
      const m = md5(data);
      rows.push(["MD5", o.b64 ? b64encode(new Uint8Array(m.match(/../g).map((x) => parseInt(x, 16)))) : o.upper ? m.toUpperCase() : m]);
      for (const alg of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) rows.push([alg, fmt(new Uint8Array(await crypto.subtle.digest(alg, data)))]);
    }
    rows.push(["Input", fileBytes ? `${fileName} · ${fmtBytes(fileBytes.length)}` : `${data.length} bytes (UTF-8)`, false]);
    out.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, key.value ? "HMAC" : "Digests")), kv(rows));
  };
  const deb = debounce(run, 120);
  input.addEventListener("input", () => { fileBytes = null; deb(); });
  key.addEventListener("input", deb);
  const chk = (id, label) => h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: o[id], onchange: (e) => { o[id] = e.target.checked; run(); } }), label);
  const fb = fileButton("Hash a file", "", async (f) => { fileBytes = new Uint8Array(await readFile(f, "buffer")); fileName = f.name; input.value = `[file] ${f.name}`; run(); });
  fb.querySelector("button").classList.add("tiny");
  el.append(
    pane("Input", input, [fb, btn("Clear", () => { fileBytes = null; input.value = ""; run(); }, "tiny ghost")]),
    h("div", { class: "opts", style: { marginTop: "12px" } }, key, chk("upper", "Uppercase"), chk("b64", "Base64 output")),
    out,
  );
  run();
}

// ── HTML entities ─────────────────────────────────────────────────

export function html(el, ctx) {
  transform(el, ctx, {
    sampleText: `<a href="/kyc?id=8812&step=2">Asha's "KYC" → done ✓</a>`,
    defaults: { mode: "enc", all: false },
    options: [
      { id: "mode", type: "seg", choices: [["enc", "Escape"], ["dec", "Unescape"]] },
      { id: "all", type: "check", label: "Also encode non-ASCII", when: (o) => o.mode === "enc" },
    ],
    run(s, o) {
      if (o.mode === "dec") { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; }
      let r = esc(s);
      if (o.all) r = r.replace(/[^\x00-\x7f]/gu, (c) => `&#${c.codePointAt(0)};`);
      return r;
    },
  });
}

// ── Unicode ───────────────────────────────────────────────────────

export function unicode(el, ctx) {
  transform(el, ctx, {
    sampleText: "Café ₹ 👋🏽 नमस्ते",
    defaults: { mode: "inspect", style: "js" },
    options: [
      { id: "mode", type: "seg", choices: [["inspect", "Inspect"], ["esc", "Escape"], ["unesc", "Unescape"]] },
      { id: "style", type: "select", label: "Style", choices: [["js", "\\uXXXX (JS/Java/JSON)"], ["es6", "\\u{XXXXX} (ES6)"], ["py", "\\U0001F44B (Python)"], ["html", "&#x…; (HTML)"], ["css", "\\XXXX (CSS)"]], when: (o) => o.mode === "esc" },
    ],
    run(s, o) {
      if (o.mode === "unesc") {
        return s.replace(/\\u\{([0-9a-f]+)\}|\\U([0-9a-f]{8})|\\u([0-9a-f]{4})|&#x([0-9a-f]+);|&#(\d+);/gi, (_, a, b, c, d, e) =>
          String.fromCodePoint(parseInt(a || b || c || d, a || b || c || d ? 16 : 10) || parseInt(e, 10)));
      }
      if (o.mode === "esc") {
        return [...s].map((ch) => {
          const cp = ch.codePointAt(0);
          if (cp < 128) return ch;
          const hx = cp.toString(16).toUpperCase();
          if (o.style === "es6") return `\\u{${hx}}`;
          if (o.style === "html") return `&#x${hx};`;
          if (o.style === "css") return `\\${hx} `;
          if (o.style === "py") return cp > 0xffff ? `\\U${hx.padStart(8, "0")}` : `\\u${hx.padStart(4, "0")}`;
          return ch.split("").map((u) => `\\u${u.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join("");
        }).join("");
      }
      const chars = [...s].slice(0, 2000);
      const rows = chars.map((ch) => {
        const cp = ch.codePointAt(0);
        return [ch === " " ? "␠" : ch === "\n" ? "↵" : ch, `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`, cp,
          [...enc.encode(ch)].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" "),
          ch.split("").map((u) => `\\u${u.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join("")];
      });
      return { node: table(["Char", "Code point", "Decimal", "UTF-8 bytes", "UTF-16"], rows), text: rows.map((r) => r.join("\t")).join("\n"), info: `${chars.length} code points · ${s.length} UTF-16 units · ${enc.encode(s).length} UTF-8 bytes` };
    },
  });
}

// ── Hex / binary ──────────────────────────────────────────────────

export function hex(el, ctx) {
  transform(el, ctx, {
    sampleText: "Hi ₹",
    defaults: { mode: "t2h", sep: " " },
    options: [
      { id: "mode", type: "select", label: "Convert", choices: [["t2h", "Text → Hex"], ["h2t", "Hex → Text"], ["t2b", "Text → Binary"], ["b2t", "Binary → Text"]] },
      { id: "sep", type: "select", label: "Separator", choices: [[" ", "space"], ["", "none"], [":", "colon"], ["\\x", "\\x prefix"], ["0x", "0x prefix"]], when: (o) => o.mode.startsWith("t") },
    ],
    run(s, o) {
      if (o.mode === "t2h" || o.mode === "t2b") {
        const parts = [...enc.encode(s)].map((b) => (o.mode === "t2h" ? b.toString(16).padStart(2, "0") : b.toString(2).padStart(8, "0")));
        if (o.sep === "\\x" || o.sep === "0x") return parts.map((p) => o.sep + p).join(o.sep === "0x" ? " " : "");
        return parts.join(o.sep);
      }
      const clean = o.mode === "h2t" ? s.replace(/0x|\\x|[\s:,-]/gi, "") : s.replace(/[^01]/g, "");
      const size = o.mode === "h2t" ? 2 : 8;
      if (clean.length % size) return { error: `Expected a multiple of ${size} digits` };
      const bytes = new Uint8Array(clean.match(new RegExp(`.{${size}}`, "g")).map((x) => parseInt(x, o.mode === "h2t" ? 16 : 2)));
      try { return dec.decode(bytes); } catch { return { error: "Bytes are not valid UTF-8" }; }
    },
  });
}

// ── Gzip ──────────────────────────────────────────────────────────

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
export function gzip(el, ctx) {
  transform(el, ctx, {
    sampleText: "H4sIAAAAAAAAExXKvQqAIBQG0FeRb3YoIRC36AeihtamELxDi8L1KkT07tGZzwOqFAUO6zGcc79s0wiNkomXAGdtazSYfE4RDjunegVixSSFIwWVxUvJqmsM/id8wwkXej+cKoFtWQAAAA==",
    defaults: { mode: "dec", fmt: "auto" },
    options: [
      { id: "mode", type: "seg", choices: [["dec", "Decompress Base64"], ["enc", "Compress to Base64"]] },
      { id: "fmt", type: "select", label: "Format", choices: [["auto", "Auto-detect"], ["gzip", "gzip"], ["deflate", "zlib (deflate)"], ["deflate-raw", "raw deflate"]] },
    ],
    async run(s, o) {
      if (!("CompressionStream" in window)) return { error: "This browser has no CompressionStream support." };
      if (o.mode === "enc") {
        const f = o.fmt === "auto" ? "gzip" : o.fmt;
        const out = await pipe(enc.encode(s), new CompressionStream(f));
        return { text: b64encode(out), info: `${enc.encode(s).length} → ${out.length} bytes (${f})` };
      }
      let bytes;
      try { bytes = b64decode(s); } catch { return { error: "Not valid Base64" }; }
      const tries = o.fmt !== "auto" ? [o.fmt] : bytes[0] === 0x1f && bytes[1] === 0x8b ? ["gzip"] : (bytes[0] & 0x0f) === 8 ? ["deflate", "deflate-raw"] : ["deflate-raw", "gzip", "deflate"];
      for (const f of tries) {
        try {
          const out = await pipe(bytes, new DecompressionStream(f));
          let text;
          try { text = dec.decode(out); } catch { text = toHex(out); }
          return { text, info: `${f} · ${bytes.length} → ${out.length} bytes` };
        } catch { /* try next */ }
      }
      return { error: "Couldn't inflate — not gzip / deflate data?" };
    },
  });
}
