import { h, esc, transform, codeArea, pane, btn, copy, debounce, status, kv, table, toast } from "../ui.js";

// ── Timestamp ─────────────────────────────────────────────────────

export function parseWhen(raw) {
  const s = String(raw).trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const digits = s.replace(/^-/, "").split(".")[0].length;
    const n = Number(s);
    if (digits <= 11) return { ms: n * 1000, unit: "seconds" };
    if (digits <= 14) return { ms: n, unit: "milliseconds" };
    if (digits <= 17) return { ms: n / 1000, unit: "microseconds" };
    return { ms: n / 1e6, unit: "nanoseconds" };
  }
  const t = Date.parse(s.replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, "$1T$2").replace(/,(\d+)/, ".$1"));
  return Number.isNaN(t) ? { error: "Couldn't read that date" } : { ms: t, unit: "date string" };
}
const relTime = (ms) => {
  const d = (ms - Date.now()) / 1000;
  const a = Math.abs(d);
  const [v, u] = a < 60 ? [a, "second"] : a < 3600 ? [a / 60, "minute"] : a < 86400 ? [a / 3600, "hour"] : a < 2592000 ? [a / 86400, "day"] : a < 31536000 ? [a / 2592000, "month"] : [a / 31536000, "year"];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(Math.round(d < 0 ? -v : v), u);
};
const inZone = (ms, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "long" }).format(ms);

export function timestamp(el, ctx) {
  const st = ctx.store;
  const field = h("input", { class: "field", type: "text", style: { width: "100%", height: "40px", fontSize: "15px" }, placeholder: "1796470400 · 1796470400000 · 2026-12-05T10:15:04Z · Dec 5 2026 10:15", value: st.get("v", String(Math.floor(Date.now() / 1000))) });
  const out = h("div", { class: "block" });
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const run = () => {
    st.set("v", field.value);
    const r = parseWhen(field.value);
    if (!r) { out.replaceChildren(); return; }
    if (r.error || !Number.isFinite(r.ms)) { const s = status(); s.set(r.error || "Out of range", "err"); out.replaceChildren(s); return; }
    const d = new Date(r.ms);
    if (Number.isNaN(d.getTime())) { const s = status(); s.set("Out of range", "err"); out.replaceChildren(s); return; }
    out.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, `Read as ${r.unit} · ${relTime(r.ms)}`)), kv([
      ["Unix seconds", Math.floor(r.ms / 1000)],
      ["Unix ms", Math.round(r.ms)],
      ["ISO 8601 (UTC)", d.toISOString()],
      [`Local · ${localTz}`, inZone(r.ms, localTz)],
      ["India (IST)", inZone(r.ms, "Asia/Kolkata")],
      ["UTC", inZone(r.ms, "UTC")],
      ["RFC 7231 (HTTP)", d.toUTCString()],
      ["Day", d.toLocaleDateString("en-GB", { weekday: "long" }) + ` · day ${Math.ceil((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1} of the year`],
    ]));
  };
  field.addEventListener("input", debounce(run, 100));
  el.append(
    h("div", { class: "opts" }, h("div", { style: { flex: 1, minWidth: "260px" } }, field),
      btn("Now", () => { field.value = String(Math.floor(Date.now() / 1000)); run(); }, "ghost"),
      btn("Now (ms)", () => { field.value = String(Date.now()); run(); }, "ghost")),
    out,
    h("h2", { class: "pane-title", style: { display: "block", margin: "28px 0 10px" } }, "Convert every epoch inside a log"),
  );
  run();
  const wrap = h("div");
  el.append(wrap);
  transform(wrap, { ...ctx, store: { get: (k, d) => st.get(`bulk-${k}`, d), set: (k, v) => st.set(`bulk-${k}`, v) } }, {
    sampleText: '{"ts":1796470503,"event":"login"}\n{"ts":1796470561480,"event":"kyc_submit"}\nretry scheduled at 1796474103',
    defaults: { tz: "iso" },
    options: [{ id: "tz", type: "select", label: "Write as", choices: [["iso", "ISO 8601 UTC"], ["ist", "IST"], ["local", "Local time"]] }],
    run(text, o) {
      let n = 0;
      const t = text.replace(/\b(1\d{9}|1\d{12})\b/g, (m) => {
        n++;
        const ms = m.length === 10 ? +m * 1000 : +m;
        return o.tz === "iso" ? new Date(ms).toISOString() : o.tz === "ist" ? `${inZone(ms, "Asia/Kolkata")}` : new Date(ms).toLocaleString();
      });
      return { text: t, info: `${n} timestamp${n === 1 ? "" : "s"} replaced` };
    },
  });
}

// ── Time zones ────────────────────────────────────────────────────

const DEFAULT_ZONES = ["Asia/Kolkata", "UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];
function tzOffset(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(ms).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
function wallToMs(wall, tz) {
  const [d, t = "00:00"] = wall.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, hh, mm);
  let ms = guess - tzOffset(guess, tz);
  ms = guess - tzOffset(ms, tz);
  return ms;
}
export function timezones(el, ctx) {
  const st = ctx.store;
  const zones = st.get("zones", DEFAULT_ZONES);
  const all = Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : DEFAULT_ZONES;
  const nowWall = (tz) => new Date(Date.now() + tzOffset(Date.now(), tz)).toISOString().slice(0, 16);
  const from = h("select", { class: "field" }, all.map((z) => h("option", { value: z, selected: z === st.get("from", "Asia/Kolkata") }, z)));
  const when = h("input", { class: "field", type: "datetime-local", value: nowWall(from.value) });
  const add = h("select", { class: "field" }, h("option", { value: "" }, "+ Add a zone…"), all.map((z) => h("option", { value: z }, z)));
  const out = h("div", { class: "block" });
  const run = () => {
    st.set("from", from.value);
    const ms = wallToMs(when.value || nowWall(from.value), from.value);
    out.replaceChildren(h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, new Date(ms).toISOString())),
      table(["Zone", "Time", "Offset", ""], zones.map((z) => {
        const off = tzOffset(ms, z) / 60000;
        const sign = off >= 0 ? "+" : "−";
        return [z, new Intl.DateTimeFormat("en-GB", { timeZone: z, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(ms),
          `UTC${sign}${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")}`,
          btn("Remove", () => { zones.splice(zones.indexOf(z), 1); st.set("zones", zones); run(); }, "tiny ghost")];
      })));
  };
  from.addEventListener("change", run);
  when.addEventListener("input", run);
  add.addEventListener("change", () => { if (add.value && !zones.includes(add.value)) { zones.push(add.value); st.set("zones", zones); } add.value = ""; run(); });
  el.append(h("div", { class: "opts" },
    h("label", { class: "opt" }, h("span", { class: "opt-label" }, "Time"), when),
    h("label", { class: "opt" }, h("span", { class: "opt-label" }, "in"), from),
    btn("Now", () => { when.value = nowWall(from.value); run(); }, "ghost"), add), out);
  run();
}

// ── Number base ───────────────────────────────────────────────────

export function numberBase(el, ctx) {
  const st = ctx.store;
  const field = h("input", { class: "field", type: "text", style: { width: "100%", height: "40px", fontSize: "15px" }, value: st.get("v", "255"), placeholder: "255 · 0xff · 0b1111 · 0o17" });
  const base = h("select", { class: "field" }, [["auto", "Auto (0x, 0b, 0o)"], ["10", "Decimal"], ["16", "Hex"], ["2", "Binary"], ["8", "Octal"], ["36", "Base 36"]].map(([v, l]) => h("option", { value: v, selected: v === st.get("b", "auto") }, l)));
  const out = h("div", { class: "block" });
  const parseBig = (s, b) => {
    s = s.trim().replace(/[_\s,]/g, "").toLowerCase();
    let neg = s.startsWith("-");
    if (neg) s = s.slice(1);
    if (b === "auto") { if (s.startsWith("0x")) { b = 16; s = s.slice(2); } else if (s.startsWith("0b")) { b = 2; s = s.slice(2); } else if (s.startsWith("0o")) { b = 8; s = s.slice(2); } else b = 10; }
    b = +b;
    const digits = "0123456789abcdefghijklmnopqrstuvwxyz".slice(0, b);
    let v = 0n;
    for (const c of s) { const d = digits.indexOf(c); if (d < 0) throw new Error(`“${c}” isn't a base-${b} digit`); v = v * BigInt(b) + BigInt(d); }
    return neg ? -v : v;
  };
  const run = () => {
    st.set("v", field.value); st.set("b", base.value);
    if (!field.value.trim()) { out.replaceChildren(); return; }
    try {
      const v = parseBig(field.value, base.value);
      const grp = (s, n) => s.replace(new RegExp(`\\B(?=(.{${n}})+$)`, "g"), " ");
      const rows = [
        ["Decimal", v.toString(10)], ["Hex", grp(v.toString(16).toUpperCase(), 4)], ["Binary", grp(v.toString(2), 4)], ["Octal", v.toString(8)], ["Base 36", v.toString(36)],
        ["Bits needed", v === 0n ? 1 : (v < 0n ? -v : v).toString(2).length, false],
      ];
      if (v < 0n && v >= -(2n ** 63n)) rows.push(["Two's complement (64-bit)", grp((2n ** 64n + v).toString(16).toUpperCase(), 4)]);
      if (v >= 0n && v < 2n ** 53n) rows.push(["As a date (if epoch s)", new Date(Number(v) * 1000).toISOString(), false]);
      out.replaceChildren(kv(rows));
    } catch (e) { const s = status(); s.set(e.message, "err"); out.replaceChildren(s); }
  };
  field.addEventListener("input", debounce(run, 80));
  base.addEventListener("change", run);
  el.append(h("div", { class: "opts" }, h("div", { style: { flex: 1, minWidth: "240px" } }, field), h("label", { class: "opt" }, h("span", { class: "opt-label" }, "Input base"), base)), out);
  run();
}

// ── SQL ───────────────────────────────────────────────────────────

const KW = "select|from|where|and|or|not|in|is|null|like|ilike|between|exists|as|on|join|inner|left|right|full|outer|cross|group|by|order|having|limit|offset|union|all|distinct|insert|into|values|update|set|delete|create|table|alter|drop|index|primary|key|foreign|references|case|when|then|else|end|asc|desc|with|returning|count|sum|avg|min|max|coalesce|cast|true|false|default|interval|over|partition|row_number|fetch|next|rows|only|top|using|natural|lateral|upsert|conflict|do|nothing";
const KW_RE = new RegExp(`^(?:${KW})$`, "i");
function sqlTokens(s) {
  const re = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`)|(\s+)|([A-Za-z_][\w$.]*)|(\d+(?:\.\d+)?)|(<>|!=|<=|>=|::|\|\||[(),;=<>*+\-/%.])|(\S)/g;
  const out = [];
  for (const m of s.matchAll(re)) {
    if (m[1]) out.push({ t: "comment", v: m[1] });
    else if (m[2]) out.push({ t: "str", v: m[2] });
    else if (m[3]) out.push({ t: "ws", v: m[3] });
    else if (m[4]) out.push({ t: KW_RE.test(m[4]) ? "kw" : "id", v: m[4] });
    else out.push({ t: "op", v: m[0] });
  }
  return out;
}
export function formatSQL(s, { upper = true, indent = "  " } = {}) {
  const toks = sqlTokens(s).filter((t) => t.t !== "ws");
  const NL = new Set(["select", "from", "where", "having", "limit", "offset", "union", "values", "set", "returning", "with"]);
  const PAIR = { group: "by", order: "by", partition: "by" };
  const JOINS = new Set(["join", "inner", "left", "right", "full", "cross", "natural"]);
  let out = "", depth = 0, line = "";
  const stack = [];
  let clause = "";
  const nl = (extra = 0) => { out += line.replace(/\s+$/, "") + "\n"; line = indent.repeat(Math.max(0, depth + extra)); };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const low = t.v.toLowerCase();
    const word = t.t === "kw" ? (upper ? t.v.toUpperCase() : t.v.toLowerCase()) : t.v;
    const prev = toks[i - 1];
    if (t.t === "kw" && (NL.has(low) || PAIR[low] && toks[i + 1]?.v.toLowerCase() === "by" || (JOINS.has(low) && !JOINS.has(prev?.v.toLowerCase())) || (low === "insert" || low === "update" || low === "delete"))) {
      if (line.trim()) nl();
      clause = low;
      line += word + " ";
      if (["select", "where", "having", "set", "values"].includes(low)) { /* items follow on next line */ }
      continue;
    }
    if (t.t === "kw" && (low === "and" || low === "or") && clause !== "between") {
      if (["where", "having", "on"].includes(clause) || stack.length === 0) { nl(1); line += word + " "; continue; }
    }
    if (t.t === "kw" && low === "on") clause = "on";
    if (t.v === "(") {
      const sub = toks[i + 1]?.v.toLowerCase() === "select";
      stack.push({ sub, clause });
      if (prev && (prev.t === "id" || /^(count|sum|avg|min|max|coalesce|cast|row_number|over)$/i.test(prev.v))) line = line.replace(/ $/, "");
      line += "(";
      if (sub) { depth++; nl(); }
      continue;
    }
    if (t.v === ")") {
      const top = stack.pop() || {};
      if (top.sub) { depth--; nl(); }
      clause = top.clause || clause;
      line = line.replace(/ $/, "") + ") ";
      continue;
    }
    if (t.v === ",") {
      line = line.replace(/ $/, "") + ",";
      if (["select", "set", "group", "order", "returning"].includes(clause) && !stack.some((s) => !s.sub)) nl(1);
      else line += " ";
      continue;
    }
    if (t.v === ";") { line = line.replace(/ $/, "") + ";"; nl(); out += "\n"; clause = ""; continue; }
    if (t.v === "." || t.v === "::") { line = line.replace(/ $/, "") + t.v; continue; }
    if (prev && (prev.v === "." || prev.v === "::")) { line += word + " "; continue; }
    if (t.t === "comment") { if (line.trim()) nl(); line += t.v; nl(); continue; }
    line += word + " ";
  }
  out += line.replace(/\s+$/, "");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}
export function sql(el, ctx) {
  transform(el, ctx, {
    sampleText: "select u.id, u.name, count(o.id) as orders, sum(o.total) total from users u left join orders o on o.user_id = u.id and o.status = 'PAID' where u.created_at >= '2026-01-01' and (u.city = 'Gurugram' or u.city = 'Pune') and u.id in (select user_id from kyc where state = 'VERIFIED') group by u.id, u.name having sum(o.total) > 1000 order by total desc limit 20;",
    filename: "query.sql",
    defaults: { mode: "format", upper: true, ind: "2" },
    options: [
      { id: "mode", type: "seg", choices: [["format", "Format"], ["minify", "Minify"]] },
      { id: "upper", type: "check", label: "UPPERCASE keywords" },
      { id: "ind", type: "select", label: "Indent", choices: [["2", "2 spaces"], ["4", "4 spaces"], ["tab", "Tab"]], when: (o) => o.mode === "format" },
    ],
    run(s, o) {
      if (o.mode === "minify") return sqlTokens(s).filter((t) => t.t !== "comment").map((t) => (t.t === "ws" ? " " : t.t === "kw" ? (o.upper ? t.v.toUpperCase() : t.v) : t.v)).join("").replace(/\s+/g, " ").replace(/\s*([(),;=<>])\s*/g, (m, c) => (c === "(" || c === ")" || c === "," || c === ";" ? c : ` ${c} `)).replace(/,/g, ", ").trim();
      return formatSQL(s, { upper: o.upper, indent: o.ind === "tab" ? "\t" : " ".repeat(+o.ind) });
    },
  });
}

// ── XML ───────────────────────────────────────────────────────────

export function formatXML(xml, ind = "  ") {
  const toks = xml.replace(/>\s+</g, "><").trim().match(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) || [];
  let depth = 0, out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (/^<\//.test(t)) { depth--; out.push(ind.repeat(Math.max(depth, 0)) + t); }
    else if (/^<[^!?][^>]*[^/]>$/.test(t) || /^<[^!?/]>$/.test(t)) {
      const next = toks[i + 1], after = toks[i + 2];
      if (next && !next.startsWith("<") && after && /^<\//.test(after)) { out.push(ind.repeat(depth) + t + next.trim() + after); i += 2; }
      else { out.push(ind.repeat(depth) + t); depth++; }
    } else out.push(ind.repeat(depth) + t.trim());
  }
  return out.join("\n");
}
export function xml(el, ctx) {
  transform(el, ctx, {
    sampleText: '<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetKycStatus><UserId>8812</UserId><Fields><Field>pan</Field><Field>aadhaar</Field></Fields><!-- retry --></GetKycStatus></soap:Body></soap:Envelope>',
    filename: "formatted.xml",
    defaults: { mode: "format", ind: "2" },
    options: [
      { id: "mode", type: "seg", choices: [["format", "Format"], ["minify", "Minify"]] },
      { id: "ind", type: "select", label: "Indent", choices: [["2", "2 spaces"], ["4", "4 spaces"], ["tab", "Tab"]], when: (o) => o.mode === "format" },
    ],
    run(s, o) {
      const doc = new DOMParser().parseFromString(s, "application/xml");
      const err = doc.querySelector("parsererror");
      if (err) return { error: err.textContent.replace(/\s+/g, " ").replace(/^.*?error[^:]*:\s*/i, "").slice(0, 300) };
      if (o.mode === "minify") return { text: s.replace(/>\s+</g, "><").replace(/<!--[\s\S]*?-->/g, "").trim(), info: "Valid XML" };
      return { text: formatXML(s, o.ind === "tab" ? "\t" : " ".repeat(+o.ind)), info: `Valid XML · root <${doc.documentElement.nodeName}>` };
    },
  });
}

// ── Colour ────────────────────────────────────────────────────────

const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh *= 60;
  }
  return [Math.round(hh), Math.round(s * 100), Math.round(l * 100)];
}
export function color(el, ctx) {
  const st = ctx.store;
  const field = h("input", { class: "field", type: "text", value: st.get("v", "#c2410c"), style: { width: "100%", height: "40px", fontSize: "15px" }, placeholder: "#c2410c · rgb(194 65 12) · hsl(21 88% 40%) · tomato" });
  const picker = h("input", { type: "color", style: { width: "48px", height: "40px", border: 0, background: "none", padding: 0 } });
  const out = h("div");
  const probe = h("span", { hidden: true });
  document.body.append(probe);
  const run = () => {
    st.set("v", field.value);
    probe.style.color = "";
    probe.style.color = field.value.trim();
    if (!probe.style.color) { const s = status(); s.set("Not a colour I recognise", "err"); out.replaceChildren(s); return; }
    const m = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);
    const rgb = m.slice(0, 3).map(Math.round), a = m[3] ?? 1;
    const hex = "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join("") + (a < 1 ? Math.round(a * 255).toString(16).padStart(2, "0") : "");
    picker.value = hex.slice(0, 7);
    const [H, S, L] = toHsl(rgb);
    const cw = ratio(rgb, [255, 255, 255]), cb = ratio(rgb, [0, 0, 0]);
    const grade = (c) => (c >= 7 ? "AAA" : c >= 4.5 ? "AA" : c >= 3 ? "AA large" : "Fail");
    out.replaceChildren(
      h("div", { class: "grid2", style: { marginTop: "12px" } },
        h("div", { class: "swatch", style: { background: field.value, color: "#fff" } }, `White ${cw.toFixed(2)} · ${grade(cw)}`),
        h("div", { class: "swatch", style: { background: field.value, color: "#000" } }, `Black ${cb.toFixed(2)} · ${grade(cb)}`)),
      h("div", { class: "block" }, kv([["HEX", hex], ["RGB", a < 1 ? `rgba(${rgb.join(", ")}, ${a})` : `rgb(${rgb.join(", ")})`], ["HSL", `hsl(${H} ${S}% ${L}%${a < 1 ? ` / ${a}` : ""})`], ["Android (ARGB)", `0x${Math.round(a * 255).toString(16).padStart(2, "0").toUpperCase()}${hex.slice(1, 7).toUpperCase()}`], ["Swift", `UIColor(red: ${(rgb[0] / 255).toFixed(3)}, green: ${(rgb[1] / 255).toFixed(3)}, blue: ${(rgb[2] / 255).toFixed(3)}, alpha: ${a})`]])));
  };
  field.addEventListener("input", debounce(run, 60));
  picker.addEventListener("input", () => { field.value = picker.value; run(); });
  el.append(h("div", { class: "opts" }, picker, h("div", { style: { flex: 1, minWidth: "240px" } }, field)), out);
  run();
  return () => probe.remove();
}

// ── Bytes ─────────────────────────────────────────────────────────

export function bytes(el, ctx) {
  const st = ctx.store;
  const num = h("input", { class: "field", type: "number", value: st.get("n", 1.5), style: { width: "160px", height: "40px", fontSize: "15px" } });
  const UNITS = [["B", 1], ["KB", 1e3], ["MB", 1e6], ["GB", 1e9], ["TB", 1e12], ["KiB", 1024], ["MiB", 1024 ** 2], ["GiB", 1024 ** 3], ["TiB", 1024 ** 4], ["bit", 1 / 8], ["Mbit", 1e6 / 8]];
  const unit = h("select", { class: "field", style: { height: "40px" } }, UNITS.map(([u]) => h("option", { value: u, selected: u === st.get("u", "GB") }, u)));
  const out = h("div", { class: "block" });
  const run = () => {
    st.set("n", num.value); st.set("u", unit.value);
    const b = Number(num.value) * UNITS.find(([u]) => u === unit.value)[1];
    const f = (x) => (x >= 1e6 || x < 0.001 && x > 0 ? x.toExponential(4) : +x.toFixed(6)).toLocaleString("en-US", { maximumFractionDigits: 6 });
    out.replaceChildren(table(["Unit", "Decimal (SI, ×1000)", "Unit", "Binary (IEC, ×1024)"], [
      ["B", f(b), "B", f(b)], ["KB", f(b / 1e3), "KiB", f(b / 1024)], ["MB", f(b / 1e6), "MiB", f(b / 1024 ** 2)], ["GB", f(b / 1e9), "GiB", f(b / 1024 ** 3)], ["TB", f(b / 1e12), "TiB", f(b / 1024 ** 4)],
      ["Mbit", f((b * 8) / 1e6), "Download @ 100 Mbit/s", `${f((b * 8) / 1e8)} s`],
    ]));
  };
  num.addEventListener("input", run);
  unit.addEventListener("change", run);
  el.append(h("div", { class: "opts" }, num, unit), out);
  run();
}

// ── cURL ──────────────────────────────────────────────────────────

function shellSplit(s) {
  s = s.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ").trim();
  const out = [];
  let cur = "", q = null, any = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
      else if (c === "\\" && q === '"' && /["\\$`]/.test(s[i + 1])) cur += s[++i];
      else cur += c;
    } else if (c === "'" || c === '"') { q = c; any = true; }
    else if (c === "$" && s[i + 1] === "'") { q = "'"; any = true; i++; }
    else if (c === "\\") cur += s[++i] ?? "";
    else if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ""; any = false; }
    else cur += c;
  }
  if (cur || any) out.push(cur);
  return out;
}
export function parseCurl(cmd) {
  const a = shellSplit(cmd);
  if (a[0] !== "curl") throw new Error("Should start with curl");
  const r = { method: null, url: "", headers: [], data: null, form: [], user: null, get: false };
  for (let i = 1; i < a.length; i++) {
    const x = a[i];
    const val = () => a[++i];
    if (x === "-X" || x === "--request") r.method = val().toUpperCase();
    else if (x === "-H" || x === "--header") { const v = val(); const k = v.indexOf(":"); r.headers.push([v.slice(0, k).trim(), v.slice(k + 1).trim()]); }
    else if (/^(-d|--data|--data-raw|--data-binary|--data-ascii|--data-urlencode)$/.test(x)) r.data = r.data == null ? val() : `${r.data}&${val()}`;
    else if (x === "--json") { r.data = val(); r.headers.push(["Content-Type", "application/json"], ["Accept", "application/json"]); }
    else if (x === "-F" || x === "--form") r.form.push(val());
    else if (x === "-u" || x === "--user") r.user = val();
    else if (x === "-b" || x === "--cookie") r.headers.push(["Cookie", val()]);
    else if (x === "-A" || x === "--user-agent") r.headers.push(["User-Agent", val()]);
    else if (x === "-e" || x === "--referer") r.headers.push(["Referer", val()]);
    else if (x === "-G" || x === "--get") r.get = true;
    else if (x === "--url") r.url = val();
    else if (/^-(o|-output|-max-time|m|-connect-timeout|w|-write-out|-retry|x|-proxy|E|-cert|-cacert|-key|T|-upload-file)$/.test(x)) i++;
    else if (!x.startsWith("-") && !r.url) r.url = x;
  }
  if (r.get && r.data) { r.url += (r.url.includes("?") ? "&" : "?") + r.data; r.data = null; }
  if (r.user) r.headers.push(["Authorization", `Basic ${btoa(r.user)}`]);
  r.method ||= r.data != null || r.form.length ? "POST" : "GET";
  return r;
}
const isJSON = (s) => { try { JSON.parse(s); return true; } catch { return false; } };
const GEN = {
  fetch(r) {
    const o = [`  method: "${r.method}"`];
    if (r.headers.length) o.push(`  headers: {\n${r.headers.map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n  }`);
    let pre = "";
    if (r.form.length) { pre = `const form = new FormData();\n${r.form.map((f) => { const [k, v] = f.split(/=(.*)/s); return `form.append(${JSON.stringify(k)}, ${v.startsWith("@") ? `/* file: ${v.slice(1)} */ fileInput.files[0]` : JSON.stringify(v)});`; }).join("\n")}\n\n`; o.push("  body: form"); }
    else if (r.data != null) o.push(`  body: ${isJSON(r.data) ? `JSON.stringify(${JSON.stringify(JSON.parse(r.data), null, 2).replace(/\n/g, "\n  ")})` : JSON.stringify(r.data)}`);
    return `${pre}const res = await fetch(${JSON.stringify(r.url)}, {\n${o.join(",\n")}\n});\nconst data = await res.json();`;
  },
  axios(r) {
    const o = [`  method: "${r.method.toLowerCase()}"`, `  url: ${JSON.stringify(r.url)}`];
    if (r.headers.length) o.push(`  headers: {\n${r.headers.map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n  }`);
    if (r.data != null) o.push(`  data: ${isJSON(r.data) ? JSON.stringify(JSON.parse(r.data), null, 2).replace(/\n/g, "\n  ") : JSON.stringify(r.data)}`);
    return `import axios from "axios";\n\nconst { data } = await axios({\n${o.join(",\n")}\n});`;
  },
  python(r) {
    const lines = ["import requests", ""];
    if (r.headers.length) lines.push(`headers = {\n${r.headers.map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n")}\n}`, "");
    let arg = "";
    if (r.data != null && isJSON(r.data)) { lines.push(`payload = ${JSON.stringify(JSON.parse(r.data), null, 4).replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False").replace(/\bnull\b/g, "None")}`, ""); arg = ", json=payload"; }
    else if (r.data != null) { lines.push(`data = ${JSON.stringify(r.data)}`, ""); arg = ", data=data"; }
    if (r.form.length) { lines.push(`files = {\n${r.form.map((f) => { const [k, v] = f.split(/=(.*)/s); return `    ${JSON.stringify(k)}: ${v.startsWith("@") ? `open(${JSON.stringify(v.slice(1))}, "rb")` : `(None, ${JSON.stringify(v)})`},`; }).join("\n")}\n}`, ""); arg += ", files=files"; }
    lines.push(`res = requests.${r.method.toLowerCase()}(${JSON.stringify(r.url)}${r.headers.length ? ", headers=headers" : ""}${arg})`, "print(res.status_code, res.json())");
    return lines.join("\n");
  },
  kotlin(r) {
    const ct = r.headers.find(([k]) => k.toLowerCase() === "content-type")?.[1] || (r.data && isJSON(r.data) ? "application/json" : "application/x-www-form-urlencoded");
    const body = r.data != null ? `"""${r.data}""".toRequestBody("${ct}".toMediaType())` : r.method === "GET" ? null : `ByteArray(0).toRequestBody(null)`;
    return [
      "import okhttp3.MediaType.Companion.toMediaType",
      "import okhttp3.OkHttpClient",
      "import okhttp3.Request",
      "import okhttp3.RequestBody.Companion.toRequestBody",
      "",
      "val client = OkHttpClient()",
      "val request = Request.Builder()",
      `    .url("${r.url}")`,
      ...r.headers.filter(([k]) => k.toLowerCase() !== "content-type" || r.data == null).map(([k, v]) => `    .header("${k}", "${v.replace(/"/g, '\\"')}")`),
      body ? `    .method("${r.method}", ${body})` : `    .get()`,
      "    .build()",
      "",
      "client.newCall(request).execute().use { res ->",
      "    println(\"${res.code} ${res.body?.string()}\")",
      "}",
    ].join("\n");
  },
};
export function curl(el, ctx) {
  transform(el, ctx, {
    sampleText: `curl -X POST 'https://api.example.com/v1/kyc/retry' \\\n  -H 'Authorization: Bearer eyJhbGciOi...' \\\n  -H 'Content-Type: application/json' \\\n  --data-raw '{"userId":8812,"step":"PAN_VERIFY","force":true}'`,
    defaults: { lang: "fetch" },
    options: [{ id: "lang", type: "seg", choices: [["fetch", "fetch"], ["axios", "axios"], ["python", "Python"], ["kotlin", "Kotlin (OkHttp)"]] }],
    swap: false,
    run(s, o) {
      const r = parseCurl(s);
      return { text: GEN[o.lang](r), info: `${r.method} ${r.url.slice(0, 80)} · ${r.headers.length} header${r.headers.length === 1 ? "" : "s"}${r.data != null ? " · body" : ""}` };
    },
  });
}
