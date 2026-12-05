import { h, esc, transform, codeArea, pane, btn, copy, status, debounce, parseCSV, table, kv, fileButton, readFile } from "../ui.js";

const SAMPLE = `{"id":8812,"name":"Asha Verma","active":true,"score":92.5,"tags":["kyc","priority"],"address":{"city":"Gurugram","pin":"122018"},"orders":[{"id":"A-1","total":499,"items":2},{"id":"A-2","total":1250,"items":5,"coupon":null}],"createdAt":"2026-12-05T10:15:04Z"}`;

// ── Parsing helpers ───────────────────────────────────────────────

/** Turn JS-ish object literals into JSON: comments, trailing commas, single quotes, bare keys. */
export function loosen(s) {
  let out = "", i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'") {
      let j = i + 1, str = "";
      while (j < s.length && s[j] !== c) {
        if (s[j] === "\\") { str += s[j] + s[j + 1]; j += 2; continue; }
        str += c === "'" && s[j] === '"' ? '\\"' : s[j];
        j++;
      }
      out += `"${c === "'" ? str.replace(/\\'/g, "'") : str}"`;
      i = j + 1;
    } else if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; }
    else if (c === "/" && s[i + 1] === "*") { i = s.indexOf("*/", i + 2); i = i < 0 ? s.length : i + 2; }
    else { out += c; i++; }
  }
  return out
    .replace(/,(\s*[}\]])/g, "$1")
    .replace(/([{,]\s*)([A-Za-z_$][\w$-]*)(\s*:)/g, '$1"$2"$3')
    .replace(/\bundefined\b/g, "null");
}

export function parseJSON(text, loose = false) {
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    if (loose) {
      try { return { value: JSON.parse(loosen(text)), fixed: true }; } catch { /* fall through to original error */ }
    }
    return { error: describeError(e, text) };
  }
}

function describeError(e, text) {
  const m = e.message.match(/position (\d+)/);
  if (!m) return e.message;
  const pos = +m[1];
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  const col = pos - before.lastIndexOf("\n");
  const src = text.split("\n")[line - 1] || "";
  const near = src.slice(Math.max(0, col - 30), col + 20);
  return `${e.message.replace(/ in JSON at position \d+.*$/, "").replace(/\s*\(line.*\)$/, "")} — line ${line}, column ${col}: …${near}…`;
}

const sortKeys = (v) =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;

export function highlightJSON(str) {
  return esc(str).replace(/(&quot;(?:\\.|[^&\\]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m, s, colon, b) => {
    if (s) return colon ? `<span class="tok-key">${s}</span>${colon}` : `<span class="tok-str">${s}</span>`;
    if (b) return `<span class="tok-bool">${m}</span>`;
    if (m === "null") return `<span class="tok-null">${m}</span>`;
    return `<span class="tok-num">${m}</span>`;
  });
}

function tree(v, key, path = "$") {
  const label = key != null ? `<span class="tok-key">${esc(key)}</span>: ` : "";
  if (v && typeof v === "object") {
    const arr = Array.isArray(v);
    const n = arr ? v.length : Object.keys(v).length;
    const d = h("details", { open: path.split(/[.[]/).length < 4 });
    d.append(h("summary", { html: `${label}<span class="meta">${arr ? `Array(${n})` : `{${n}}`}</span>`, title: path }));
    for (const [k, val] of Object.entries(v)) d.append(tree(val, arr ? k : k, arr ? `${path}[${k}]` : `${path}.${k}`));
    return d;
  }
  return h("div", { class: "leaf", title: path, html: label + highlightJSON(JSON.stringify(v)) });
}

// ── Formatter ─────────────────────────────────────────────────────

export function formatter(el, ctx) {
  transform(el, ctx, {
    sampleText: SAMPLE,
    filename: "formatted.json",
    defaults: { mode: "format", indent: "2", sort: false, loose: true },
    options: [
      { id: "mode", type: "seg", choices: [["format", "Format"], ["minify", "Minify"], ["tree", "Tree"]] },
      { id: "indent", type: "select", label: "Indent", choices: [["2", "2 spaces"], ["4", "4 spaces"], ["tab", "Tab"]], when: (o) => o.mode === "format" },
      { id: "sort", type: "check", label: "Sort keys" },
      { id: "loose", type: "check", label: "Accept JS objects (quotes, comments, trailing commas)" },
    ],
    run(text, o) {
      const r = parseJSON(text, o.loose);
      if (r.error) return { error: r.error };
      let v = o.sort ? sortKeys(r.value) : r.value;
      const ind = o.indent === "tab" ? "\t" : +o.indent;
      const pretty = JSON.stringify(v, null, ind);
      const bytes = new TextEncoder().encode(JSON.stringify(v)).length;
      const info = `Valid JSON${r.fixed ? " (after fixing JS syntax)" : ""} · ${bytes.toLocaleString()} bytes minified`;
      if (o.mode === "minify") return { text: JSON.stringify(v), info };
      if (o.mode === "tree") {
        const wrap = h("div", { class: "tree" }, tree(v, null));
        return { node: wrap, text: pretty, info: `${info} · hover a node to see its path` };
      }
      return pretty.length < 1_500_000 ? { html: `<pre style="margin:0">${highlightJSON(pretty)}</pre>`, text: pretty, info } : { text: pretty, info };
    },
  });
}

// ── Query ─────────────────────────────────────────────────────────

function tokenizePath(p) {
  const toks = [];
  let s = p.trim().replace(/^\$/, "");
  const re = /^(?:\.\.([\w$-]+|\*)|\.([\w$-]+|\*)|\[\s*(\*|-?\d+|'[^']*'|"[^"]*")\s*\]|([\w$-]+))/;
  while (s.length) {
    const m = s.match(re);
    if (!m) throw new Error(`Can't read path near “${s.slice(0, 15)}”`);
    if (m[1]) toks.push({ deep: true, key: m[1] });
    else {
      const k = m[2] ?? m[4] ?? m[3];
      toks.push({ key: /^['"]/.test(k) ? k.slice(1, -1) : k });
    }
    s = s.slice(m[0].length);
  }
  return toks;
}
function applyPath(roots, toks) {
  let cur = roots;
  for (const t of toks) {
    const next = [];
    const step = (v) => {
      if (v == null || typeof v !== "object") return;
      if (t.key === "*") next.push(...Object.values(v));
      else if (Array.isArray(v) && /^-?\d+$/.test(t.key)) { const i = +t.key; const x = v[i < 0 ? v.length + i : i]; if (x !== undefined) next.push(x); }
      else if (t.key in v) next.push(v[t.key]);
    };
    const walk = (v) => {
      step(v);
      if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    cur.forEach(t.deep ? walk : step);
    cur = next;
  }
  return cur;
}

export function query(el, ctx) {
  transform(el, ctx, {
    sampleText: SAMPLE,
    defaults: { path: "orders[*].total", flat: true },
    options: [
      { id: "path", type: "text", label: "Path", placeholder: "data.items[*].id  ·  ..email  ·  users[-1]", width: "320px" },
      { id: "flat", type: "check", label: "Unwrap single result" },
    ],
    outLabel: "Result",
    run(text, o) {
      const r = parseJSON(text, true);
      if (r.error) return { error: r.error };
      if (!o.path.trim()) return { text: JSON.stringify(r.value, null, 2) };
      const res = applyPath([r.value], tokenizePath(o.path));
      const v = o.flat && res.length === 1 ? res[0] : res;
      return { html: `<pre style="margin:0">${highlightJSON(JSON.stringify(v, null, 2) ?? "undefined")}</pre>`, text: JSON.stringify(v, null, 2), info: `${res.length} match${res.length === 1 ? "" : "es"} · syntax: a.b, a[0], a[-1], a[*], ..key` };
    },
  });
}

// ── Diff ──────────────────────────────────────────────────────────

function jdiff(a, b, path, out) {
  const ta = Array.isArray(a) ? "array" : a === null ? "null" : typeof a;
  const tb = Array.isArray(b) ? "array" : b === null ? "null" : typeof b;
  if (ta !== tb) { out.push(["changed", path, a, b]); return; }
  if (ta === "object" || ta === "array") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const p = ta === "array" ? `${path}[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `${path}.${k}` : `${path}["${k}"]`;
      if (!(k in b)) out.push(["removed", p, a[k], undefined]);
      else if (!(k in a)) out.push(["added", p, undefined, b[k]]);
      else jdiff(a[k], b[k], p, out);
    }
  } else if (a !== b) out.push(["changed", path, a, b]);
}

export function diff(el, ctx) {
  const st = ctx.store;
  const A = codeArea({ placeholder: "Left JSON (expected / before)", value: st.get("a", SAMPLE) });
  const B = codeArea({ placeholder: "Right JSON (actual / after)", value: st.get("b", SAMPLE.replace('"score":92.5', '"score":88').replace(',"coupon":null', "").replace('"priority"', '"priority","vip"')) });
  A.style.minHeight = B.style.minHeight = "32vh";
  const out = h("div", { class: "out-col" });
  const opts = Object.assign({ sortArrays: false }, st.get("opts", {}));
  const run = () => {
    st.set("a", A.value); st.set("b", B.value); st.set("opts", opts);
    const ra = parseJSON(A.value, true), rb = parseJSON(B.value, true);
    const s = status();
    if (ra.error || rb.error) { s.set(ra.error ? `Left: ${ra.error}` : `Right: ${rb.error}`, "err"); out.replaceChildren(s); return; }
    const norm = (v) => (opts.sortArrays ? deepSortArrays(v) : v);
    const changes = [];
    jdiff(norm(ra.value), norm(rb.value), "$", changes);
    const show = (v) => (v === undefined ? "" : JSON.stringify(v));
    if (!changes.length) { s.set("No differences — the two documents are equal.", "ok"); out.replaceChildren(s); return; }
    const c = { added: 0, removed: 0, changed: 0 };
    changes.forEach(([t]) => c[t]++);
    s.set(`${changes.length} differences · ${c.changed} changed · ${c.added} added · ${c.removed} removed`, "warn");
    out.replaceChildren(table(["", "Path", "Left", "Right"], changes.map(([t, p, a, b]) => [
      h("span", { class: `tag ${t === "added" ? "pill-ok" : t === "removed" ? "pill-err" : "pill-warn"}` }, t), p, show(a), show(b)])), s);
  };
  A.addEventListener("input", debounce(run, 200));
  B.addEventListener("input", debounce(run, 200));
  el.append(
    h("div", { class: "opts" }, h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: opts.sortArrays, onchange: (e) => { opts.sortArrays = e.target.checked; run(); } }), "Ignore array order")),
    h("div", { class: "panes" }, pane("Left", A), pane("Right", B)),
    h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Differences")), out),
  );
  run();
}
const deepSortArrays = (v) =>
  Array.isArray(v) ? v.map(deepSortArrays).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepSortArrays(x)])) : v;

// ── Types ─────────────────────────────────────────────────────────

const pascal = (s) => (s.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : "")).replace(/^./, (c) => c.toUpperCase()) || "Item").replace(/^(\d)/, "_$1");
const singular = (s) => s.replace(/ies$/, "y").replace(/(s|es)$/, "") || s;

function infer(v, name, defs) {
  if (v === null) return { k: "null" };
  if (Array.isArray(v)) {
    let el = null;
    for (const x of v) el = merge(el, infer(x, singular(name), defs), defs);
    return { k: "array", of: el || { k: "any" } };
  }
  if (typeof v === "object") {
    const fields = new Map();
    for (const [key, x] of Object.entries(v)) fields.set(key, { t: infer(x, key, defs), opt: false });
    return { k: "object", name: pascal(name), fields };
  }
  if (typeof v === "number") return { k: Number.isInteger(v) ? "int" : "float" };
  return { k: typeof v };
}
function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.k === "null") return { ...b, nullable: true };
  if (b.k === "null") return { ...a, nullable: true };
  if (a.k === "int" && b.k === "float" || a.k === "float" && b.k === "int") return { k: "float", nullable: a.nullable || b.nullable };
  if (a.k !== b.k) return { k: "any" };
  if (a.k === "array") return { k: "array", of: merge(a.of, b.of), nullable: a.nullable || b.nullable };
  if (a.k === "object") {
    const fields = new Map();
    for (const [k, f] of a.fields) fields.set(k, b.fields.has(k) ? { t: merge(f.t, b.fields.get(k).t), opt: f.opt || b.fields.get(k).opt } : { ...f, opt: true });
    for (const [k, f] of b.fields) if (!a.fields.has(k)) fields.set(k, { ...f, opt: true });
    return { k: "object", name: a.name, fields, nullable: a.nullable || b.nullable };
  }
  return { ...a, nullable: a.nullable || b.nullable };
}
function collect(t, out = []) {
  if (t.k === "array") collect(t.of, out);
  if (t.k === "object") {
    let name = t.name, n = 2;
    while (out.some((o) => o.name === name && o !== t)) name = `${t.name}${n++}`;
    t.name = name;
    if (!out.includes(t)) out.push(t);
    for (const f of t.fields.values()) collect(f.t, out);
  }
  return out;
}
const camel = (s) => { const p = pascal(s); return p[0].toLowerCase() + p.slice(1); };
const LANG = {
  ts(objs) {
    const ty = (t) => {
      const base = { string: "string", int: "number", float: "number", boolean: "boolean", null: "null", any: "unknown" }[t.k]
        ?? (t.k === "array" ? (t.of.k === "object" || t.of.k === "array" ? `${ty(t.of)}[]` : `${ty(t.of)}[]`) : t.name);
      return t.nullable && t.k !== "null" ? `${base} | null` : base;
    };
    return objs.map((o) => `export interface ${o.name} {\n${[...o.fields].map(([k, f]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}${f.opt ? "?" : ""}: ${ty(f.t)};`).join("\n")}\n}`).join("\n\n");
  },
  kotlin(objs) {
    const ty = (t) => {
      const base = { string: "String", int: "Long", float: "Double", boolean: "Boolean", null: "Any", any: "Any" }[t.k] ?? (t.k === "array" ? `List<${ty(t.of)}>` : t.name);
      return t.nullable || t.k === "null" ? `${base}?` : base;
    };
    return objs.map((o) => `data class ${o.name}(\n${[...o.fields].map(([k, f]) => {
      const name = camel(k);
      const ann = name !== k ? `    @SerialName("${k}")\n` : "";
      const t = ty(f.t);
      return `${ann}    val ${name}: ${f.opt && !t.endsWith("?") ? `${t}?` : t}${f.opt ? " = null" : ""},`;
    }).join("\n")}\n)`).join("\n\n");
  },
  java(objs) {
    const ty = (t) => ({ string: "String", int: "Long", float: "Double", boolean: "Boolean", null: "Object", any: "Object" }[t.k] ?? (t.k === "array" ? `List<${ty(t.of)}>` : t.name));
    return "import java.util.List;\n\n" + objs.map((o) => `public record ${o.name}(\n${[...o.fields].map(([k, f]) => {
      const name = camel(k);
      return `    ${name !== k ? `@JsonProperty("${k}") ` : ""}${ty(f.t)} ${name}`;
    }).join(",\n")}\n) {}`).join("\n\n");
  },
  go(objs) {
    const ty = (t) => {
      const base = { string: "string", int: "int64", float: "float64", boolean: "bool", null: "interface{}", any: "interface{}" }[t.k] ?? (t.k === "array" ? `[]${ty(t.of)}` : t.name);
      return t.nullable && !["any", "null", "array"].includes(t.k) ? `*${base}` : base;
    };
    return objs.map((o) => `type ${o.name} struct {\n${[...o.fields].map(([k, f]) => `\t${pascal(k)} ${ty(f.t)} \`json:"${k}${f.opt ? ",omitempty" : ""}"\``).join("\n")}\n}`).join("\n\n");
  },
};

export function types(el, ctx) {
  transform(el, ctx, {
    sampleText: SAMPLE,
    defaults: { lang: "ts", root: "Root" },
    options: [
      { id: "lang", type: "seg", choices: [["ts", "TypeScript"], ["kotlin", "Kotlin"], ["java", "Java"], ["go", "Go"]] },
      { id: "root", type: "text", label: "Root name", width: "140px" },
    ],
    outLabel: "Types",
    swap: false,
    run(text, o) {
      const r = parseJSON(text, true);
      if (r.error) return { error: r.error };
      let root = infer(r.value, o.root || "Root");
      if (root.k === "array") root = root.of;
      if (root.k !== "object") return { error: "The top level must be an object or an array of objects." };
      const objs = collect(root);
      return { text: LANG[o.lang](objs), info: `${objs.length} type${objs.length === 1 ? "" : "s"} · fields missing from some array items are optional` };
    },
  });
}

// ── YAML ──────────────────────────────────────────────────────────

export async function yaml(el, ctx) {
  const Y = await import("../vendor/js-yaml.mjs");
  transform(el, ctx, {
    sampleText: SAMPLE,
    defaults: { mode: "j2y" },
    options: [{ id: "mode", type: "seg", choices: [["j2y", "JSON → YAML"], ["y2j", "YAML → JSON"]] }],
    run(text, o) {
      if (o.mode === "j2y") {
        const r = parseJSON(text, true);
        if (r.error) return { error: r.error };
        return { text: Y.dump(r.value, { lineWidth: 120, noRefs: true }), info: "Converted" };
      }
      try {
        const docs = Y.loadAll(text);
        const v = docs.length === 1 ? docs[0] : docs;
        return { text: JSON.stringify(v, null, 2), info: `Valid YAML${docs.length > 1 ? ` · ${docs.length} documents` : ""}` };
      } catch (e) {
        return { error: e.message.split("\n")[0] };
      }
    },
  });
}

// ── CSV ───────────────────────────────────────────────────────────

const typed = (s) => (s === "" ? null : /^-?\d+(\.\d+)?$/.test(s) && !/^0\d/.test(s) ? Number(s) : s === "true" ? true : s === "false" ? false : s);
const csvCell = (v, d) => {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.includes(d) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const flat = (o, p = "", out = {}) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flat(v, key, out); else out[key] = v;
  }
  return out;
};

export function csv(el, ctx) {
  const preview = h("div", { class: "block", hidden: true });
  transform(el, ctx, {
    sampleText: "id,name,city,score,active\n1,Asha Verma,Gurugram,92.5,true\n2,\"Rao, Karthik\",Bengaluru,81,false\n3,Meera Iyer,Pune,,true",
    defaults: { mode: "c2j", header: true, types: true, delim: "auto" },
    options: [
      { id: "mode", type: "seg", choices: [["c2j", "CSV → JSON"], ["j2c", "JSON → CSV"]] },
      { id: "delim", type: "select", label: "Delimiter", choices: [["auto", "Auto"], [",", "Comma"], ["\t", "Tab"], [";", "Semicolon"], ["|", "Pipe"]] },
      { id: "header", type: "check", label: "First row is header", when: (o) => o.mode === "c2j" },
      { id: "types", type: "check", label: "Detect numbers & booleans", when: (o) => o.mode === "c2j" },
    ],
    after: preview,
    run(text, o) {
      if (o.mode === "c2j") {
        const { rows, delim } = parseCSV(text, o.delim === "auto" ? null : o.delim);
        if (!rows.length) return "";
        const conv = (s) => (o.types ? typed(s) : s);
        let data;
        if (o.header) {
          const [head, ...body] = rows;
          data = body.map((r) => Object.fromEntries(head.map((k, i) => [k || `col${i + 1}`, conv(r[i] ?? "")])));
          preview.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Table preview")), table(head, body, { max: 200 }));
        } else {
          data = rows.map((r) => r.map(conv));
          preview.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Table preview")), table(rows[0].map((_, i) => `#${i + 1}`), rows, { max: 200 }));
        }
        preview.hidden = false;
        return { text: JSON.stringify(data, null, 2), info: `${data.length} rows · delimiter ${JSON.stringify(delim)}` };
      }
      preview.hidden = true;
      const r = parseJSON(text, true);
      if (r.error) return { error: r.error };
      const arr = Array.isArray(r.value) ? r.value : [r.value];
      const rows = arr.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? flat(x) : { value: x }));
      const cols = [...new Set(rows.flatMap((x) => Object.keys(x)))];
      const d = o.delim === "auto" ? "," : o.delim;
      return { text: [cols.map((c) => csvCell(c, d)).join(d), ...rows.map((x) => cols.map((c) => csvCell(x[c], d)).join(d))].join("\n"), info: `${rows.length} rows · ${cols.length} columns (nested keys flattened with dots)` };
    },
  });
}

// ── Stringify / parse ─────────────────────────────────────────────

export function stringify(el, ctx) {
  transform(el, ctx, {
    sampleText: SAMPLE,
    defaults: { mode: "str" },
    options: [{ id: "mode", type: "seg", choices: [["str", "JSON → escaped string"], ["parse", "Escaped string → JSON"]] }],
    run(text, o) {
      if (o.mode === "str") {
        const r = parseJSON(text, true);
        if (r.error) return { error: r.error };
        return { text: JSON.stringify(JSON.stringify(r.value)), info: "Ready to paste as a string value" };
      }
      let v = text.trim();
      let depth = 0;
      try {
        while (typeof v === "string" && depth < 5) {
          const t = v.trim();
          v = JSON.parse(/^["{[]/.test(t) ? t : `"${t}"`);
          depth++;
        }
      } catch (e) {
        if (!depth) return { error: e.message };
      }
      return { text: typeof v === "string" ? v : JSON.stringify(v, null, 2), info: `Unwrapped ${depth} level${depth === 1 ? "" : "s"} of encoding` };
    },
  });
}
