import { h, esc, codeArea, pane, btn, copy, debounce, status, kv, table } from "../ui.js";

// ── Regex tester ──────────────────────────────────────────────────

export function regex(el, ctx) {
  const st = ctx.store;
  const s0 = st.get("s", { re: "(?<user>[\\w.+-]+)@(?<domain>[\\w-]+\\.[\\w.]+)", flags: "gi", text: "Contact asha.verma@example.com or ops+alerts@freecharge.in.\nInvalid: @nouser.com, user@", repl: "$<user> at $<domain>" });
  const pat = h("input", { class: "field", type: "text", value: s0.re, spellcheck: false, style: { flex: 1, minWidth: "260px", height: "36px", fontSize: "14px" }, placeholder: "pattern" });
  const flagsState = new Set(s0.flags.split(""));
  const flags = h("div", { class: "opts", style: { margin: 0 } }, [["g", "global"], ["i", "ignore case"], ["m", "multiline"], ["s", "dotAll"], ["u", "unicode"]].map(([f, t]) =>
    h("label", { class: "opt check", title: t }, h("input", { type: "checkbox", checked: flagsState.has(f), onchange: (e) => { e.target.checked ? flagsState.add(f) : flagsState.delete(f); run(); } }), f)));
  const text = codeArea({ value: s0.text, placeholder: "Test string" });
  text.style.minHeight = "24vh";
  text.classList.add("wrap");
  const view = h("div", { class: "rich", style: { minHeight: "0", whiteSpace: "pre-wrap", maxHeight: "40vh" } });
  const repl = h("input", { class: "field", type: "text", value: s0.repl, placeholder: "Replacement — $1, $<name>, $&", style: { flex: 1, minWidth: "220px" } });
  const replOut = h("pre", { class: "rich", style: { minHeight: "0", margin: 0, whiteSpace: "pre-wrap", maxHeight: "30vh" } });
  const groups = h("div");
  const s = status();
  const run = () => {
    const fl = [...flagsState].join("");
    st.set("s", { re: pat.value, flags: fl, text: text.value, repl: repl.value });
    let re;
    try { re = new RegExp(pat.value, fl.includes("g") ? fl : fl + "g"); } catch (e) { s.set(e.message, "err"); view.textContent = text.value; groups.replaceChildren(); replOut.textContent = ""; return; }
    if (!pat.value) { s.set(""); view.textContent = text.value; groups.replaceChildren(); replOut.textContent = text.value; return; }
    const ms = [...text.value.matchAll(re)].filter((m) => m[0] !== "" || true).slice(0, 5000);
    const shown = fl.includes("g") ? ms : ms.slice(0, 1);
    let html = "", last = 0;
    shown.forEach((m, i) => {
      if (m[0] === "") return;
      html += esc(text.value.slice(last, m.index)) + `<mark style="background:${i % 2 ? "color-mix(in srgb, var(--info) 30%, transparent)" : "var(--mark)"}" title="Match ${i + 1}">${esc(m[0])}</mark>`;
      last = m.index + m[0].length;
    });
    view.innerHTML = html + esc(text.value.slice(last));
    s.set(`${shown.length} match${shown.length === 1 ? "" : "es"}`, shown.length ? "ok" : "warn");
    const gNames = shown[0]?.groups ? Object.keys(shown[0].groups) : [];
    const n = Math.max(0, ...shown.map((m) => m.length - 1));
    groups.replaceChildren(shown.length ? table(["#", "Index", "Match", ...Array.from({ length: n }, (_, i) => gNames[i] ? `${i + 1} · ${gNames[i]}` : `Group ${i + 1}`)],
      shown.slice(0, 500).map((m, i) => [i + 1, m.index, m[0], ...Array.from({ length: n }, (_, j) => m[j + 1] ?? "—")])) : "");
    replOut.textContent = text.value.replace(new RegExp(pat.value, fl), repl.value);
  };
  const deb = debounce(run, 80);
  [pat, text, repl].forEach((x) => x.addEventListener("input", deb));
  el.append(
    h("div", { class: "opts" }, h("span", { style: { font: "18px var(--mono)", color: "var(--faint)" } }, "/"), pat, h("span", { style: { font: "18px var(--mono)", color: "var(--faint)" } }, "/"), flags),
    h("div", { class: "panes" },
      pane("Test string", text),
      pane("Matches", h("div", { class: "out-col" }, view, s))),
    h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Groups")), groups),
    h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Replace"), btn("Copy", () => copy(replOut.textContent), "tiny")),
      h("div", { class: "opts", style: { padding: "10px 12px 0" } }, repl), replOut),
    h("details", { class: "block", style: { padding: "10px 14px" } }, h("summary", { style: { cursor: "pointer" } }, "Cheat sheet"),
      h("pre", { style: { font: "12px/1.7 var(--mono)", margin: "10px 0 0", whiteSpace: "pre-wrap" } },
        ". any char   \\d digit   \\w word   \\s space   \\b word boundary   ^ start   $ end\n[abc] set   [^abc] not   a|b either   (x) group   (?<name>x) named   (?:x) non-capturing\n* 0+   + 1+   ? 0/1   {3} exactly   {2,5} range   *? lazy\n(?=x) lookahead   (?!x) negative   (?<=x) lookbehind   (?<!x) negative lookbehind\n\\p{L} any letter (with u flag)   \\1 backreference")),
  );
  run();
}

// ── URL parser ────────────────────────────────────────────────────

export function urlParser(el, ctx) {
  const st = ctx.store;
  const field = h("input", { class: "field", type: "text", spellcheck: false, value: st.get("u", "https://api.example.com:8443/v1/search?q=hello%20world&city=Gurugram&tags=kyc&tags=priority&utm_source=newsletter#results"), style: { width: "100%", height: "38px" } });
  const parts = h("div", { class: "block" });
  const params = h("div", { class: "block" });
  const out = h("div", { class: "block" });
  let rows = [];
  let base = null;
  const rebuild = () => {
    if (!base) return;
    const u = new URL(base);
    u.search = "";
    rows.forEach(([k, v]) => { if (k) u.searchParams.append(k, v); });
    const href = u.toString();
    st.set("u", href);
    const json = JSON.stringify(rows.reduce((o, [k, v]) => { if (!k) return o; o[k] = k in o ? [].concat(o[k], v) : v; return o; }, {}), null, 2);
    out.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Rebuilt URL"), btn("Copy", () => copy(href), "tiny")),
      h("div", { class: "pane-body", style: { font: "13px var(--mono)", wordBreak: "break-all" } }, href),
      h("header", { class: "pane-head", style: { borderTop: "1px solid var(--line)" } }, h("span", { class: "pane-title" }, "Params as JSON"), btn("Copy", () => copy(json), "tiny ghost")),
      h("pre", { class: "pane-body", style: { margin: 0, font: "12px var(--mono)" } }, json));
  };
  const drawParams = () => {
    params.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, `Query parameters · ${rows.length}`),
      h("span", { class: "pane-tools" },
        btn("Remove utm_*", () => { rows = rows.filter(([k]) => !/^(utm_|fbclid|gclid|mc_)/.test(k)); drawParams(); rebuild(); }, "tiny ghost"),
        btn("+ Add", () => { rows.push(["", ""]); drawParams(); }, "tiny ghost"))),
      h("table", { class: "data" }, h("tbody", {}, rows.map((r, i) => h("tr", {},
        h("td", { style: { width: "35%" } }, h("input", { class: "field", value: r[0], style: { width: "100%" }, oninput: (e) => { r[0] = e.target.value; rebuild(); } })),
        h("td", {}, h("input", { class: "field", value: r[1], style: { width: "100%" }, oninput: (e) => { r[1] = e.target.value; rebuild(); } })),
        h("td", { style: { width: "1%" } }, btn("✕", () => { rows.splice(i, 1); drawParams(); rebuild(); }, "tiny ghost")))))));
  };
  const run = () => {
    let u;
    try { u = new URL(field.value.trim()); } catch {
      const s = status();
      s.set("Not a valid absolute URL (include https://)", "err");
      parts.replaceChildren(s); params.replaceChildren(); out.replaceChildren(); base = null;
      return;
    }
    base = u.toString();
    parts.replaceChildren(kv([["Protocol", u.protocol], ["Host", u.hostname], ["Port", u.port || "(default)"], ["Path", decodeURIComponent(u.pathname)], ["Fragment", u.hash || "—"], ["Origin", u.origin], u.username ? ["User", u.username] : null]));
    rows = [...u.searchParams.entries()].map(([k, v]) => [k, v]);
    drawParams();
    rebuild();
  };
  field.addEventListener("input", debounce(run, 150));
  el.append(field, h("div", { class: "grid2" }, h("div", {}, parts, out), params));
  run();
}

// ── HTTP status ───────────────────────────────────────────────────

const CODES = [
  [100, "Continue", "Server got the headers; send the body."], [101, "Switching Protocols", "Upgrading, e.g. to WebSocket."], [103, "Early Hints", "Preload hints before the real response."],
  [200, "OK", "Success."], [201, "Created", "A resource was created; Location header points to it."], [202, "Accepted", "Queued for processing, not done yet."], [204, "No Content", "Success with an empty body."], [206, "Partial Content", "Range request answered (video, resumable downloads)."],
  [301, "Moved Permanently", "Update your links; may switch POST to GET."], [302, "Found", "Temporary redirect; clients often switch to GET."], [303, "See Other", "Go GET this other URL (after a POST)."], [304, "Not Modified", "Your cached copy is still good (ETag / If-Modified-Since)."], [307, "Temporary Redirect", "Like 302 but keep the method and body."], [308, "Permanent Redirect", "Like 301 but keep the method and body."],
  [400, "Bad Request", "Malformed syntax or failed validation."], [401, "Unauthorized", "Not authenticated — missing or bad credentials/token."], [402, "Payment Required", "Reserved; some APIs use it for billing limits."], [403, "Forbidden", "Authenticated but not allowed."], [404, "Not Found", "No resource here (or hidden on purpose)."], [405, "Method Not Allowed", "Wrong HTTP verb for this route; see Allow header."], [406, "Not Acceptable", "Can't produce what the Accept header asks for."], [408, "Request Timeout", "Client took too long to send the request."], [409, "Conflict", "State conflict — duplicate, version mismatch."], [410, "Gone", "Removed for good."], [411, "Length Required", "Send Content-Length."], [412, "Precondition Failed", "If-Match / If-Unmodified-Since didn't hold."], [413, "Content Too Large", "Body over the server's limit."], [414, "URI Too Long", "Query string too long — use POST."], [415, "Unsupported Media Type", "Wrong Content-Type for this endpoint."], [416, "Range Not Satisfiable", "Requested byte range is outside the file."], [418, "I'm a teapot", "An April Fools' code some servers keep."], [422, "Unprocessable Content", "Well-formed but semantically invalid (validation errors)."], [425, "Too Early", "Replay risk with TLS early data."], [426, "Upgrade Required", "Switch protocol, e.g. to TLS or HTTP/2."], [428, "Precondition Required", "Must send a conditional header."], [429, "Too Many Requests", "Rate limited; see Retry-After."], [431, "Request Header Fields Too Large", "Headers (often cookies) too big."], [451, "Unavailable For Legal Reasons", "Blocked for legal reasons."],
  [499, "Client Closed Request (nginx)", "Client hung up before the server answered."],
  [500, "Internal Server Error", "Unhandled error on the server — check its logs."], [501, "Not Implemented", "Server doesn't support this method."], [502, "Bad Gateway", "Proxy got an invalid response from upstream."], [503, "Service Unavailable", "Down or overloaded; see Retry-After."], [504, "Gateway Timeout", "Proxy timed out waiting for upstream."], [505, "HTTP Version Not Supported", "Unsupported HTTP version."], [507, "Insufficient Storage", "Server is out of space (WebDAV)."], [508, "Loop Detected", "Infinite loop while processing (WebDAV)."], [511, "Network Authentication Required", "Captive portal — log in to the network."],
  [520, "Unknown Error (Cloudflare)", "Origin returned something unexpected."], [521, "Web Server Is Down (Cloudflare)", "Origin refused the connection."], [522, "Connection Timed Out (Cloudflare)", "Couldn't reach the origin."], [524, "A Timeout Occurred (Cloudflare)", "Origin took over 100s to respond."],
];
export function httpStatus(el, ctx) {
  const q = h("input", { class: "field", type: "search", placeholder: "Search code or meaning… e.g. 429, timeout, redirect", style: { width: "100%", maxWidth: "420px", height: "36px" } });
  const list = h("div");
  const run = () => {
    const s = q.value.trim().toLowerCase();
    const rows = CODES.filter(([c, n, d]) => !s || `${c} ${n} ${d}`.toLowerCase().includes(s));
    const groups = [["1xx · Informational", 1], ["2xx · Success", 2], ["3xx · Redirection", 3], ["4xx · Client error", 4], ["5xx · Server error", 5]];
    list.replaceChildren(...groups.map(([t, g]) => {
      const r = rows.filter(([c]) => Math.floor(c / 100) === g);
      if (!r.length) return "";
      return h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, t)),
        h("table", { class: "kv" }, h("tbody", {}, r.map(([c, n, d]) => h("tr", {},
          h("th", {}, h("span", { class: `tag ${g === 2 ? "pill-ok" : g === 4 ? "pill-warn" : g === 5 ? "pill-err" : ""}` }, c)),
          h("td", { style: { fontFamily: "var(--sans)" } }, h("strong", {}, n), h("span", { class: "muted" }, ` — ${d}`)))))));
    }));
  };
  q.addEventListener("input", run);
  el.append(q, list);
  run();
}

// ── Cron ──────────────────────────────────────────────────────────

const MONTHS = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ALIAS = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };
function field(s, min, max, names) {
  const set = new Set();
  for (let part of s.split(",")) {
    if (names) part = part.replace(/[a-z]{3}/gi, (m) => { const i = names.findIndex((n) => n.slice(0, 3).toLowerCase() === m.toLowerCase()); if (i < 0) throw new Error(`Unknown name “${m}”`); return i; });
    const [range, stepS] = part.split("/");
    const step = stepS ? +stepS : 1;
    let lo = min, hi = max;
    if (range !== "*" && range !== "?") {
      const [a, b] = range.split("-").map(Number);
      lo = a; hi = b ?? (stepS ? max : a);
    }
    if ([lo, hi, step].some((x) => Number.isNaN(x)) || lo < min || hi > max + (max === 6 ? 1 : 0) || step < 1) throw new Error(`“${part}” is out of range ${min}–${max}`);
    for (let v = lo; v <= hi; v += step) set.add(max === 6 && v === 7 ? 0 : v);
  }
  return set;
}
export function parseCron(expr) {
  const e = ALIAS[expr.trim().toLowerCase()] || expr.trim();
  const p = e.split(/\s+/);
  if (p.length !== 5) throw new Error("Use 5 fields: minute hour day-of-month month day-of-week");
  return { raw: p, min: field(p[0], 0, 59), hour: field(p[1], 0, 23), dom: field(p[2], 1, 31), mon: field(p[3], 1, 12, MONTHS.slice(1).map((m) => m)), dow: field(p[4], 0, 6, DAYS), domStar: p[2] === "*" || p[2] === "?", dowStar: p[4] === "*" || p[4] === "?" };
}
function describe(c) {
  const [m, hr, dom, mon, dow] = c.raw;
  const list = (set, f = (x) => x) => { const a = [...set].sort((x, y) => x - y).map(f); return a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : a[0]; };
  let time;
  const stepOf = (s) => s.match(/^\*\/(\d+)$/)?.[1];
  if (m === "*" && hr === "*") time = "every minute";
  else if (stepOf(m) && hr === "*") time = `every ${stepOf(m)} minutes`;
  else if (/^\d+$/.test(m) && hr === "*") time = `at minute ${m} of every hour`;
  else if (/^\d+$/.test(m) && stepOf(hr)) time = `at minute ${m} of every ${stepOf(hr)} hours`;
  else if (c.min.size * c.hour.size <= 6 && m !== "*" && hr !== "*") time = `at ${list(new Set([...c.hour].flatMap((x) => [...c.min].map((y) => x * 60 + y))), (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`)}`;
  else time = `at minute ${m === "*" ? "every" : list(c.min)} past hour ${hr === "*" ? "every" : list(c.hour)}`;
  const parts = [time];
  if (!c.domStar) parts.push(`on day ${list(c.dom)} of the month`);
  if (!c.dowStar) parts.push(`${c.domStar ? "on" : "or on"} ${list(c.dow, (d) => DAYS[d])}`);
  if (mon !== "*") parts.push(`in ${list(c.mon, (x) => MONTHS[x])}`);
  return parts.join(", ").replace(/^./, (x) => x.toUpperCase()) + ".";
}
export function nextRuns(c, from, n = 10, utc = false) {
  const out = [];
  const d = new Date(from);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const get = (k) => (utc ? d[`getUTC${k}`]() : d[`get${k}`]());
  const set = (k, v) => (utc ? d[`setUTC${k}`](v) : d[`set${k}`](v));
  for (let guard = 0; out.length < n && guard < 600000; guard++) {
    if (!c.mon.has(get("Month") + 1)) { set("Month", get("Month") + 1); set("Date", 1); set("Hours", 0); set("Minutes", 0); continue; }
    const domOk = c.dom.has(get("Date")), dowOk = c.dow.has(get("Day"));
    const dayOk = c.domStar && c.dowStar ? true : c.domStar ? dowOk : c.dowStar ? domOk : domOk || dowOk;
    if (!dayOk) { set("Date", get("Date") + 1); set("Hours", 0); set("Minutes", 0); continue; }
    if (!c.hour.has(get("Hours"))) { set("Hours", get("Hours") + 1); set("Minutes", 0); continue; }
    if (!c.min.has(get("Minutes"))) { set("Minutes", get("Minutes") + 1); continue; }
    out.push(new Date(d));
    set("Minutes", get("Minutes") + 1);
  }
  return out;
}
export function cron(el, ctx) {
  const st = ctx.store;
  const f = h("input", { class: "field", type: "text", value: st.get("e", "*/15 9-18 * * 1-5"), spellcheck: false, style: { width: "100%", height: "44px", fontSize: "18px", letterSpacing: ".04em" } });
  const utc = h("input", { type: "checkbox", checked: st.get("utc", false) });
  const out = h("div");
  const presets = [["*/5 * * * *", "Every 5 min"], ["0 * * * *", "Hourly"], ["0 9 * * 1-5", "Weekdays 9:00"], ["30 2 * * *", "Daily 02:30"], ["0 0 1 * *", "Monthly"], ["0 0 * * 0", "Weekly (Sun)"]];
  const run = () => {
    st.set("e", f.value); st.set("utc", utc.checked);
    try {
      const c = parseCron(f.value);
      const runs = nextRuns(c, Date.now(), 10, utc.checked);
      const fmt = (d) => (utc.checked ? d.toISOString().replace("T", " ").slice(0, 16) + " UTC" : d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }));
      out.replaceChildren(
        h("div", { class: "block", style: { padding: "16px", fontSize: "17px", letterSpacing: "-.01em" } }, describe(c)),
        h("div", { class: "grid2" },
          h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, `Next ${runs.length} runs · ${utc.checked ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone}`)), h("ol", { style: { margin: 0, padding: "10px 10px 10px 40px", font: "13px/1.9 var(--mono)" } }, runs.map((r) => h("li", {}, fmt(r))))),
          h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Fields")), kv(["Minute", "Hour", "Day of month", "Month", "Day of week"].map((n, i) => [n, c.raw[i], false])))));
    } catch (e) { const s = status(); s.set(e.message, "err"); out.replaceChildren(s); }
  };
  f.addEventListener("input", debounce(run, 120));
  utc.addEventListener("change", run);
  el.append(f, h("div", { class: "opts", style: { marginTop: "10px" } }, presets.map(([e, l]) => btn(l, () => { f.value = e; run(); }, "tiny ghost")), h("label", { class: "opt check" }, utc, "Show in UTC")), out);
  run();
}

// ── User agent ────────────────────────────────────────────────────

export function parseUA(ua) {
  const m = (re) => ua.match(re);
  let browser = "Unknown", version = "", engine = "Unknown", os = "Unknown", device = "Desktop";
  const b = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/, "Edge"], [/OPR\/([\d.]+)/, "Opera"], [/SamsungBrowser\/([\d.]+)/, "Samsung Internet"], [/UCBrowser\/([\d.]+)/, "UC Browser"],
    [/FxiOS\/([\d.]+)/, "Firefox (iOS)"], [/CriOS\/([\d.]+)/, "Chrome (iOS)"], [/Firefox\/([\d.]+)/, "Firefox"], [/Chrome\/([\d.]+)/, "Chrome"],
    [/Version\/([\d.]+).*Safari/, "Safari"], [/MSIE ([\d.]+)|Trident.*rv:([\d.]+)/, "Internet Explorer"],
    [/(Googlebot|bingbot|DuckDuckBot|Slurp|facebookexternalhit|Twitterbot|curl|PostmanRuntime|okhttp|python-requests|axios)\/?([\d.]*)/i, null],
  ];
  for (const [re, name] of b) {
    const x = m(re);
    if (x) { browser = name || x[1]; version = (name ? x[1] || x[2] : x[2]) || ""; if (!name) device = /bot|crawl|slurp|facebookexternalhit/i.test(x[1]) ? "Bot / crawler" : "HTTP client"; break; }
  }
  if (/Gecko\/\d/.test(ua) && /Firefox/.test(ua)) engine = "Gecko";
  else if (/AppleWebKit/.test(ua)) engine = /Chrome|Chromium|Edg|OPR/.test(ua) && !/CriOS|FxiOS/.test(ua) ? "Blink" : "WebKit";
  else if (/Trident/.test(ua)) engine = "Trident";
  const WIN = { "10.0": "10 / 11", "6.3": "8.1", "6.2": "8", "6.1": "7" };
  let x;
  if ((x = m(/Windows NT ([\d.]+)/))) os = `Windows ${WIN[x[1]] || x[1]}`;
  else if ((x = m(/iPhone OS ([\d_]+)/))) { os = `iOS ${x[1].replace(/_/g, ".")}`; device = "Mobile (iPhone)"; }
  else if ((x = m(/iPad.*OS ([\d_]+)/))) { os = `iPadOS ${x[1].replace(/_/g, ".")}`; device = "Tablet (iPad)"; }
  else if ((x = m(/Android ([\d.]+)/))) { os = `Android ${x[1]}`; device = /Mobile/.test(ua) ? "Mobile" : "Tablet"; const model = m(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+)(?: Build|\))/i); if (model && !/^K$/.test(model[1])) device += ` (${model[1].trim()})`; }
  else if ((x = m(/Mac OS X ([\d_]+)/))) os = `macOS ${x[1].replace(/_/g, ".")}`;
  else if (/CrOS/.test(ua)) os = "ChromeOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return { browser, version, engine, os, device };
}
export function userAgent(el, ctx) {
  const ta = codeArea({ value: ctx.store.get("ua", navigator.userAgent) });
  ta.classList.add("short", "wrap");
  ta.style.minHeight = "90px";
  const out = h("div", { class: "block" });
  const run = () => {
    ctx.store.set("ua", ta.value);
    const r = parseUA(ta.value);
    out.replaceChildren(kv([["Browser", `${r.browser} ${r.version}`.trim()], ["Engine", r.engine], ["OS", r.os], ["Device", r.device]]));
  };
  ta.addEventListener("input", debounce(run, 100));
  el.append(pane("User-Agent", ta, [btn("Use mine", () => { ta.value = navigator.userAgent; run(); }, "tiny ghost")]), out,
    h("p", { class: "muted small" }, "Heuristic parsing — good for triaging bug reports. Chromium browsers freeze parts of the UA, so OS versions may be approximate."));
  run();
}

// ── chmod ─────────────────────────────────────────────────────────

export function chmod(el, ctx) {
  const st = ctx.store;
  let mode = st.get("m", 0o755);
  const num = h("input", { class: "field", type: "text", style: { width: "100px", height: "40px", fontSize: "18px", textAlign: "center" } });
  const sym = h("code", { style: { font: "18px var(--mono)" } });
  const cmd = h("code", { style: { font: "14px var(--mono)" } });
  const grid = h("table", { class: "data", style: { maxWidth: "520px" } });
  const WHO = ["Owner", "Group", "Others"], WHAT = [["Read", 4], ["Write", 2], ["Execute", 1]];
  const draw = () => {
    st.set("m", mode);
    num.value = mode.toString(8).padStart(3, "0");
    sym.textContent = "-" + [6, 3, 0].map((sh) => { const v = (mode >> sh) & 7; return `${v & 4 ? "r" : "-"}${v & 2 ? "w" : "-"}${v & 1 ? "x" : "-"}`; }).join("");
    cmd.textContent = `chmod ${num.value} file`;
    grid.replaceChildren(h("thead", {}, h("tr", {}, h("th", {}), WHAT.map(([w]) => h("th", {}, w)))),
      h("tbody", {}, WHO.map((who, i) => h("tr", {}, h("th", { style: { position: "static" } }, who), WHAT.map(([, bit]) => {
        const b = bit << (3 * (2 - i));
        return h("td", { style: { textAlign: "center" } }, h("input", { type: "checkbox", checked: !!(mode & b), onchange: (e) => { mode = e.target.checked ? mode | b : mode & ~b; draw(); } }));
      })))));
  };
  num.addEventListener("input", () => { if (/^[0-7]{3}$/.test(num.value)) { mode = parseInt(num.value, 8); draw(); } });
  el.append(h("div", { class: "opts" }, num, sym, cmd, btn("Copy", () => copy(cmd.textContent), "tiny")), h("div", { class: "block", style: { maxWidth: "520px" } }, grid),
    h("div", { class: "opts", style: { marginTop: "12px" } }, [["644", "Files"], ["755", "Scripts & dirs"], ["600", "Private key"], ["700", "Private dir"], ["400", "Read-only (.pem)"], ["777", "Everyone (avoid)"]].map(([m, l]) => btn(`${m} · ${l}`, () => { mode = parseInt(m, 8); draw(); }, "tiny ghost"))));
  draw();
}
