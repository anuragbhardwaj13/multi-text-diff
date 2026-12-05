import { h, esc, escRe, transform, codeArea, pane, btn, copy, debounce, status, utf8Len, fmtBytes } from "../ui.js";

const PROSE = `Release notes — v7.4.1

KYC retries now back off exponentially. If the PAN provider is slow, the app waits 2s, 4s, then 8s before giving up and shows a clear message.

Fixed: the onboarding screen could show a blank state on Android 14 when the network dropped mid-request. QA verified on Pixel 7 and Galaxy S23.`;

// ── Word & character counter ─────────────────────────────────────

export function stats(el, ctx) {
  const st = ctx.store;
  const input = codeArea({ placeholder: "Type or paste text…", value: st.get("input", "") });
  input.classList.add("wrap");
  const grid = h("div", { class: "stat-grid" });
  const extra = h("div", { class: "grid2", style: { marginTop: "12px" } });
  const limits = [["X / Twitter", 280], ["SMS", 160], ["Meta title", 60], ["Meta description", 160], ["LinkedIn post", 3000], ["DB VARCHAR(255)", 255]];

  const run = () => {
    const t = input.value;
    st.set("input", t);
    const words = t.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || [];
    const chars = [...t].length;
    const lines = t ? t.split(/\r?\n/).length : 0;
    const sentences = (t.match(/[^.!?\n]+[.!?]+(\s|$)/g) || []).length || (words.length ? 1 : 0);
    const paras = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const mins = words.length / 230;
    const cells = [
      [words.length.toLocaleString(), "Words"],
      [chars.toLocaleString(), "Characters"],
      [[...t.replace(/\s/g, "")].length.toLocaleString(), "Without spaces"],
      [lines.toLocaleString(), "Lines"],
      [sentences.toLocaleString(), "Sentences"],
      [paras.toLocaleString(), "Paragraphs"],
      [utf8Len(t).toLocaleString(), "UTF-8 bytes"],
      [t.length.toLocaleString(), "UTF-16 units (JS .length)"],
      [mins < 1 ? `${Math.round(mins * 60)}s` : `${Math.round(mins)} min`, "Reading time"],
      [`${Math.round(words.length / 130)} min`, "Speaking time"],
    ];
    grid.replaceChildren(...cells.map(([v, l]) => h("div", { class: "stat" }, h("b", {}, v), h("span", {}, l))));

    const freq = new Map();
    const stop = new Set("the a an and or of to in is it on for with as at by be this that are was from".split(" "));
    words.forEach((w) => { const k = w.toLowerCase(); if (!stop.has(k) && k.length > 1) freq.set(k, (freq.get(k) || 0) + 1); });
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 12);
    const len = chars;
    extra.replaceChildren(
      h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Top words")),
        h("table", { class: "kv" }, h("tbody", {}, top.length ? top.map(([w, n]) => h("tr", {}, h("th", {}, w), h("td", {}, `${n}×`))) : h("tr", {}, h("td", { class: "muted" }, "—"))))),
      h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Length limits")),
        h("table", { class: "kv" }, h("tbody", {}, limits.map(([n, max]) => h("tr", {}, h("th", {}, n),
          h("td", {}, h("span", { class: `tag ${len > max ? "pill-err" : "pill-ok"}` }, `${len} / ${max}`), len > max ? ` ${len - max} over` : ` ${max - len} left`)))))),
    );
  };
  input.addEventListener("input", debounce(run, 60));
  el.append(grid, pane("Text", input, [btn("Sample", () => { input.value = PROSE; run(); }, "tiny ghost"), btn("Clear", () => { input.value = ""; run(); }, "tiny ghost")]), extra);
  run();
}

// ── Invisible characters ──────────────────────────────────────────

const INVIS = {
  "\u200B": "ZWSP", "\u200C": "ZWNJ", "\u200D": "ZWJ", "\u2060": "WJ", "\uFEFF": "BOM", "\u00A0": "NBSP", "\u202F": "NNBSP",
  "\u2007": "FIGSP", "\u2009": "THINSP", "\u200A": "HAIRSP", "\u3000": "IDSP", "\u00AD": "SHY", "\u200E": "LRM", "\u200F": "RLM",
  "\u202A": "LRE", "\u202B": "RLE", "\u202C": "PDF", "\u202D": "LRO", "\u202E": "RLO", "\u2028": "LSEP", "\u2029": "PSEP", "\u0000": "NUL",
};
export function invisible(el, ctx) {
  transform(el, ctx, {
    sampleText: "user\u200B@example.com\u00A0\nSELECT * FROM users\u202F WHERE id = 1;\r\n\tpassword:\u00A0hunter2\uFEFF",
    defaults: { mode: "show", tabs: true },
    options: [
      { id: "mode", type: "seg", choices: [["show", "Reveal"], ["clean", "Clean"]] },
      { id: "tabs", type: "check", label: "Also mark tabs, CR and trailing spaces" },
    ],
    run(text, o) {
      const found = new Map();
      const note = (k) => found.set(k, (found.get(k) || 0) + 1);
      if (o.mode === "clean") {
        let t = text.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD\u202A-\u202E\u0000]/g, (c) => { note(INVIS[c]); return ""; })
          .replace(/[\u00A0\u202F\u2007\u2009\u200A\u3000]/g, (c) => { note(INVIS[c]); return " "; })
          .replace(/[\u2028\u2029]/g, (c) => { note(INVIS[c]); return "\n"; });
        if (o.tabs) t = t.replace(/\r\n?/g, () => { note("CR"); return "\n"; }).replace(/[ \t]+$/gm, (m) => { note("trailing"); return ""; });
        return { text: t, info: found.size ? `Removed: ${[...found].map(([k, n]) => `${k}×${n}`).join(", ")}` : "Nothing to clean" };
      }
      let html = "";
      for (const c of text) {
        if (INVIS[c]) { note(INVIS[c]); html += `<span class="tag pill-err" title="U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}">${INVIS[c]}</span>`; }
        else if (o.tabs && c === "\t") { note("TAB"); html += `<span class="tag">→</span>\t`; }
        else if (o.tabs && c === "\r") { note("CR"); html += `<span class="tag pill-warn">CR</span>`; }
        else if (c === "\n") html += `<span class="dim">¶</span>\n`;
        else if (/[\u0080-￿]/.test(c) && !/[\p{L}\p{N}\p{P}\p{S}\p{Zs}]/u.test(c)) { note("other"); html += `<span class="tag pill-warn">U+${c.codePointAt(0).toString(16).toUpperCase()}</span>`; }
        else html += esc(c);
      }
      if (o.tabs) html = html.replace(/( +)(<span class="dim">¶<\/span>)/g, (_, sp, p) => { note("trailing"); return `<span class="hl">${"·".repeat(sp.length)}</span>${p}`; });
      return { html: `<div style="white-space:pre-wrap">${html}</div>`, text, info: found.size ? `Found: ${[...found].map(([k, n]) => `${k}×${n}`).join(", ")}` : "No hidden characters" };
    },
  });
}

// ── Text diff ─────────────────────────────────────────────────────

function lcs(a, b, eq = (x, y) => x === y) {
  const n = a.length, m = b.length;
  if (n * m > 9_000_000) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push(["=", i++, j++]); }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push(["-", i++, -1]);
    else ops.push(["+", -1, j++]);
  }
  while (i < n) ops.push(["-", i++, -1]);
  while (j < m) ops.push(["+", -1, j++]);
  return ops;
}
function wordDiff(a, b) {
  const ta = a.match(/\s+|\w+|[^\s\w]/g) || [], tb = b.match(/\s+|\w+|[^\s\w]/g) || [];
  const ops = lcs(ta, tb);
  if (!ops) return [esc(a), esc(b)];
  let l = "", r = "";
  for (const [op, i, j] of ops) {
    if (op === "=") { l += esc(ta[i]); r += esc(tb[j]); }
    else if (op === "-") l += `<span class="w-del">${esc(ta[i])}</span>`;
    else r += `<span class="w-add">${esc(tb[j])}</span>`;
  }
  return [l, r];
}

export function diff(el, ctx) {
  const st = ctx.store;
  const o = Object.assign({ ws: false, cs: true, only: false }, st.get("opts", {}));
  const A = codeArea({ placeholder: "Original", value: st.get("a", "") });
  const B = codeArea({ placeholder: "Changed", value: st.get("b", "") });
  A.style.minHeight = B.style.minHeight = "28vh";
  const out = h("div", { class: "rich diff", style: { maxHeight: "none", minHeight: "0", padding: 0 } });
  const s = status();
  const run = () => {
    st.set("a", A.value); st.set("b", B.value); st.set("opts", o);
    if (!A.value && !B.value) { out.replaceChildren(h("p", { class: "muted", style: { padding: "12px", margin: 0 } }, "Paste two versions above.")); s.set(""); return; }
    const la = A.value.split(/\r?\n/), lb = B.value.split(/\r?\n/);
    const norm = (x) => { let y = o.ws ? x.replace(/\s+/g, " ").trim() : x; return o.cs ? y : y.toLowerCase(); };
    const ops = lcs(la, lb, (x, y) => norm(x) === norm(y));
    if (!ops) { s.set("Too large for an in-browser diff (try under ~3000 lines each).", "err"); out.replaceChildren(); return; }
    const rows = [];
    let k = 0, add = 0, del = 0;
    while (k < ops.length) {
      if (ops[k][0] === "=") { rows.push(["=", ops[k][1], ops[k][2]]); k++; continue; }
      const dels = [], adds = [];
      while (k < ops.length && ops[k][0] !== "=") { (ops[k][0] === "-" ? dels : adds).push(ops[k]); k++; }
      del += dels.length; add += adds.length;
      for (let x = 0; x < Math.max(dels.length, adds.length); x++) rows.push(["~", dels[x]?.[1] ?? -1, adds[x]?.[2] ?? -1]);
    }
    const frag = document.createDocumentFragment();
    let gap = false;
    rows.forEach(([t, i, j], idx) => {
      if (o.only && t === "=" && !rows.slice(Math.max(0, idx - 2), idx + 3).some((r) => r[0] !== "=")) {
        if (!gap) frag.append(h("div", { class: "diff-row" }, h("div", { class: "no" }, "⋯"), h("div", {}), h("div", { class: "no" }, "⋯"), h("div", {})));
        gap = true;
        return;
      }
      gap = false;
      let L = i >= 0 ? esc(la[i]) : "", R = j >= 0 ? esc(lb[j]) : "";
      if (t === "~" && i >= 0 && j >= 0) [L, R] = wordDiff(la[i], lb[j]);
      const row = h("div", { class: "diff-row" },
        h("div", { class: "no" }, i >= 0 ? i + 1 : ""), h("div", { class: t === "=" ? "" : i >= 0 ? "d-del" : "d-empty", html: L || " " }),
        h("div", { class: "no" }, j >= 0 ? j + 1 : ""), h("div", { class: t === "=" ? "" : j >= 0 ? "d-add" : "d-empty", html: R || " " }));
      frag.append(row);
    });
    out.replaceChildren(frag);
    s.set(add || del ? `${del} line${del === 1 ? "" : "s"} removed · ${add} added` : A.value || B.value ? "Identical" : "", add || del ? "warn" : "ok");
  };
  const deb = debounce(run, 250);
  A.addEventListener("input", deb); B.addEventListener("input", deb);
  const chk = (id, label) => h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: o[id], onchange: (e) => { o[id] = e.target.checked; run(); } }), label);
  el.append(
    h("div", { class: "opts" }, chk("ws", "Ignore whitespace"), h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: !o.cs, onchange: (e) => { o.cs = !e.target.checked; run(); } }), "Ignore case"), chk("only", "Only changes"),
      btn("Swap", () => { [A.value, B.value] = [B.value, A.value]; run(); }, "ghost tiny"),
      btn("Sample", () => { A.value = "server.port=8080\nkyc.retry.max=3\nkyc.retry.backoff=1000\nfeature.newFlow=false\nlog.level=INFO"; B.value = "server.port=8080\nkyc.retry.max=5\nkyc.retry.backoff=2000\nfeature.newFlow=true\nlog.level=INFO\nkafka.topic=onboarding.events"; run(); }, "ghost tiny")),
    h("div", { class: "panes" }, pane("Original", A), pane("Changed", B)),
    h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Differences")), out, s),
  );
  run();
}

// ── Case converter ────────────────────────────────────────────────

const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").split(/[^A-Za-z0-9À-￿]+/).filter(Boolean);
const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
export const CASES = {
  camel: (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join(""),
  pascal: (s) => words(s).map(cap).join(""),
  snake: (s) => words(s).map((w) => w.toLowerCase()).join("_"),
  constant: (s) => words(s).map((w) => w.toUpperCase()).join("_"),
  kebab: (s) => words(s).map((w) => w.toLowerCase()).join("-"),
  train: (s) => words(s).map(cap).join("-"),
  dot: (s) => words(s).map((w) => w.toLowerCase()).join("."),
  path: (s) => words(s).map((w) => w.toLowerCase()).join("/"),
  title: (s) => s.toLowerCase().replace(/(^|[\s\-_(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()),
  sentence: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()),
  upper: (s) => s.toUpperCase(),
  lower: (s) => s.toLowerCase(),
  invert: (s) => [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(""),
};
export function caseConvert(el, ctx) {
  transform(el, ctx, {
    sampleText: "user account id\nHTTPResponseCode\nkyc_retry_count\nmax-login-attempts",
    defaults: { to: "camel", perLine: true },
    options: [
      { id: "to", type: "select", label: "Convert to", choices: [
        ["camel", "camelCase"], ["pascal", "PascalCase"], ["snake", "snake_case"], ["constant", "CONSTANT_CASE"], ["kebab", "kebab-case"],
        ["train", "Train-Case"], ["dot", "dot.case"], ["path", "path/case"], ["title", "Title Case"], ["sentence", "Sentence case"],
        ["upper", "UPPERCASE"], ["lower", "lowercase"], ["invert", "iNVERT cASE"]] },
      { id: "perLine", type: "check", label: "Each line separately" },
    ],
    run: (s, o) => (o.perLine ? s.split("\n").map(CASES[o.to]).join("\n") : CASES[o.to](s)),
  });
}

// ── Line tools ────────────────────────────────────────────────────

export function lines(el, ctx) {
  transform(el, ctx, {
    sampleText: "banana\napple\n\ncherry\napple\n  date  \nBanana\n10\n9\n100",
    defaults: { sort: "asc", natural: true, unique: true, ci: false, trim: true, empty: true, reverse: false, number: false },
    options: [
      { id: "sort", type: "select", label: "Sort", choices: [["none", "Keep order"], ["asc", "A → Z"], ["desc", "Z → A"], ["len", "By length"], ["shuffle", "Shuffle"]] },
      { id: "natural", type: "check", label: "Natural (2 < 10)" },
      { id: "unique", type: "check", label: "Remove duplicates" },
      { id: "ci", type: "check", label: "Ignore case" },
      { id: "trim", type: "check", label: "Trim" },
      { id: "empty", type: "check", label: "Drop empty" },
      { id: "reverse", type: "check", label: "Reverse" },
      { id: "number", type: "check", label: "Number lines" },
    ],
    run(text, o) {
      let L = text.split(/\r?\n/);
      const before = L.length;
      if (o.trim) L = L.map((l) => l.trim());
      if (o.empty) L = L.filter((l) => l.trim() !== "");
      let dups = 0;
      if (o.unique) {
        const seen = new Set();
        L = L.filter((l) => { const k = o.ci ? l.toLowerCase() : l; if (seen.has(k)) { dups++; return false; } seen.add(k); return true; });
      }
      const coll = new Intl.Collator(undefined, { numeric: o.natural, sensitivity: o.ci ? "base" : "variant" });
      if (o.sort === "asc") L.sort(coll.compare);
      else if (o.sort === "desc") L.sort((a, b) => coll.compare(b, a));
      else if (o.sort === "len") L.sort((a, b) => a.length - b.length || coll.compare(a, b));
      else if (o.sort === "shuffle") for (let i = L.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [L[i], L[j]] = [L[j], L[i]]; }
      if (o.reverse) L.reverse();
      if (o.number) { const w = String(L.length).length; L = L.map((l, i) => `${String(i + 1).padStart(w)}. ${l}`); }
      return { text: L.join("\n"), info: `${before} lines in → ${L.length} out${dups ? ` · ${dups} duplicates removed` : ""}` };
    },
  });
}

// ── List formatter ────────────────────────────────────────────────

export function list(el, ctx) {
  transform(el, ctx, {
    sampleText: "8812\n9021\n7734\n6650",
    defaults: { preset: "sql", quote: "'", sep: ", ", wrapL: "(", wrapR: ")", prefix: "", suffix: "", dedupe: true },
    options: [
      { id: "preset", type: "seg", choices: [["sql", "SQL IN"], ["json", "JSON array"], ["csv", "Comma list"], ["custom", "Custom"], ["split", "Split → lines"]] },
      { id: "quote", type: "select", label: "Quote", choices: [["'", "'single'"], ['"', '"double"'], ["", "none"]], when: (o) => o.preset === "custom" },
      { id: "sep", type: "text", label: "Separator", width: "60px", when: (o) => o.preset === "custom" || o.preset === "split" },
      { id: "prefix", type: "text", label: "Prefix", width: "70px", when: (o) => o.preset === "custom" },
      { id: "suffix", type: "text", label: "Suffix", width: "70px", when: (o) => o.preset === "custom" },
      { id: "wrapL", type: "text", label: "Open", width: "44px", when: (o) => o.preset === "custom" },
      { id: "wrapR", type: "text", label: "Close", width: "44px", when: (o) => o.preset === "custom" },
      { id: "dedupe", type: "check", label: "Dedupe" },
    ],
    run(text, o) {
      if (o.preset === "split") {
        const sep = o.sep || ",";
        let items = text.replace(/^[\s([{]+|[\s)\]}]+$/g, "").split(sep.trim() ? new RegExp(`\\s*${escRe(sep.trim())}\\s*`) : sep).map((x) => x.trim().replace(/^(['"`])(.*)\1$/, "$2")).filter(Boolean);
        if (o.dedupe) items = [...new Set(items)];
        return { text: items.join("\n"), info: `${items.length} items` };
      }
      let items = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (o.dedupe) items = [...new Set(items)];
      const numeric = items.every((x) => /^-?\d+(\.\d+)?$/.test(x));
      let out;
      if (o.preset === "sql") out = `(${items.map((x) => (numeric ? x : `'${x.replace(/'/g, "''")}'`)).join(", ")})`;
      else if (o.preset === "json") out = JSON.stringify(items.map((x) => (numeric ? Number(x) : x)));
      else if (o.preset === "csv") out = items.join(", ");
      else out = o.wrapL + items.map((x) => `${o.prefix}${o.quote}${x}${o.quote}${o.suffix}`).join(o.sep) + o.wrapR;
      return { text: out, info: `${items.length} items${numeric ? " · numbers left unquoted" : ""}` };
    },
  });
}

// ── Find & replace ────────────────────────────────────────────────

export function replace(el, ctx) {
  transform(el, ctx, {
    sampleText: "userId=8812 status=FAILED\nuserId=9021 status=OK\nuserId=7734 status=FAILED",
    defaults: { find: "userId=(\\d+)", repl: "user:$1", regex: true, cs: true, all: true, multi: true },
    options: [
      { id: "find", type: "text", label: "Find", width: "200px" },
      { id: "repl", type: "text", label: "Replace", width: "160px", placeholder: "$1, $<name>, \\n" },
      { id: "regex", type: "check", label: "Regex" },
      { id: "cs", type: "check", label: "Match case" },
      { id: "all", type: "check", label: "All" },
      { id: "multi", type: "check", label: "^ $ per line", when: (o) => o.regex },
    ],
    run(text, o) {
      if (!o.find) return text;
      let re;
      try { re = new RegExp(o.regex ? o.find : escRe(o.find), `${o.all ? "g" : ""}${o.cs ? "" : "i"}${o.multi && o.regex ? "m" : ""}u`); } catch (e) { return { error: e.message }; }
      const n = (text.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")) || []).length;
      const repl = o.regex ? o.repl.replace(/\\n/g, "\n").replace(/\\t/g, "\t") : o.repl.replace(/\$/g, "$$$$");
      return { text: text.replace(re, repl), info: `${n} match${n === 1 ? "" : "es"}${!o.all && n > 1 ? " · replaced first only" : ""}` };
    },
  });
}

// ── Extract ───────────────────────────────────────────────────────

const PATTERNS = {
  email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/g,
  url: /\bhttps?:\/\/[^\s"'<>)\]]+/g,
  ipv4: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  ipv6: /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi,
  uuid: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
  number: /-?\b\d+(?:\.\d+)?\b/g,
  phone: /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}\b/g,
  hex: /#(?:[0-9a-f]{3}){1,2}\b/gi,
  date: /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,
  jwt: /\beyJ[\w-]+\.eyJ[\w-]+\.[\w-]*/g,
  hashtag: /(?:^|\s)(#[\p{L}\d_]+)/gu,
};
export function extract(el, ctx) {
  transform(el, ctx, {
    sampleText: "2026-12-05 ERROR user=asha.verma@example.com ip=10.24.3.18 req=9f1c2e44-1b7a-4c3e-9a0d-2f7b9c1d8e55 url=https://api.example.com/v1/kyc?id=8812 phone=+91 98765 43210",
    defaults: { what: "email", unique: true, sort: false },
    options: [
      { id: "what", type: "select", label: "Extract", choices: [["email", "Emails"], ["url", "URLs"], ["ipv4", "IPv4 addresses"], ["ipv6", "IPv6 addresses"], ["uuid", "UUIDs"], ["date", "Dates / timestamps"], ["jwt", "JWTs"], ["number", "Numbers"], ["phone", "Phone numbers"], ["hex", "Hex colours"], ["hashtag", "Hashtags"], ["custom", "Custom regex…"]] },
      { id: "custom", type: "text", label: "Regex", width: "200px", when: (o) => o.what === "custom" },
      { id: "unique", type: "check", label: "Unique" },
      { id: "sort", type: "check", label: "Sort" },
    ],
    run(text, o) {
      let re = PATTERNS[o.what];
      if (o.what === "custom") { if (!o.custom) return ""; try { re = new RegExp(o.custom, "g"); } catch (e) { return { error: e.message }; } }
      let found = [...text.matchAll(re)].map((m) => (o.what === "hashtag" ? m[1] : m[0]).trim());
      if (o.unique) found = [...new Set(found)];
      if (o.sort) found.sort();
      return { text: found.join("\n"), info: `${found.length} found` };
    },
  });
}

// ── Slugify ───────────────────────────────────────────────────────

export function slugify(el, ctx) {
  transform(el, ctx, {
    sampleText: "KYC Retry: Back-off & Ünïcödé — v7.4.1!",
    defaults: { sep: "-", lower: true, perLine: true },
    options: [
      { id: "sep", type: "select", label: "Separator", choices: [["-", "hyphen -"], ["_", "underscore _"], [".", "dot ."]] },
      { id: "lower", type: "check", label: "Lowercase" },
      { id: "perLine", type: "check", label: "Each line" },
    ],
    run(s, o) {
      const one = (x) => {
        let t = x.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^A-Za-z0-9]+/g, o.sep).replace(new RegExp(`^${escRe(o.sep)}+|${escRe(o.sep)}+$`, "g"), "");
        return o.lower ? t.toLowerCase() : t;
      };
      return o.perLine ? s.split("\n").map(one).join("\n") : one(s);
    },
  });
}

// ── Markdown ──────────────────────────────────────────────────────

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => (/^(https?:|data:image\/)/.test(u) ? `<img alt="${a}" src="${u}">` : a))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => (/^(https?:|mailto:|#|\/)/.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t))
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "<strong>$1$2</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>");
}
export function md(src) {
  const L = src.replace(/\r\n?/g, "\n").split("\n");
  let out = "", i = 0;
  while (i < L.length) {
    const l = L[i];
    let m;
    if (/^```/.test(l)) {
      const buf = [];
      i++;
      while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]);
      i++;
      out += `<pre><code>${esc(buf.join("\n"))}</code></pre>`;
    } else if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out += "<hr>"; i++; }
    else if (/^>/.test(l)) { const b = []; while (i < L.length && /^>/.test(L[i])) b.push(L[i++].replace(/^>\s?/, "")); out += `<blockquote>${md(b.join("\n"))}</blockquote>`; }
    else if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d/.test(l);
      const items = [];
      while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) {
        let t = L[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, "");
        t = t.replace(/^\[( |x)\]\s/i, (_, x) => `<input type="checkbox" disabled ${x.trim() ? "checked" : ""}> `);
        items.push(`<li>${t.startsWith("<input") ? t.slice(0, t.indexOf(">") + 2) + inline(t.slice(t.indexOf(">") + 2)) : inline(t)}</li>`);
      }
      out += ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`;
    } else if (/\|/.test(l) && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || "")) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(l);
      i += 2;
      let body = "";
      while (i < L.length && /\|/.test(L[i])) body += `<tr>${cells(L[i++]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`;
      out += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
    } else if (!l.trim()) i++;
    else {
      const p = [];
      while (i < L.length && L[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s)/.test(L[i])) p.push(L[i++]);
      out += `<p>${p.map(inline).join("<br>")}</p>`;
    }
  }
  return out;
}
export function markdown(el, ctx) {
  const r = transform(el, ctx, {
    sampleText: "# Release 7.4.1\n\n**KYC retries** now back off: `2s → 4s → 8s`.\n\n## Checklist\n\n- [x] Unit tests\n- [x] QA on Pixel 7\n- [ ] Rollout to 100%\n\n| Env | Status |\n|---|---|\n| staging | ✅ |\n| prod | 25% |\n\n> Ping #onboarding if error rate > 1%.\n\n```kotlin\nval delay = base * 2.0.pow(attempt)\n```\n\n[Runbook](https://example.com/runbook)",
    outLabel: "Preview",
    swap: false,
    filename: "preview.html",
    run: (s) => ({ html: md(s), text: md(s) }),
  });
  el.querySelector(".rich")?.classList.add("prose");
  return r;
}
