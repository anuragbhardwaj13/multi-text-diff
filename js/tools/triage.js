import { h, debounce, copy, download, btn, fileButton, readFile, toast, optionsBar, transform, status, table, kv, fmtBytes } from "../ui.js";
import { parseEntries, TS_RE } from "./logs.js";
import { parseWhen } from "./convert.js";

// ── Error summary ─────────────────────────────────────────────────

/** Reduce a log line to its shape, so lines that differ only in ids and numbers group together. */
export function shapeOf(line) {
  return line.replace(TS_RE, "").trim()
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, "<ip>")
    .replace(/\b0x[0-9a-f]+\b/gi, "<hex>")
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b/gi, "<id>")
    .replace(/\d+(?:\.\d+)?/g, "#");
}
export function groupLog(text, show = "problems") {
  const groups = new Map();
  let total = 0;
  for (const e of parseEntries(text)) {
    const line = e.lines[0];
    if (!line.trim()) continue;
    if (show === "errors" && e.level !== "error") continue;
    if (show === "problems" && e.level !== "error" && e.level !== "warn") continue;
    total++;
    const k = e.level + shapeOf(line);
    const ts = line.match(TS_RE)?.[1] || `line ${e.no}`;
    const g = groups.get(k);
    if (g) { g.count++; g.last = ts; }
    else groups.set(k, { count: 1, level: e.level, first: ts, last: ts, no: e.no, line: line.replace(TS_RE, "").trim(), full: e.lines.join("\n") });
  }
  return { total, groups: [...groups.values()].sort((a, b) => b.count - a.count) };
}
export function errorSummary(el, ctx) {
  transform(el, ctx, {
    placeholder: "Paste a log, or drop a log file…",
    sampleText: `2026-12-11 10:02:11 ERROR PaymentService order=88121 timeout after 3000ms
2026-12-11 10:02:14 INFO  request ok id=771
2026-12-11 10:02:19 ERROR PaymentService order=88125 timeout after 3000ms
2026-12-11 10:02:20 WARN  retry 1 for order=88125
2026-12-11 10:03:02 ERROR PaymentService order=88140 timeout after 3001ms
2026-12-11 10:03:10 ERROR NullPointerException in KycController
    at com.example.KycController.submit(KycController.kt:42)
2026-12-11 10:03:15 WARN  retry 1 for order=88140`,
    stack: true, swap: false, outLabel: "What went wrong, most frequent first", filename: "error-summary.tsv",
    defaults: { show: "problems" },
    options: [{ id: "show", type: "seg", label: "Show", choices: [["errors", "Errors"], ["problems", "Errors + warnings"], ["all", "Everything"]] }],
    run(text, o) {
      const { total, groups } = groupLog(text, o.show);
      if (!groups.length) return { text: "", info: o.show === "all" ? "Nothing to show" : "No lines are marked as an error or warning. Try Everything." };
      const rows = groups.map((g) => [g.count, h("span", { class: `lvl lvl-${g.level}` }, g.level === "other" ? "–" : g.level), h("details", {}, h("summary", { style: { cursor: "pointer" } }, g.line.slice(0, 300)), h("pre", { style: { whiteSpace: "pre-wrap", margin: "6px 0" } }, `First seen on line ${g.no}:\n${g.full}`)), g.first, g.last]);
      return {
        node: table(["Count", "Level", "Message", "First seen", "Last seen"], rows),
        text: ["Count\tLevel\tMessage\tFirst seen\tLast seen", ...groups.map((g) => [g.count, g.level, g.line.replace(/\t/g, " "), g.first, g.last].join("\t"))].join("\n"),
        info: `${total} lines, ${groups.length} different message${groups.length === 1 ? "" : "s"}`,
      };
    },
  });
}

// ── HAR viewer ────────────────────────────────────────────────────

const cleanURL = (s) => {
  try {
    const u = new URL(s);
    u.username = u.password = ""; u.hash = "";
    for (const k of [...u.searchParams.keys()]) u.searchParams.set(k, "REDACTED");
    return u.toString();
  } catch { return "REDACTED"; }
};
// Allow-list, not block-list: headers not named here lose their value.
const SAFE_HEADERS = new Set("accept accept-encoding accept-language accept-ranges access-control-allow-credentials access-control-allow-headers access-control-allow-methods access-control-allow-origin access-control-max-age access-control-request-headers access-control-request-method age allow cache-control cf-cache-status connection content-encoding content-language content-length content-type cross-origin-resource-policy date expires host last-modified origin pragma retry-after sec-fetch-dest sec-fetch-mode sec-fetch-site server server-timing strict-transport-security transfer-encoding user-agent vary via x-cache x-content-type-options x-frame-options".split(" "));
/** Copy only what is needed to debug: no cookies, no bodies, no query values, no unknown header values. */
export function cleanHar(har) {
  const heads = (a) => (a || []).map(({ name, value }) => ({ name, value: /^(referer|location|:path)$/i.test(name) ? cleanURL(value) : SAFE_HEADERS.has(String(name).toLowerCase()) ? value : "REDACTED" }));
  return {
    log: {
      version: har.log.version || "1.2", creator: { name: "tools.anuragb.dev", version: "1" }, pages: [],
      entries: har.log.entries.map((e) => ({
        startedDateTime: e.startedDateTime, time: e.time, timings: e.timings || {}, cache: {},
        request: { method: e.request.method, url: cleanURL(e.request.url), httpVersion: e.request.httpVersion || "", headers: heads(e.request.headers), cookies: [], queryString: (e.request.queryString || []).map((q) => ({ name: q.name, value: "REDACTED" })), headersSize: e.request.headersSize ?? -1, bodySize: e.request.bodySize ?? -1 },
        response: { status: e.response.status, statusText: e.response.statusText || "", httpVersion: e.response.httpVersion || "", headers: heads(e.response.headers), cookies: [], content: { size: e.response.content?.size ?? 0, mimeType: e.response.content?.mimeType || "" }, redirectURL: e.response.redirectURL ? cleanURL(e.response.redirectURL) : "", headersSize: e.response.headersSize ?? -1, bodySize: e.response.bodySize ?? -1 },
      })),
    },
  };
}
const SAMPLE_HAR = () => {
  const t0 = Date.now();
  const mk = (i, method, url, status, time, mime, size, body) => ({ startedDateTime: new Date(t0 + i * 240).toISOString(), time, request: { method, url, headers: [{ name: "Authorization", value: "Bearer sample-token" }], queryString: [], cookies: [] }, response: { status, statusText: "", headers: [{ name: "Content-Type", value: mime }], cookies: [], content: { size, mimeType: mime, text: body } } });
  return { log: { version: "1.2", entries: [mk(0, "GET", "https://shop.example.com/", 200, 180, "text/html", 14200), mk(1, "GET", "https://shop.example.com/app.js", 200, 320, "text/javascript", 248000), mk(2, "GET", "https://api.example.com/v1/cart?user=42", 200, 2150, "application/json", 1900, '{"items":2}'), mk(3, "POST", "https://api.example.com/v1/pay", 502, 3010, "application/json", 64, '{"error":"upstream timeout"}'), mk(4, "GET", "https://cdn.example.com/logo.png", 404, 60, "text/html", 120)] } };
};
export function harViewer(el) {
  let har = null, sel = null, opts = { q: "", show: "all" };
  const s = status(), stats = h("div"), list = h("div"), detail = h("div");
  const load = (text) => {
    try {
      const j = typeof text === "string" ? JSON.parse(text) : text;
      if (!Array.isArray(j?.log?.entries)) throw new Error("This isn't a HAR file (no log.entries inside).");
      har = j; sel = null; s.set(""); draw();
    } catch (e) { s.set(e instanceof SyntaxError ? "This isn't a HAR file (it isn't valid JSON)." : e.message, "err"); }
  };
  const failed = (e) => !e.response?.status || e.response.status >= 400;
  const slow = (e) => e.time >= 1000;
  const size = (e) => Math.max(0, e.response?._transferSize ?? e.response?.content?.size ?? 0);
  const draw = () => {
    if (!har) return;
    const all = har.log.entries, q = opts.q.toLowerCase();
    const rows = all.filter((e) => (opts.show === "failed" ? failed(e) : opts.show === "slow" ? slow(e) : true) && (!q || `${e.request.method} ${e.request.url} ${e.response.status}`.toLowerCase().includes(q)));
    const st = (n, l) => h("div", { class: "stat" }, h("b", {}, n), h("span", {}, l));
    stats.replaceChildren(h("div", { class: "stat-grid" }, st(all.length, "Requests"), st(all.filter(failed).length, "Failed"), st(all.filter(slow).length, "Over 1 second"), st(fmtBytes(Math.round(all.reduce((a, e) => a + size(e), 0))), "Downloaded")));
    const max = all.reduce((m, e) => Math.max(m, e.time || 0), 1);
    const t = table(["Status", "Method", "URL", "Time", "", "Size"], rows.map((e) => {
      const st = e.response.status;
      let short = e.request.url;
      try { const u = new URL(short); short = u.pathname + u.search; if (short.length > 90) short = short.slice(0, 90) + "…"; short = `${u.host}${short}`; } catch { /* leave as is */ }
      return [h("span", { class: `tag ${failed(e) ? "pill-err" : st >= 300 ? "pill-warn" : "pill-ok"}` }, st || "blocked"), e.request.method,
        h("button", { type: "button", class: "linkish", title: e.request.url, onclick: () => { sel = e; drawDetail(); detail.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, short),
        h("span", { class: slow(e) ? "lvl-error" : "" }, `${Math.round(e.time || 0)} ms`), h("div", { style: { width: "90px" } }, h("div", { style: { height: "6px", marginTop: "5px", borderRadius: "3px", background: slow(e) ? "var(--err)" : "var(--info)", width: `${Math.max(2, (e.time || 0) / max * 100)}%` } })), fmtBytes(Math.round(size(e)))];
    }));
    list.replaceChildren(h("div", { class: "block" }, rows.length ? t : h("p", { class: "muted", style: { padding: "0 12px" } }, "No requests match.")));
    drawDetail();
  };
  const drawDetail = () => {
    if (!sel) return detail.replaceChildren();
    const e = sel, box = (title, text) => text ? h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, title), btn("Copy", () => copy(text), "tiny ghost")), h("pre", { class: "pane-body", style: { margin: 0, font: "12px/1.5 var(--mono)", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "320px", overflow: "auto" } }, text)) : null;
    const heads = (a) => (a || []).map((x) => `${x.name}: ${x.value}`).join("\n");
    const c = e.response.content || {};
    detail.replaceChildren(h("div", { class: "block" }, kv([["URL", e.request.url], ["Status", `${e.response.status} ${e.response.statusText || ""}`], ["Started", e.startedDateTime], ["Took", `${Math.round(e.time || 0)} ms`], e.timings?.wait > 0 ? ["Waiting for server", `${Math.round(e.timings.wait)} ms`] : null, e.response._error ? ["Error", e.response._error] : null])),
      h("div", { class: "grid2" }, h("div", {}, box("Request headers", heads(e.request.headers)), box("Request body", e.request.postData?.text)), h("div", {}, box("Response headers", heads(e.response.headers)), box("Response body", c.encoding === "base64" ? `(binary, ${fmtBytes(c.size || 0)})` : c.text?.slice(0, 200000)))));
  };
  const drop = h("div", { class: "dropzone" }, "Drop a .har file here", h("span", { class: "muted small" }, "In Chrome: open DevTools → Network, repeat the problem, then use the download arrow."));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drop"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drop"));
  drop.addEventListener("drop", async (e) => { e.preventDefault(); drop.classList.remove("drop"); if (e.dataTransfer.files[0]) load(await readFile(e.dataTransfer.files[0])); });
  const search = h("input", { class: "field", type: "search", placeholder: "Filter by URL or status", oninput: debounce(() => { opts.q = search.value; draw(); }, 100) });
  el.append(
    h("div", { class: "opts" }, fileButton("Open HAR", ".har,.json", async (f) => load(await readFile(f))), btn("Try a sample", () => load(SAMPLE_HAR()), "ghost"),
      optionsBarInline([{ id: "show", type: "seg", choices: [["all", "All"], ["failed", "Failed"], ["slow", "Slow"]] }], opts, draw), search,
      btn("Download a safe copy", () => { if (!har) return toast("Open a HAR file first"); download(JSON.stringify(cleanHar(har), null, 2), "cleaned.har", "application/json"); })),
    drop, h("p", { class: "muted small" }, "The safe copy drops cookies, request and response bodies, and the values of query parameters and most headers. URL paths stay, so check them for names or IDs. Your file isn't saved by this page."),
    s, stats, list, detail);
}
const optionsBarInline = (...a) => { const b = optionsBar(...a); b.style.margin = 0; return b; };

// ── Time difference ───────────────────────────────────────────────

export function spanText(ms) {
  let r = Math.abs(Math.round(ms));
  const out = [];
  for (const [n, u] of [[86400000, "d"], [3600000, "h"], [60000, "m"], [1000, "s"], [1, "ms"]]) { const v = Math.floor(r / n); r -= v * n; if (v) out.push(v + u); }
  return out.join(" ") || "0s";
}
export function timeDiff(el, ctx) {
  const st = ctx.store, now = Date.now();
  const mk = (k, d) => h("input", { class: "field", type: "text", spellcheck: false, value: st.get(k, d), placeholder: "2026-12-11 10:15:04, or a Unix timestamp", style: { width: "100%", height: "38px" } });
  const a = mk("a", new Date(now - 5025000).toISOString()), b = mk("b", new Date(now).toISOString()), out = h("div", { class: "block" });
  const run = () => {
    st.set("a", a.value); st.set("b", b.value);
    const x = parseWhen(a.value), y = parseWhen(b.value);
    if (!x || !y || x.error || y.error) { const s = status(); s.set(`Couldn't read the ${!x || x.error ? "start" : "end"} time`, "err"); return out.replaceChildren(s); }
    const d = y.ms - x.ms, abs = Math.abs(d), n = (v) => v.toLocaleString("en", { maximumFractionDigits: 3 });
    out.replaceChildren(kv([["Difference", (d < 0 ? "−" : "") + spanText(d)], d < 0 ? ["Note", "The end is before the start", false] : null, ["Milliseconds", n(abs)], ["Seconds", n(abs / 1e3)], ["Minutes", n(abs / 6e4)], ["Hours", n(abs / 36e5)], ["Days", n(abs / 864e5)], ["Start (UTC)", new Date(x.ms).toISOString()], ["End (UTC)", new Date(y.ms).toISOString()]]));
  };
  [a, b].forEach((i) => i.addEventListener("input", debounce(run, 100)));
  const row = (label, f) => h("div", {}, h("div", { class: "opts", style: { marginBottom: "4px", justifyContent: "space-between" } }, h("span", { class: "pane-title" }, label), btn("Now", () => { f.value = new Date().toISOString(); run(); }, "tiny ghost")), f);
  el.append(h("div", { class: "grid2" }, row("Start", a), row("End", b)), out, h("p", { class: "muted small" }, "Times without a zone are read as your local time."));
  run();
}
