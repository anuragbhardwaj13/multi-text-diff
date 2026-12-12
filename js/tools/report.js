import { h, debounce, copy, download, codeArea, pane, btn, transform, status, kv, seg } from "../ui.js";
import { parseUA } from "./web.js";

// ── Hide sensitive data ───────────────────────────────────────────

const luhn = (s) => { let t = 0; [...s].reverse().forEach((c, i) => { let d = +c; if (i % 2) { d *= 2; if (d > 9) d -= 9; } t += d; }); return t % 10 === 0; };
const KEY = "(?:[\\w-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|authorization|cookie|session[_-]?id)|otp|pin|cvv)";
const RULES = [
  // [id, label, regex, test, index of the group holding the secret (0 = whole match)]
  ["secret", "SECRET", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ["secret", "SECRET", /((?:^|\n|-H\s*['"])(?:set-cookie|cookie|(?:proxy-)?authorization)\s*:\s*)([^\r\n'"]+)/gi, null, 2],
  ["secret", "SECRET", /\beyJ[\w-]{5,}\.[\w-]+(?:\.[\w-]*)*/g],
  ["secret", "SECRET", /\b((?:Bearer|Basic)\s+)([\w.~+/=-]{8,})/gi, null, 2],
  ["secret", "SECRET", new RegExp(`(["']?\\b${KEY}\\b["']?\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s,;&"'}\\])]+)`, "gi"), null, 2],
  ["secret", "SECRET", /\b(?:sk|pk|rk)_(?:live|test)_\w{8,}|\bsk-[\w-]{16,}|\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|\bxox[abprs]-[\w-]{10,}/g],
  ["secret", "SECRET", /(:\/\/)([^\s/@:]+:[^\s/@]+)(?=@)/g, null, 2],
  ["email", "EMAIL", /[\w.+%-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi],
  ["id", "UPI", /\b[\w.-]{2,}@(?:ok(?:axis|sbi|icici|hdfcbank)|ybl|ibl|axl|paytm|upi|apl|freecharge|pt(?:axis|sbi|hdfc|yes))\b/gi],
  ["card", "CARD", /\b\d(?:[ -]?\d){12,18}\b/g, (m) => /^[3-6]/.test(m) && luhn(m.replace(/\D/g, ""))],
  ["id", "AADHAAR", /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g],
  ["id", "PAN", /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g],
  ["phone", "PHONE", /(?<![\w.])\+\d{1,3}[ -]?(?:\(?\d{2,5}\)?[ -]?){2,4}\d{2,}(?!\w)|(?<![\w.-])(?:0|91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w-])|(?<![\w.-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w-])/g],
  ["ip", "IP", /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w.]\d|\w)/g],
  ["ip", "IP", /(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])|(?<![\w:])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}:){0,5}[0-9a-f]{1,4}(?![\w:])/gi],
  ["uuid", "ID", /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi],
];
export function redactText(text, o) {
  const seen = new Map(), counts = {};
  let n = 0;
  const tag = (label, v) => {
    const k = label + "\0" + v;
    if (!seen.has(k)) { counts[label] = (counts[label] || 0) + 1; seen.set(k, `[${label}_${counts[label]}]`); }
    n++;
    return seen.get(k);
  };
  const words = (o.words || "").split(",").map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  // Stash every replacement as an opaque character so later rules can't touch it.
  const stash = [];
  const hide = (label, v) => { stash.push(tag(label, v)); return `${stash.length - 1}`; };
  const held = /\d+/;
  text = text.replace(/[]/g, "");
  for (const [id, label, re, test, grp] of RULES) {
    if (!o[id]) continue;
    text = text.replace(re, (...m) => {
      const whole = m[0], v = grp ? m[grp] : whole;
      if (held.test(v) || (test && !test(v))) return whole;
      if (!grp) return hide(label, v);
      const q = /^(["']).*\1$/s.test(v) ? v[0] : "", inner = q ? v.slice(1, -1) : v;
      if (!inner) return whole;
      return whole.slice(0, whole.length - v.length) + q + hide(label, inner) + q;
    });
  }
  for (const w of words) text = text.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => hide("HIDDEN", m.toLowerCase()));
  return { text: text.replace(/(\d+)/g, (_, i) => stash[i]), n, counts };
}
const noStore = { get: (_, d) => d, set() {} };
export function redact(el, ctx) {
  const saved = ctx.store.get("rules", {});
  const defaults = { email: true, phone: true, secret: true, card: true, id: true, ip: true, uuid: false, words: "" };
  // Input is deliberately not remembered: it's the one thing you'd paste here because it's sensitive.
  transform(el, { ...ctx, store: noStore }, {
    placeholder: "Paste a log, chat or ticket. It won't be saved.",
    sampleText: 'user=asha.verma@example.com phone=+91 98765 43210 ip=203.0.113.18\nAuthorization: Bearer 8f14e45fceea167a5a36\n{"password":"hunter2","card":"4111 1111 1111 1111"}\nretry for asha.verma@example.com from 203.0.113.18',
    defaults: { ...defaults, ...saved }, outLabel: "Safe to share after a check", swap: false, filename: "redacted.txt",
    options: [
      { id: "secret", type: "check", label: "Passwords & tokens" }, { id: "email", type: "check", label: "Emails" }, { id: "phone", type: "check", label: "Phones" }, { id: "card", type: "check", label: "Cards" },
      { id: "id", type: "check", label: "Aadhaar, PAN, UPI" }, { id: "ip", type: "check", label: "IP addresses" }, { id: "uuid", type: "check", label: "UUIDs" },
      { id: "words", type: "text", label: "Also hide", placeholder: "names, order IDs…", width: "200px" },
    ],
    run(text, o) {
      const { words: _, ...rules } = o;
      ctx.store.set("rules", rules);
      const r = redactText(text, o);
      return { text: r.text, info: r.n ? `Hid ${r.n}: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ")}. The same value always gets the same label.` : "Nothing sensitive recognised" };
    },
    after: h("p", { class: "muted small" }, "This matches patterns, so it can't spot names or addresses. Add those under Also hide, and read the result before sharing."),
  });
}

// ── Device info ───────────────────────────────────────────────────

export function environment() {
  const u = parseUA(navigator.userAgent), mq = (q) => matchMedia(q).matches;
  let gpu = "";
  try { const gl = document.createElement("canvas").getContext("webgl"), x = gl?.getExtension("WEBGL_debug_renderer_info"); gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ""; gl?.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* no webgl */ }
  const c = navigator.connection, off = -new Date().getTimezoneOffset();
  return [
    ["Browser", `${u.browser} ${u.version}`.trim()], ["Operating system", u.os], ["Device", u.device],
    ["Window", `${innerWidth} × ${innerHeight}`], ["Screen", `${screen.width} × ${screen.height}`], ["Pixel ratio", String(Math.round(devicePixelRatio * 100) / 100)],
    ["Orientation", innerWidth >= innerHeight ? "Landscape" : "Portrait"], ["Touch", navigator.maxTouchPoints ? `Yes (${navigator.maxTouchPoints} points)` : "No"],
    ["Dark mode", mq("(prefers-color-scheme: dark)") ? "Yes" : "No"], ["Reduced motion", mq("(prefers-reduced-motion: reduce)") ? "Yes" : "No"],
    ["Language", (navigator.languages || [navigator.language]).join(", ")], ["Time zone", `${Intl.DateTimeFormat().resolvedOptions().timeZone} (UTC${off < 0 ? "-" : "+"}${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")})`],
    ["Online", navigator.onLine ? "Yes" : "No"], c?.effectiveType ? ["Connection", `${c.effectiveType}, about ${c.downlink} Mbps`] : null,
    ["Cookies", navigator.cookieEnabled ? "Allowed" : "Blocked"], gpu ? ["Graphics", gpu] : null, ["User agent", navigator.userAgent],
  ].filter(Boolean);
}
const envText = (short) => environment().filter(([k]) => !short || ["Browser", "Operating system", "Device", "Window", "Pixel ratio", "Language", "Time zone"].includes(k)).map(([k, v]) => `${k}: ${v}`).join("\n");
export function deviceInfo(el) {
  const out = h("div", { class: "block" });
  const run = () => out.replaceChildren(kv(environment()));
  const deb = debounce(run, 150);
  ["resize", "online", "offline"].forEach((e) => addEventListener(e, deb));
  el.append(h("div", { class: "opts" }, btn("Copy everything", () => copy(envText())), h("span", { class: "muted" }, "Helping a customer? Send them this page's link and ask them to press Copy everything.")), out);
  run();
  return () => ["resize", "online", "offline"].forEach((e) => removeEventListener(e, deb));
}

// ── Bug report ────────────────────────────────────────────────────

const list = (s, f) => s.split("\n").map((x) => x.replace(/^\s*(?:\d+[.)]|[-*])\s+/, "").trim()).filter(Boolean).map(f).join("\n");
export function formatBug(d, fmt) {
  const H = fmt === "jira" ? (t) => `h3. ${t}` : fmt === "md" ? (t) => `## ${t}` : (t) => t.toUpperCase();
  const T = fmt === "jira" ? `h2. ${d.title}` : fmt === "md" ? `# ${d.title}` : d.title;
  const block = (s) => (fmt === "md" ? "```\n" + s + "\n```" : fmt === "jira" ? `{noformat}\n${s}\n{noformat}` : s);
  const parts = [d.title.trim() ? T : "", d.severity && d.severity !== "none" ? (fmt === "jira" ? `*Severity:* ${d.severity}` : fmt === "md" ? `**Severity:** ${d.severity}` : `Severity: ${d.severity}`) : ""];
  const sec = (t, s) => s.trim() && parts.push(`${H(t)}\n${fmt === "md" ? "\n" : ""}${s.trim()}`);
  sec("Steps to reproduce", list(d.steps, (x, i) => (fmt === "jira" ? `# ${x}` : `${i + 1}. ${x}`)));
  sec("Expected", d.expected); sec("What happened", d.actual);
  sec("Environment", list(d.env, (x) => (fmt === "jira" ? `* ${x}` : `- ${x}`)));
  if (d.logs.trim()) sec("Logs", block(d.logs.trim()));
  sec("Links", list(d.links, (x) => (fmt === "jira" ? `* ${x}` : `- ${x}`)));
  return parts.filter(Boolean).join("\n\n");
}
export function bugReport(el, ctx) {
  const st = ctx.store, blank = { title: "", severity: "none", steps: "", expected: "", actual: "", env: "", logs: "", links: "" };
  let d = { ...blank, ...st.get("d", {}) }, fmt = st.get("fmt", "md");
  const form = h("div", { class: "pane-body formcol" }), out = codeArea({ readonly: true });
  out.classList.add("wrap");
  const run = () => { st.set("d", { ...d, logs: "" }); out.value = formatBug(d, fmt); };
  const field = (k, label, ph, rows) => {
    const i = rows ? h("textarea", { class: "field", rows, placeholder: ph }) : h("input", { class: "field", type: "text", placeholder: ph });
    i.value = d[k];
    i.addEventListener("input", () => { d[k] = i.value; run(); });
    return h("label", {}, h("span", { class: "opt-label" }, label), i);
  };
  const draw = () => {
    form.replaceChildren(field("title", "Title", "Payment page shows a blank screen after tapping Pay"),
      h("div", {}, h("span", { class: "opt-label" }, "Severity"), seg([["none", "Not set"], ["Low", "Low"], ["Medium", "Medium"], ["High", "High"], ["Critical", "Critical"]], d.severity, (v) => { d.severity = v; run(); })),
      field("steps", "Steps to reproduce, one per line", "Open the cart\nTap Pay\nChoose UPI", 4), field("expected", "Expected", "The UPI apps list opens", 2), field("actual", "What happened", "Blank white screen, had to go back", 2),
      field("env", "Environment", "App version, device, account type…", 4),
      h("div", {}, btn("Fill in this device", () => { d.env = (d.env.trim() ? d.env.trim() + "\n" : "") + envText(true); draw(); run(); }, "tiny ghost")),
      field("logs", "Logs or error text (not saved)", "", 3), field("links", "Links, one per line", "Screenshot, recording, related ticket", 2));
  };
  draw();
  el.append(h("div", { class: "panes" }, pane("Describe it", form, [btn("Clear", () => { d = { ...blank }; draw(); run(); }, "tiny ghost")]),
    pane("Report", out, [seg([["md", "Markdown"], ["jira", "Jira"], ["plain", "Plain"]], fmt, (v) => { fmt = v; st.set("fmt", v); run(); }), btn("Copy", () => copy(out.value), "tiny")])));
  run();
}

// ── Keyboard tester ───────────────────────────────────────────────

export function keyTester(el) {
  const big = h("div", { class: "keybig" }, "Click here, then press any key"), info = h("div", { class: "block" }), hist = h("div", { class: "counts", style: { marginTop: "12px" } });
  const box = h("div", { class: "dropzone", tabIndex: 0, role: "application", "aria-label": "Key tester. Press Escape to leave." }, big, h("span", { class: "muted small" }, "Esc leaves the box. Some keys are taken by the system and never reach a web page."));
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") box.blur(); else if (e.key !== "Tab") e.preventDefault();
    const name = e.key === " " ? "Space" : e.key, mods = [["Ctrl", e.ctrlKey], ["Alt", e.altKey], ["Shift", e.shiftKey], ["Meta", e.metaKey]].filter((m) => m[1] && m[0] !== (name === "Control" ? "Ctrl" : name)).map((m) => m[0]);
    big.textContent = [...mods, name].join(" + ");
    info.replaceChildren(kv([["key", JSON.stringify(e.key)], ["code", e.code || "—"], ["keyCode", e.keyCode], ["Position", ["Standard", "Left", "Right", "Numpad"][e.location] || e.location], ["Held down", e.repeat ? "Yes" : "No"]]));
    if (!e.repeat) { hist.prepend(h("span", { class: "tag" }, big.textContent)); while (hist.children.length > 30) hist.lastChild.remove(); }
  });
  el.append(box, info, hist);
  box.focus({ preventScroll: true });
}

// ── QR code ───────────────────────────────────────────────────────
// Byte-mode encoder for versions 1–40, following ISO/IEC 18004.

const EC = {
  L: { bits: 1, len: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25] },
  M: { bits: 0, len: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49] },
};
const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; } return r; };
const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
function rsDivisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gfMul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = gfMul(root, 2); } return r; }
function rsRemainder(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); } return r; }
export function qrMatrix(text, level = "M") {
  const data = [...new TextEncoder().encode(text)], ec = EC[level];
  let v = 1, cap;
  for (; ; v++) {
    if (v > 40) throw new Error("Too long for a QR code. Use a shorter link.");
    cap = Math.floor(rawModules(v) / 8) - ec.len[v - 1] * ec.blocks[v - 1];
    if (4 + (v < 10 ? 8 : 16) + data.length * 8 <= cap * 8) break;
  }
  const bits = [], push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4); push(data.length, v < 10 ? 8 : 16); data.forEach((b) => push(b, 8));
  push(0, Math.min(4, cap * 8 - bits.length)); push(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap * 8; p ^= 0xec ^ 0x11) push(p, 8);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  const nb = ec.blocks[v - 1], el = ec.len[v - 1], raw = Math.floor(rawModules(v) / 8), nShort = nb - (raw % nb), sLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = cw.slice(k, k + sLen - el + (i < nShort ? 0 : 1)); k += d.length; const e = rsRemainder(d, div); if (i < nShort) d.push(null); blocks.push([...d, ...e]); }
  const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b) => { if (b[i] !== null) all.push(b[i]); });
  const n = v * 4 + 17, m = Array.from({ length: n }, () => new Array(n).fill(false)), fn = m.map((r) => r.slice());
  const set = (x, y, on) => { m[y][x] = !!on; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); }
  if (v > 1) {
    const c = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (c * 2 - 2)) * 2, pos = [6];
    for (let p = n - 7; pos.length < c; p -= step) pos.splice(1, 0, p);
    pos.forEach((x, i) => pos.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === c - 1) || (i === c - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  const format = (mask) => {
    const d = (ec.bits << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const f = ((d << 10) | r) ^ 0x5412, b = (i) => (f >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, b(i));
    set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i));
    set(8, n - 8, 1);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const x = n - 11 + (i % 3), y = Math.floor(i / 3); set(x, y, (b >>> i) & 1); set(y, x, (b >>> i) & 1); } }
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert; if (!fn[y][x] && k < all.length * 8) { m[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; } } }
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const flip = (f) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && f(x, y) === 0) m[y][x] = !m[y][x]; };
  const penalty = () => {
    let p = 0, dark = 0;
    const lines = [...m, ...m.map((_, x) => m.map((r) => r[x]))];
    for (const l of lines) { let run = 1; for (let i = 1; i <= n; i++) { if (i < n && l[i] === l[i - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } } const s = l.map((b) => (b ? 1 : 0)).join(""); for (const pat of ["10111010000", "00001011101"]) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y][x]) dark++; if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3; }
    return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  };
  let best = 0, low = Infinity;
  MASK.forEach((f, i) => { flip(f); format(i); const p = penalty(); if (p < low) { low = p; best = i; } flip(f); });
  flip(MASK[best]); format(best);
  return m;
}
export function qr(el, ctx) {
  const st = ctx.store;
  const ta = codeArea({ value: st.get("t", "https://tools.anuragb.dev"), placeholder: "Link, deep link or text" });
  ta.classList.add("short", "wrap");
  const cv = h("canvas", { class: "qr" }), s = status();
  let m = null;
  const run = () => {
    st.set("t", ta.value);
    try {
      if (!ta.value) { m = null; cv.hidden = true; return s.set(""); }
      m = qrMatrix(ta.value);
      const n = m.length + 8, z = Math.max(4, Math.floor(1024 / n)), g = cv.getContext("2d");
      cv.hidden = false; cv.width = cv.height = n * z;
      g.fillStyle = "#fff"; g.fillRect(0, 0, n * z, n * z); g.fillStyle = "#000";
      m.forEach((r, y) => r.forEach((b, x) => { if (b) g.fillRect((x + 4) * z, (y + 4) * z, z, z); }));
      s.set("Point your phone's camera at it", "ok");
    } catch (e) { m = null; cv.hidden = true; s.set(e.message, "err"); }
  };
  ta.addEventListener("input", debounce(run, 80));
  const svg = () => { const n = m.length + 8; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${m.flatMap((r, y) => r.map((b, x) => (b ? `M${x + 4} ${y + 4}h1v1h-1z` : ""))).join("")}"/></svg>`; };
  el.append(h("div", { class: "panes" }, pane("Link or text", ta),
    pane("QR code", h("div", { class: "out-col" }, h("div", { style: { padding: "16px", display: "grid", placeItems: "center" } }, cv), s), [btn("SVG", () => m && download(svg(), "qr.svg", "image/svg+xml"), "tiny ghost"), btn("PNG", () => m && cv.toBlob((b) => download(b, "qr.png")), "tiny")])));
  run();
}
