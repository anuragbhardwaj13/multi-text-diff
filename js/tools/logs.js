import { h, esc, escRe, debounce, copy, download, codeArea, pane, btn, fileButton, readFile, toast, optionsBar, transform, status, table } from "../ui.js";

// ── Shared log parsing ────────────────────────────────────────────

const LEVEL_RE = /\b(FATAL|CRITICAL|CRIT|ERROR|ERR|SEVERE|WARNING|WARN|NOTICE|INFO|DEBUG|DBG|TRACE|VERBOSE)\b/i;
const LEVEL_MAP = {
  fatal: "error", critical: "error", crit: "error", error: "error", err: "error", severe: "error",
  warning: "warn", warn: "warn", notice: "info", info: "info", debug: "debug", dbg: "debug", trace: "trace", verbose: "trace",
};
export const TS_RE = /^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?|\d{2}:\d{2}:\d{2}(?:[.,]\d+)?|[A-Z][a-z]{2} +\d+ \d{2}:\d{2}:\d{2})\]?/;
const CONT_RE = /^(\s+\S|\s*at\s|Caused by:|\s*\.\.\. \d+ (more|common frames)|Traceback|\s*File ")/;

export function levelOf(line) {
  if (line.startsWith("{")) {
    const m = line.match(/"(?:level|severity|lvl|log\.level|levelname)"\s*:\s*"?(\w+)/i);
    if (m) return LEVEL_MAP[m[1].toLowerCase()] || (/^[0-9]+$/.test(m[1]) ? pinoLevel(+m[1]) : "other");
  }
  const m = line.slice(0, 200).match(LEVEL_RE);
  if (m) return LEVEL_MAP[m[1].toLowerCase()];
  const a = line.match(/^\d{2}-\d{2} [\d:.]+\s+\d+\s+\d+ ([VDIWEF]) /); // logcat
  if (a) return { V: "trace", D: "debug", I: "info", W: "warn", E: "error", F: "error" }[a[1]];
  return "other";
}
const pinoLevel = (n) => (n >= 50 ? "error" : n >= 40 ? "warn" : n >= 30 ? "info" : n >= 20 ? "debug" : "trace");

export function parseEntries(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const entries = [];
  // If most lines start with a timestamp, any line without one belongs to the entry above it.
  const sampleLines = lines.slice(0, 500).filter((l) => l.trim());
  const tsMode = sampleLines.filter((l) => TS_RE.test(l)).length > sampleLines.length * 0.4;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = entries[entries.length - 1];
    if (prev && line !== "" && !TS_RE.test(line) && (CONT_RE.test(line) || tsMode)) {
      prev.lines.push(line);
      continue;
    }
    entries.push({ no: i + 1, lines: [line], level: levelOf(line) });
  }
  return entries;
}

function findJson(line) {
  const s = line.indexOf("{");
  const e = line.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    const v = JSON.parse(line.slice(s, e + 1));
    return typeof v === "object" && v ? v : null;
  } catch {
    return null;
  }
}

function searchRe(q, { regex, cs }) {
  if (!q) return null;
  try {
    return new RegExp(regex ? q : escRe(q), cs ? "g" : "gi");
  } catch {
    return undefined; // invalid
  }
}

function highlight(text, re) {
  if (!re) return esc(text);
  let out = "", last = 0;
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) {
    if (!m[0]) break;
    out += esc(text.slice(last, m.index)) + `<mark>${esc(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

function decorateFirst(line, re) {
  // timestamp + level token get colour, rest is highlighted text
  let html = "";
  let rest = line;
  const ts = rest.match(TS_RE);
  if (ts) {
    html += `<span class="log-ts">${highlight(ts[0], re)}</span>`;
    rest = rest.slice(ts[0].length);
  }
  const lv = rest.slice(0, 120).match(LEVEL_RE);
  if (lv) {
    const cls = LEVEL_MAP[lv[1].toLowerCase()];
    html += highlight(rest.slice(0, lv.index), re) + `<span class="lvl lvl-${cls}">${esc(lv[0])}</span>`;
    rest = rest.slice(lv.index + lv[0].length);
  }
  return html + highlight(rest, re);
}

const LEVELS = ["error", "warn", "info", "debug", "trace", "other"];
const SAMPLE_LOG = `2026-12-05 10:15:01.112 INFO  [main] c.f.onboarding.Application - Started Application in 4.21 seconds
2026-12-05 10:15:03.480 DEBUG [http-nio-8080-exec-1] c.f.onboarding.web.KycController - GET /v1/kyc/status userId=8812
2026-12-05 10:15:03.511 INFO  [http-nio-8080-exec-1] c.f.onboarding.service.KycService - payload {"userId":8812,"step":"PAN_VERIFY","attempt":2,"meta":{"source":"android","version":"7.4.1"}}
2026-12-05 10:15:04.002 WARN  [reactor-http-nio-3] c.f.onboarding.client.PanClient - Slow response from PAN provider: 2310ms
2026-12-05 10:15:04.920 ERROR [reactor-http-nio-3] c.f.onboarding.service.KycService - PAN verification failed for userId=8812
java.lang.IllegalStateException: Provider returned status 502
	at com.freecharge.onboarding.client.PanClient.verify(PanClient.kt:88)
	at com.freecharge.onboarding.service.KycService.verifyPan(KycService.kt:141)
	at reactor.core.publisher.MonoFlatMap$FlatMapMain.onNext(MonoFlatMap.java:132)
	at reactor.core.publisher.FluxMap$MapSubscriber.onNext(FluxMap.java:122)
	at io.netty.channel.nio.NioEventLoop.run(NioEventLoop.java:569)
Caused by: java.net.SocketTimeoutException: Read timed out
	at java.base/java.net.SocketInputStream.read(SocketInputStream.java:168)
	... 14 more
2026-12-05 10:15:05.010 INFO  [kafka-producer-1] c.f.onboarding.events.Publisher - Published KYC_FAILED to onboarding.events partition=3 offset=99812
2026-12-05 10:15:09.300 TRACE [scheduler-1] c.f.onboarding.jobs.RetryJob - tick
2026-12-05 10:15:10.774 INFO  [http-nio-8080-exec-4] c.f.onboarding.web.KycController - POST /v1/kyc/retry userId=8812 -> 202`;

// ── Log Viewer ────────────────────────────────────────────────────

export function logViewer(el, ctx) {
  const st = ctx.store;
  const o = Object.assign({ q: "", regex: false, cs: false, only: true, json: true, fold: true, wrap: true, hidden: [] }, st.get("opts", {}));
  const input = codeArea({ placeholder: "Paste logs or drop a .log file…", value: st.get("input", "") });
  input.classList.add("short");
  input.style.minHeight = "130px";
  const counts = h("div", { class: "counts" });
  const view = h("div", { class: "rich logs" });
  view.style.maxHeight = "none";
  const info = status();
  let entries = [], visible = [];

  const search = h("input", { class: "field", type: "search", placeholder: "Search… (highlights; toggle 'Only matches' to filter)", value: o.q, style: { flex: "1", minWidth: "220px" } });
  search.addEventListener("input", debounce(() => { o.q = search.value; draw(); }, 120));

  const toggles = optionsBar([
    { id: "regex", type: "check", label: "Regex" },
    { id: "cs", type: "check", label: "Match case" },
    { id: "only", type: "check", label: "Only matches" },
    { id: "json", type: "check", label: "Pretty JSON" },
    { id: "fold", type: "check", label: "Fold traces" },
    { id: "wrap", type: "check", label: "Wrap" },
  ], o, () => draw());

  function parse() {
    st.set("input", input.value.length < 2_000_000 ? input.value : "");
    entries = parseEntries(input.value);
    draw();
  }

  function draw() {
    st.set("opts", o);
    const re = searchRe(o.q, o);
    const c = Object.fromEntries(LEVELS.map((l) => [l, 0]));
    entries.forEach((e) => c[e.level]++);
    counts.replaceChildren(...LEVELS.filter((l) => c[l]).map((l) =>
      h("button", { type: "button", class: `tag ${l === "error" ? "pill-err" : l === "warn" ? "pill-warn" : ""}`, "aria-pressed": String(!o.hidden.includes(l)),
        onclick: () => { o.hidden = o.hidden.includes(l) ? o.hidden.filter((x) => x !== l) : [...o.hidden, l]; draw(); } },
        `${l.toUpperCase()} ${c[l]}`)));

    visible = entries.filter((e) => !o.hidden.includes(e.level));
    if (re && o.only) visible = visible.filter((e) => { re.lastIndex = 0; return e.lines.some((l) => { re.lastIndex = 0; return re.test(l); }); });

    view.classList.toggle("nowrap", !o.wrap);
    const LIMIT = 4000;
    const frag = document.createDocumentFragment();
    for (const e of visible.slice(0, LIMIT)) {
      const row = h("div", { class: `log-line lv-${e.level}` }, h("span", { class: "log-no" }, e.no));
      const text = h("div", { class: "log-text" });
      let html = decorateFirst(e.lines[0], re);
      if (o.json) {
        const j = findJson(e.lines[0]);
        if (j) html += `<span class="log-json">${highlight(JSON.stringify(j, null, 2), re)}</span>`;
      }
      const more = e.lines.slice(1);
      if (more.length) {
        const body = more.map((l) => highlight(l, re)).join("\n");
        const matchInside = re && more.some((l) => { re.lastIndex = 0; return re.test(l); });
        if (o.fold && !matchInside && more.length > 2) {
          html += `\n${highlight(more[0], re)}\n<span class="log-fold" data-fold>+ ${more.length - 1} more lines</span><span hidden>${more.slice(1).map((l) => highlight(l, re)).join("\n")}</span>`;
        } else html += "\n" + body;
      }
      text.innerHTML = html;
      row.append(text);
      frag.append(row);
    }
    view.replaceChildren(frag);
    if (!entries.length) view.append(h("p", { class: "muted" }, "Paste logs above — or ", btn("load a sample", () => { input.value = SAMPLE_LOG; parse(); }, "tiny ghost")));
    if (re === undefined) info.set("Invalid regular expression", "err");
    else info.set(entries.length ? `${visible.length} of ${entries.length} entries shown${visible.length > LIMIT ? ` (rendering first ${LIMIT})` : ""} · ${input.value.split("\n").length} lines` : "", "");
  }

  view.addEventListener("click", (e) => {
    const f = e.target.closest("[data-fold]");
    if (f) { f.nextElementSibling.hidden = false; f.remove(); }
  });
  input.addEventListener("input", debounce(parse, 200));

  const visibleText = () => visible.map((e) => e.lines.join("\n")).join("\n");
  el.append(
    pane("Raw log", input, [
      btn("Sample", () => { input.value = SAMPLE_LOG; parse(); }, "tiny ghost"),
      fileButton("Open file", ".log,.txt,.json,.out,text/*", async (f) => { input.value = await readFile(f); parse(); toast(`Loaded ${f.name}`); }),
      btn("Clear", () => { input.value = ""; parse(); }, "tiny ghost"),
    ]),
    h("div", { class: "opts", style: { marginTop: "12px" } }, search, counts),
    toggles,
    pane("Entries", h("div", { class: "out-col" }, view, info), [
      btn("Download shown", () => download(visibleText(), "filtered.log"), "tiny ghost"),
      btn("Copy shown", () => copy(visibleText()), "tiny"),
    ]),
  );
  fileButtonFix(el);
  parse();
}

function fileButtonFix(el) {
  el.querySelectorAll(".pane-tools > span > .btn").forEach((b) => b.classList.add("tiny"));
}

// ── JSON Lines Viewer ─────────────────────────────────────────────

function flatten(obj, prefix = "", out = {}, depth = 0) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v) && depth < 2) flatten(v, key, out, depth + 1);
    else out[key] = v;
  }
  return out;
}
const PREFERRED = ["timestamp", "@timestamp", "time", "ts", "date", "level", "severity", "lvl", "logger", "service", "msg", "message", "error", "err"];

export function jsonlViewer(el, ctx) {
  const st = ctx.store;
  const o = Object.assign({ q: "", cols: null, sort: null, dir: 1 }, st.get("opts", {}));
  const input = codeArea({ placeholder: '{"ts":"…","level":"info","msg":"…"}\none JSON object per line — or a JSON array', value: st.get("input", "") });
  input.style.minHeight = "130px";
  const colsBox = h("div", { class: "opts" });
  const out = h("div", { class: "out-col" });
  const detail = h("pre", { class: "rich", style: { minHeight: "0", maxHeight: "40vh", margin: 0 } });
  const detailPane = pane("Selected row", detail, [btn("Copy", () => copy(detail.textContent), "tiny")]);
  detailPane.hidden = true;
  const info = status();
  let rows = [], raw = [], keys = [];

  const search = h("input", { class: "field", type: "search", placeholder: "Filter rows…", value: o.q, style: { flex: 1, minWidth: "220px" } });
  search.addEventListener("input", debounce(() => { o.q = search.value; draw(); }, 120));

  function parse() {
    st.set("input", input.value.length < 2_000_000 ? input.value : "");
    raw = []; rows = [];
    let bad = 0;
    const t = input.value.trim();
    let items = [];
    if (t.startsWith("[")) {
      try { items = JSON.parse(t); } catch { items = []; bad++; }
    } else {
      for (const line of t.split("\n")) {
        const s = line.trim();
        if (!s) continue;
        const j = s.startsWith("{") ? safeParse(s) : findJson(s);
        if (j) items.push(j); else bad++;
      }
    }
    for (const it of items) { if (it && typeof it === "object") { raw.push(it); rows.push(flatten(it)); } }
    const freq = new Map();
    rows.forEach((r) => Object.keys(r).forEach((k) => freq.set(k, (freq.get(k) || 0) + 1)));
    keys = [...freq.keys()].sort((a, b) => {
      const pa = PREFERRED.indexOf(a), pb = PREFERRED.indexOf(b);
      if (pa !== pb) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
      return freq.get(b) - freq.get(a);
    });
    if (!o.cols || !o.cols.some((c) => keys.includes(c))) o.cols = keys.slice(0, 7);
    info.set(rows.length ? `${rows.length} rows${bad ? ` · ${bad} lines skipped (not JSON)` : ""}` : bad ? `${bad} lines could not be parsed as JSON` : "", bad && !rows.length ? "err" : "");
    drawCols();
    draw();
  }

  function drawCols() {
    colsBox.replaceChildren(h("span", { class: "opt-label muted" }, "Columns:"),
      ...keys.slice(0, 40).map((k) => h("label", { class: "opt check" },
        h("input", { type: "checkbox", checked: o.cols.includes(k), onchange: (e) => {
          o.cols = e.target.checked ? keys.filter((x) => x === k || o.cols.includes(x)) : o.cols.filter((x) => x !== k);
          draw();
        } }), k)));
  }

  function draw() {
    st.set("opts", o);
    const q = o.q.toLowerCase();
    let idx = rows.map((_, i) => i);
    if (q) idx = idx.filter((i) => JSON.stringify(raw[i]).toLowerCase().includes(q));
    if (o.sort) {
      const k = o.sort;
      idx.sort((a, b) => {
        const x = rows[a][k], y = rows[b][k];
        return (x > y ? 1 : x < y ? -1 : 0) * o.dir;
      });
    }
    const cols = o.cols.filter((c) => keys.includes(c));
    const t = h("table", { class: "data" },
      h("thead", {}, h("tr", {}, cols.map((c) => h("th", { class: "sortable", onclick: () => { o.dir = o.sort === c ? -o.dir : 1; o.sort = c; draw(); } },
        c, o.sort === c ? (o.dir > 0 ? " ↑" : " ↓") : "")))),
      h("tbody", {}, idx.slice(0, 3000).map((i) => {
        const r = rows[i];
        const lv = levelOf(JSON.stringify(raw[i]).slice(0, 300));
        return h("tr", { class: lv === "error" ? "lv-error" : lv === "warn" ? "lv-warn" : "", style: { cursor: "pointer" },
          onclick: () => { detail.textContent = JSON.stringify(raw[i], null, 2); detailPane.hidden = false; } },
          cols.map((c) => {
            const v = r[c];
            return h("td", {}, v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
          }));
      })));
    out.replaceChildren(h("div", { class: "table-wrap" }, t), info);
  }

  input.addEventListener("input", debounce(parse, 200));
  const sample = [
    { ts: "2026-12-05T10:15:03.511Z", level: "info", service: "kyc", msg: "status requested", userId: 8812, http: { method: "GET", path: "/v1/kyc/status", status: 200, ms: 31 } },
    { ts: "2026-12-05T10:15:04.002Z", level: "warn", service: "kyc", msg: "slow upstream", upstream: "pan-provider", http: { ms: 2310 } },
    { ts: "2026-12-05T10:15:04.920Z", level: "error", service: "kyc", msg: "PAN verification failed", userId: 8812, err: { type: "IllegalStateException", message: "Provider returned status 502" } },
    { ts: "2026-12-05T10:15:05.010Z", level: "info", service: "events", msg: "published KYC_FAILED", partition: 3, offset: 99812 },
  ].map((x) => JSON.stringify(x)).join("\n");

  el.append(
    pane("JSON lines", input, [
      btn("Sample", () => { input.value = sample; parse(); }, "tiny ghost"),
      fileButton("Open file", ".json,.jsonl,.ndjson,.log,.txt", async (f) => { input.value = await readFile(f); parse(); }),
      btn("Clear", () => { input.value = ""; parse(); }, "tiny ghost"),
    ]),
    h("div", { class: "opts", style: { marginTop: "12px" } }, search),
    colsBox,
    pane("Table", out, [btn("Export CSV", () => {
      const cols = o.cols;
      const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
      download(csv, "logs.csv", "text/csv");
    }, "tiny ghost")]),
    h("div", { style: { marginTop: "12px" } }, detailPane),
  );
  fileButtonFix(el);
  parse();
}
const safeParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const csvCell = (v) => {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ── grep ──────────────────────────────────────────────────────────

export function grep(el, ctx) {
  transform(el, ctx, {
    placeholder: "Paste text or logs…",
    sampleText: SAMPLE_LOG,
    defaults: { pattern: "ERROR|WARN", regex: true, cs: false, invert: false, ctx: 0, nums: true },
    options: [
      { id: "pattern", type: "text", label: "Pattern", width: "220px" },
      { id: "regex", type: "check", label: "Regex" },
      { id: "cs", type: "check", label: "Match case" },
      { id: "invert", type: "check", label: "Invert (-v)" },
      { id: "ctx", type: "number", label: "Context (-C)", min: 0, max: 50 },
      { id: "nums", type: "check", label: "Line numbers" },
    ],
    run(text, o) {
      const lines = text.split(/\r?\n/);
      if (!o.pattern) return { text, info: `${lines.length} lines` };
      let re;
      try { re = new RegExp(o.regex ? o.pattern : escRe(o.pattern), o.cs ? "" : "i"); } catch (e) { return { error: e.message }; }
      const hit = lines.map((l) => re.test(l) !== o.invert);
      const keep = new Array(lines.length).fill(false);
      const c = Math.max(0, o.ctx | 0);
      hit.forEach((x, i) => { if (x) for (let j = Math.max(0, i - c); j <= Math.min(lines.length - 1, i + c); j++) keep[j] = true; });
      const out = [];
      let last = -2;
      const w = String(lines.length).length;
      keep.forEach((k, i) => {
        if (!k) return;
        if (c && last >= 0 && i !== last + 1) out.push("--");
        out.push(o.nums ? `${String(i + 1).padStart(w)}${hit[i] ? ":" : "-"} ${lines[i]}` : lines[i]);
        last = i;
      });
      const n = hit.filter(Boolean).length;
      return { text: out.join("\n"), info: `${n} matching line${n === 1 ? "" : "s"} of ${lines.length}` };
    },
  });
}

// ── Stack trace ───────────────────────────────────────────────────

export function stackTrace(el, ctx) {
  const sample = "java.lang.IllegalStateException: Provider returned status 502\\n\\tat com.freecharge.onboarding.client.PanClient.verify(PanClient.kt:88)\\n\\tat com.freecharge.onboarding.service.KycService.verifyPan(KycService.kt:141)\\n\\tat reactor.core.publisher.MonoFlatMap$FlatMapMain.onNext(MonoFlatMap.java:132)\\n\\tat reactor.core.publisher.FluxMap$MapSubscriber.onNext(FluxMap.java:122)\\n\\tat reactor.core.publisher.Operators$MonoSubscriber.complete(Operators.java:1840)\\n\\tat io.netty.channel.nio.NioEventLoop.run(NioEventLoop.java:569)\\nCaused by: java.net.SocketTimeoutException: Read timed out\\n\\tat java.base/java.net.SocketInputStream.read(SocketInputStream.java:168)\\n\\t... 14 more";
  transform(el, ctx, {
    placeholder: "Paste a stack trace — escaped one-liners from JSON logs are fine…",
    sampleText: sample,
    defaults: { pkg: "com.freecharge", fold: true },
    options: [
      { id: "pkg", type: "text", label: "Your code (prefix or path)", placeholder: "com.acme, src/", width: "200px" },
      { id: "fold", type: "check", label: "Fold framework frames" },
    ],
    outLabel: "Readable trace",
    run(text, o) {
      let t = text.trim().replace(/^"|"$/g, "");
      if (/\\n|\\t/.test(t) && t.split("\n").length < 3) {
        t = t.replace(/\\r\\n|\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
      if (t.split("\n").length < 3) {
        t = t.replace(/\s+(at\s+[\w$.<>/]+\()/g, "\n\tat $1").replace(/\s*(Caused by:)/g, "\n$1").replace(/\s+(\.\.\. \d+ more)/g, "\n\t$1");
      }
      const lines = t.split(/\r?\n/);
      const prefixes = o.pkg.split(",").map((s) => s.trim()).filter(Boolean);
      const isFrame = (l) => /^\s*(at\s|File "|\.\.\. \d+)/.test(l);
      const mine = (l) => prefixes.some((p) => l.includes(p)) || (/^\s*File "/.test(l) && !/site-packages|dist-packages|lib\/python/.test(l) && !prefixes.length) || (/^\s*at\s/.test(l) && /\((\/|\.\/|src)/.test(l) && !/node_modules|node:internal/.test(l));
      const out = [];
      let run = [];
      const flush = () => {
        if (!run.length) return;
        if (o.fold && run.length > 2) {
          out.push(`<span class="frame-lib">${esc(run[0])}</span>`);
          out.push(`<details style="display:inline"><summary class="log-fold" style="display:inline">… ${run.length - 1} framework frames</summary>${run.slice(1).map((l) => `<span class="frame-lib">${esc(l)}</span>`).join("\n")}</details>`);
        } else run.forEach((l) => out.push(`<span class="frame-lib">${esc(l)}</span>`));
        run = [];
      };
      let mineCount = 0;
      for (const l of lines) {
        if (isFrame(l) && !mine(l)) { run.push(l); continue; }
        flush();
        if (isFrame(l)) { mineCount++; out.push(`<span class="frame-mine">${esc(l)}</span>`); }
        else if (/^(Caused by:|\S+(Exception|Error)\b|Traceback|\w*Error:)/.test(l)) out.push(`<span class="frame-cause">${esc(l)}</span>`);
        else out.push(esc(l));
      }
      flush();
      return { html: `<div style="white-space:pre-wrap">${out.join("\n")}</div>`, text: t, info: `${lines.length} lines · ${mineCount} frame${mineCount === 1 ? "" : "s"} in your code` };
    },
  });
}

// ── Escape / Unescape ─────────────────────────────────────────────

const ESC = {
  json: {
    enc: (s) => JSON.stringify(s).slice(1, -1),
    dec: (s) => {
      const t = s.trim();
      return JSON.parse(/^".*"$/s.test(t) ? t : `"${t}"`);
    },
  },
  js: {
    enc: (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/`/g, "\\`").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/\$\{/g, "\\${"),
    dec: (s) => s.replace(/\\(u\{[0-9a-f]+\}|u[0-9a-f]{4}|x[0-9a-f]{2}|.)/gi, (_, c) => {
      if (c[0] === "u") return String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ""), 16));
      if (c[0] === "x") return String.fromCharCode(parseInt(c.slice(1), 16));
      return { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", 0: "\0" }[c] ?? c;
    }),
  },
  java: {
    enc: (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t"),
    dec: (s) => ESC.js.dec(s),
  },
  sql: { enc: (s) => s.replace(/'/g, "''"), dec: (s) => s.replace(/''/g, "'") },
  csv: {
    enc: (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s),
    dec: (s) => (/^".*"$/s.test(s) ? s.slice(1, -1).replace(/""/g, '"') : s),
  },
  shell: { enc: (s) => `'${s.replace(/'/g, `'\\''`)}'`, dec: (s) => s.replace(/^'|'$/g, "").replace(/'\\''/g, "'") },
  regex: { enc: (s) => escRe(s), dec: (s) => s.replace(/\\([.*+?^${}()|[\]\\/])/g, "$1") },
  literal: {
    enc: (s) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t"),
    dec: (s) => s.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\"),
  },
};

export function escape(el, ctx) {
  transform(el, ctx, {
    sampleText: 'Error: \\"user\\" not found\\n\\tat handler (app.js:12)\\n\\tpath=C:\\\\temp',
    defaults: { mode: "dec", fmt: "literal" },
    options: [
      { id: "mode", type: "seg", choices: [["dec", "Unescape"], ["enc", "Escape"]] },
      { id: "fmt", type: "select", label: "Format", choices: [
        ["literal", "\\n \\t \\\" literals (logs)"], ["json", "JSON string"], ["js", "JavaScript"], ["java", "Java / Kotlin"],
        ["sql", "SQL ('')"], ["csv", "CSV field"], ["shell", "Shell (single quotes)"], ["regex", "Regex"]] },
    ],
    run: (s, o) => ESC[o.fmt][o.mode](s),
  });
}
