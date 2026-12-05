// Small DOM toolkit shared by every tool. No framework, no build step.

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") el.innerHTML = v;
    else if (k in el && k !== "list" && k !== "type") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function debounce(fn, ms = 120) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export function store(ns) {
  const key = (k) => `tools:${ns}:${k}`;
  return {
    get(k, d) {
      try {
        const v = localStorage.getItem(key(k));
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(key(k), JSON.stringify(v));
      } catch {
        /* quota: ignore, inputs can be large */
      }
    },
  };
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById("toast");
  if (!el) {
    el = h("div", { id: "toast", role: "status" });
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1600);
}

export async function copy(text, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h("textarea", { value: text, style: { position: "fixed", opacity: "0" } });
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast(what);
}

export function download(data, filename, mime = "text/plain") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readFile(file, as = "text") {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    if (as === "dataURL") r.readAsDataURL(file);
    else if (as === "buffer") r.readAsArrayBuffer(file);
    else r.readAsText(file);
  });
}

export const fmtBytes = (n) => {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do {
    n /= 1024;
    i++;
  } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 2 : 1)} ${u[i]}`;
};

export const utf8Len = (s) => new TextEncoder().encode(s).length;

// ── Controls ──────────────────────────────────────────────────────

export const btn = (label, onClick, cls = "") =>
  h("button", { type: "button", class: `btn ${cls}`, onclick: onClick }, label);

export function seg(choices, value, onChange) {
  const wrap = h("div", { class: "seg", role: "radiogroup" });
  const set = (v) => {
    value = v;
    [...wrap.children].forEach((b) => b.setAttribute("aria-checked", b.dataset.v === v));
  };
  for (const [v, label] of choices) {
    wrap.append(
      h("button", { type: "button", role: "radio", "data-v": v, onclick: () => { set(v); onChange(v); } }, label),
    );
  }
  set(value);
  wrap.setValue = set;
  return wrap;
}

/** Build one option control from a spec; calls onChange(value). */
export function control(o, value, onChange) {
  if (o.type === "seg") {
    return h("div", { class: "opt" }, o.label ? h("span", { class: "opt-label" }, o.label) : null, seg(o.choices, value, onChange));
  }
  if (o.type === "select") {
    const s = h("select", { onchange: (e) => onChange(e.target.value) },
      o.choices.map(([v, l]) => h("option", { value: v, selected: String(v) === String(value) }, l)));
    return h("label", { class: "opt" }, h("span", { class: "opt-label" }, o.label), s);
  }
  if (o.type === "check") {
    return h("label", { class: "opt check" },
      h("input", { type: "checkbox", checked: !!value, onchange: (e) => onChange(e.target.checked) }),
      h("span", {}, o.label));
  }
  // text / number
  const i = h("input", {
    type: o.type === "number" ? "number" : "text",
    value: value ?? "",
    placeholder: o.placeholder || "",
    min: o.min, max: o.max, step: o.step,
    spellcheck: false,
    style: o.width ? { width: o.width } : null,
    oninput: (e) => onChange(o.type === "number" ? Number(e.target.value) : e.target.value),
  });
  return h("label", { class: "opt" }, h("span", { class: "opt-label" }, o.label), i);
}

export function optionsBar(specs, state, onChange) {
  const bar = h("div", { class: "opts" });
  for (const o of specs) {
    if (o.when && !o.when(state)) continue;
    bar.append(control(o, state[o.id], (v) => { state[o.id] = v; onChange(o.id, v); }));
  }
  return bar;
}

/** Text area that accepts dropped files. */
export function codeArea({ placeholder = "", value = "", readonly = false, onInput, rows } = {}) {
  const ta = h("textarea", {
    class: "code",
    spellcheck: false,
    autocapitalize: "off",
    autocomplete: "off",
    placeholder,
    readOnly: readonly,
    rows,
  });
  ta.value = value;
  if (onInput) ta.addEventListener("input", () => onInput(ta.value));
  if (!readonly) {
    ta.addEventListener("dragover", (e) => { e.preventDefault(); ta.classList.add("drop"); });
    ta.addEventListener("dragleave", () => ta.classList.remove("drop"));
    ta.addEventListener("drop", async (e) => {
      e.preventDefault();
      ta.classList.remove("drop");
      const f = e.dataTransfer.files?.[0];
      if (!f) return;
      ta.value = await readFile(f);
      ta.dispatchEvent(new Event("input"));
      toast(`Loaded ${f.name}`);
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
        ta.dispatchEvent(new Event("input"));
      }
    });
  }
  return ta;
}

export function fileButton(label, accept, onFile) {
  const input = h("input", { type: "file", accept: accept || "", hidden: true,
    onchange: () => { if (input.files[0]) onFile(input.files[0]); input.value = ""; } });
  const b = btn(label, () => input.click(), "ghost");
  return h("span", {}, b, input);
}

export function pane(title, body, tools = []) {
  return h("section", { class: "pane" },
    h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, title), h("span", { class: "pane-tools" }, tools)),
    body);
}

export function status() {
  const el = h("div", { class: "status" });
  el.set = (msg, kind = "") => {
    el.className = `status ${kind}`;
    el.textContent = msg || "";
  };
  return el;
}

export const kv = (rows) =>
  h("table", { class: "kv" }, h("tbody", {}, rows.filter(Boolean).map(([k, v, copyable]) =>
    h("tr", {}, h("th", {}, k), h("td", {}, v instanceof Node ? v : String(v ?? "")),
      h("td", { class: "kv-copy" }, copyable === false ? null : btn("Copy", () => copy(v instanceof Node ? v.textContent : String(v)), "tiny ghost"))))));

/**
 * The workhorse: input pane → options → output pane, recomputed live.
 *
 * cfg.run(input, opts) may return a string, or
 *   { text, html, node, error, info } (any combination).
 */
export function transform(el, ctx, cfg) {
  const st = ctx.store;
  const opts = { ...(cfg.defaults || {}), ...st.get("opts", {}) };
  const input = codeArea({
    placeholder: cfg.placeholder || "Paste text here, or drop a file…",
    value: st.get("input", cfg.sample ?? ""),
  });
  const outText = codeArea({ readonly: true, placeholder: cfg.outPlaceholder || "Output appears here" });
  const outRich = h("div", { class: "rich", hidden: true });
  const stat = status();
  const outWrap = h("div", { class: "out-wrap" }, outText, outRich);
  let lastText = "";

  const compute = () => {
    const src = input.value;
    st.set("input", src);
    st.set("opts", opts);
    let r;
    try {
      r = src === "" && !cfg.runOnEmpty ? "" : cfg.run(src, opts);
    } catch (e) {
      r = { error: e.message || String(e) };
    }
    Promise.resolve(r).then((r) => {
      if (typeof r === "string") r = { text: r };
      r = r || {};
      const rich = r.html != null || r.node;
      outText.hidden = !!rich;
      outRich.hidden = !rich;
      if (rich) {
        outRich.replaceChildren();
        if (r.node) outRich.append(r.node);
        else outRich.innerHTML = r.html;
      }
      lastText = r.text ?? (rich ? outRich.innerText : "");
      outText.value = r.text ?? "";
      outText.classList.toggle("err", !!r.error && !r.text);
      if (r.error) stat.set(r.error, "err");
      else stat.set(r.info || "", r.info ? "ok" : "");
    }).catch((e) => stat.set(e.message, "err"));
  };
  const recompute = debounce(compute, cfg.delay ?? 90);
  input.addEventListener("input", recompute);

  let bar;
  const drawBar = () => {
    const next = optionsBar(cfg.options || [], opts, (id) => {
      if ((cfg.options || []).some((o) => o.when)) drawBar();
      compute();
    });
    if (bar) bar.replaceWith(next);
    bar = next;
  };
  drawBar();

  const inTools = [
    cfg.sampleText ? btn("Sample", () => { input.value = cfg.sampleText; compute(); }, "tiny ghost") : null,
    fileButton("Open file", cfg.accept, async (f) => { input.value = await readFile(f); compute(); toast(`Loaded ${f.name}`); }),
    btn("Clear", () => { input.value = ""; compute(); input.focus(); }, "tiny ghost"),
  ];
  inTools[1].querySelector("button").classList.add("tiny");
  const outTools = [
    cfg.swap !== false ? btn("Use as input", () => { if (lastText) { input.value = lastText; compute(); } }, "tiny ghost") : null,
    btn("Download", () => download(lastText, cfg.filename || `${ctx.id}.txt`), "tiny ghost"),
    btn("Copy", () => copy(lastText), "tiny"),
  ];

  const layout = h("div", { class: `panes ${cfg.stack ? "stack" : ""}` },
    pane(cfg.inLabel || "Input", input, inTools),
    pane(cfg.outLabel || "Output", h("div", { class: "out-col" }, outWrap, stat), outTools));

  el.append(bar, layout);
  if (cfg.after) el.append(cfg.after);
  compute();
  return { input, compute, opts, setOutput: compute };
}

/** Parse delimited text (CSV/TSV) honoring quotes. */
export function parseCSV(text, delim) {
  if (!delim) {
    const first = text.split("\n", 1)[0];
    const counts = [",", "\t", ";", "|"].map((d) => [d, first.split(d).length]);
    delim = counts.sort((a, b) => b[1] - a[1])[0][0];
  }
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"' && field === "") q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return { rows: rows.filter((r) => !(r.length === 1 && r[0] === "")), delim };
}

export function table(headers, rows, { max = 2000 } = {}) {
  const t = h("table", { class: "data" },
    h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))),
    h("tbody", {}, rows.slice(0, max).map((r) => h("tr", {}, r.map((c) => h("td", {}, c instanceof Node ? c : String(c ?? "")))))));
  const wrap = h("div", { class: "table-wrap" }, t);
  if (rows.length > max) wrap.append(h("p", { class: "muted small" }, `Showing first ${max} of ${rows.length} rows.`));
  return wrap;
}
