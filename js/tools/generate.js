import { h, esc, codeArea, pane, btn, copy, download, debounce, status, kv, table, optionsBar, utf8Len, transform } from "../ui.js";

const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const pick = (a) => a[rnd(a.length)];
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** A generator page: options bar → output area, with Regenerate. */
function generator(el, ctx, { options, defaults, make, filename = "data.txt", note }) {
  const st = ctx.store;
  const o = { ...defaults, ...st.get("opts", {}) };
  const out = codeArea({ readonly: true });
  const s = status();
  let bar;
  const run = () => {
    st.set("opts", o);
    try {
      const r = make(o);
      out.value = typeof r === "string" ? r : r.text;
      s.set(typeof r === "string" ? "" : r.info || "", r.info ? "ok" : "");
    } catch (e) { out.value = ""; s.set(e.message, "err"); }
  };
  const draw = () => { const n = optionsBar(options, o, () => { if (options.some((x) => x.when)) draw(); run(); }); bar ? bar.replaceWith(n) : null; bar = n; };
  draw();
  el.append(bar, pane("Output", h("div", { class: "out-col" }, out, s), [
    btn("Regenerate", run, "tiny ghost"),
    btn("Download", () => download(out.value, typeof filename === "function" ? filename(o) : filename), "tiny ghost"),
    btn("Copy", () => copy(out.value), "tiny"),
  ]));
  if (note) el.append(h("p", { class: "muted small" }, note));
  run();
}

// ── UUID ──────────────────────────────────────────────────────────

export function uuidV4() { return crypto.randomUUID ? crypto.randomUUID() : v4fallback(); }
function v4fallback() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return hex(b).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}
let lastMs = 0, seq = 0;
export function uuidV7() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let ms = Date.now();
  if (ms <= lastMs) { seq++; ms = lastMs; } else { seq = 0; lastMs = ms; }
  const t = BigInt(ms);
  for (let i = 0; i < 6; i++) b[i] = Number((t >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = 0x70 | ((seq >> 8) & 0x0f); b[7] = seq & 0xff; // monotonic within a millisecond
  b[8] = (b[8] & 0x3f) | 0x80;
  return hex(b).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
}

export function uuid(el, ctx) {
  generator(el, ctx, {
    defaults: { ver: "v4", n: 10, upper: false, hyphens: true, quotes: "none" },
    options: [
      { id: "ver", type: "seg", choices: [["v4", "v4 random"], ["v7", "v7 time-ordered"]] },
      { id: "n", type: "number", label: "How many", min: 1, max: 10000 },
      { id: "upper", type: "check", label: "Uppercase" },
      { id: "hyphens", type: "check", label: "Hyphens" },
      { id: "quotes", type: "select", label: "Wrap", choices: [["none", "none"], ["dq", '"…",'], ["sq", "'…',"]] },
    ],
    filename: "uuids.txt",
    make(o) {
      const n = Math.min(Math.max(1, o.n | 0), 10000);
      return Array.from({ length: n }, () => {
        let u = o.ver === "v7" ? uuidV7() : uuidV4();
        if (!o.hyphens) u = u.replace(/-/g, "");
        if (o.upper) u = u.toUpperCase();
        return o.quotes === "dq" ? `"${u}",` : o.quotes === "sq" ? `'${u}',` : u;
      }).join("\n");
    },
  });

  // Validator
  const field = h("input", { class: "field", type: "text", placeholder: "Paste a UUID to inspect it", style: { width: "100%", height: "36px" } });
  const res = h("div");
  field.addEventListener("input", () => {
    const v = field.value.trim().replace(/[{}"']/g, "");
    if (!v) return res.replaceChildren();
    const m = v.match(/^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i);
    if (!m) { const s = status(); s.set("Not a valid UUID", "err"); return res.replaceChildren(s); }
    const hx = m.slice(1).join("").toLowerCase();
    const ver = parseInt(hx[12], 16);
    const varBits = parseInt(hx[16], 16);
    const variant = varBits >= 0xe ? "reserved" : varBits >= 0xc ? "Microsoft" : varBits >= 0x8 ? "RFC 9562" : "NCS";
    const rows = [["Version", hx === "0".repeat(32) ? "nil" : `v${ver}`], ["Variant", variant], ["Canonical", `${hx.slice(0, 8)}-${hx.slice(8, 12)}-${hx.slice(12, 16)}-${hx.slice(16, 20)}-${hx.slice(20)}`]];
    if (ver === 7) rows.push(["Created", new Date(parseInt(hx.slice(0, 12), 16)).toISOString()]);
    if (ver === 1) {
      const t = (BigInt(`0x${hx.slice(13, 16)}${hx.slice(8, 12)}${hx.slice(0, 8)}`) - 122192928000000000n) / 10000n;
      rows.push(["Created", new Date(Number(t)).toISOString()]);
    }
    res.replaceChildren(h("div", { class: "block" }, kv(rows)));
  });
  el.append(h("h2", { class: "pane-title", style: { display: "block", margin: "28px 0 10px" } }, "Inspect a UUID"), field, res);
}

// ── Fake data ─────────────────────────────────────────────────────

const FIRST = ["Aarav", "Vivaan", "Aditya", "Arjun", "Sai", "Reyansh", "Ishaan", "Kabir", "Rohan", "Karthik", "Ananya", "Diya", "Asha", "Meera", "Isha", "Kavya", "Priya", "Saanvi", "Neha", "Riya", "James", "Olivia", "Liam", "Emma", "Noah", "Sophia", "Lucas", "Mia", "Ethan", "Ava", "Omar", "Fatima", "Chen", "Yuki", "Mateo", "Lucia"];
const LAST = ["Sharma", "Verma", "Iyer", "Rao", "Reddy", "Nair", "Gupta", "Singh", "Patel", "Menon", "Bhardwaj", "Kapoor", "Mehta", "Das", "Khan", "Smith", "Johnson", "Brown", "Garcia", "Miller", "Davis", "Wilson", "Taylor", "Lee", "Martin", "Silva", "Tanaka", "Wang"];
const CITIES = [["Gurugram", "Haryana", "122"], ["Bengaluru", "Karnataka", "560"], ["Mumbai", "Maharashtra", "400"], ["Pune", "Maharashtra", "411"], ["Hyderabad", "Telangana", "500"], ["Chennai", "Tamil Nadu", "600"], ["New Delhi", "Delhi", "110"], ["Kolkata", "West Bengal", "700"], ["Jaipur", "Rajasthan", "302"], ["Ahmedabad", "Gujarat", "380"], ["Kochi", "Kerala", "682"], ["Lucknow", "Uttar Pradesh", "226"], ["Chandigarh", "Chandigarh", "160"], ["Indore", "Madhya Pradesh", "452"]];
const COMPANIES = ["Acme Corp", "Globex", "Initech", "Umbrella Labs", "Stark Industries", "Wayne Enterprises", "Hooli", "Pied Piper", "Vandelay Imports", "Soylent", "Tyrell Corp", "Cyberdyne"];
const DOMAINS = ["example.com", "example.org", "example.net", "test.dev", "mailinator.com"];
const STATUSES = ["ACTIVE", "PENDING", "SUSPENDED", "VERIFIED", "FAILED"];
const STREETS = ["MG Road", "Park Street", "Linking Road", "Brigade Road", "Sector 29", "DLF Phase 3", "Anna Salai", "FC Road", "Banjara Hills Rd 12", "Sohna Road"];

const FIELDS = {
  id: { label: "id", make: (i) => i + 1 },
  uuid: { label: "uuid", make: () => uuidV4() },
  firstName: { label: "first_name", make: (i, r) => r.first },
  lastName: { label: "last_name", make: (i, r) => r.last },
  fullName: { label: "full_name", make: (i, r) => `${r.first} ${r.last}` },
  email: { label: "email", make: (i, r) => `${r.first}.${r.last}${rnd(100)}@${pick(DOMAINS)}`.toLowerCase() },
  phone: { label: "phone", make: (i, r, o) => (o.locale === "us" ? `+1 ${200 + rnd(799)}-${100 + rnd(899)}-${String(rnd(10000)).padStart(4, "0")}` : `+91 ${pick(["9", "8", "7", "6"])}${String(rnd(1e4)).padStart(4, "0")} ${String(rnd(1e5)).padStart(5, "0")}`) },
  username: { label: "username", make: (i, r) => `${r.first}${pick(["_", ".", ""])}${r.last.slice(0, 3)}${rnd(1000)}`.toLowerCase() },
  dob: { label: "dob", make: () => new Date(Date.UTC(1965 + rnd(40), rnd(12), 1 + rnd(28))).toISOString().slice(0, 10) },
  address: { label: "address", make: (i, r) => `${1 + rnd(400)}, ${pick(STREETS)}` },
  city: { label: "city", make: (i, r) => r.city[0] },
  state: { label: "state", make: (i, r) => r.city[1] },
  pincode: { label: "pincode", make: (i, r) => r.city[2] + String(rnd(1000)).padStart(3, "0") },
  company: { label: "company", make: () => pick(COMPANIES) },
  pan: { label: "pan", make: (i, r) => `${"ABCDEFGHJKLMNPQRSTUVWXYZ"[rnd(24)]}${"ABCDEFGHJKLMNPQRSTUVWXYZ"[rnd(24)]}${"ABCDEFGHJKLMNPQRSTUVWXYZ"[rnd(24)]}P${r.last[0].toUpperCase()}${String(rnd(10000)).padStart(4, "0")}${"ABCDEFGHJKLMNPQRSTUVWXYZ"[rnd(24)]}` },
  amount: { label: "amount", make: () => +(rnd(100000) / 100 + 1).toFixed(2) },
  status: { label: "status", make: () => pick(STATUSES) },
  active: { label: "is_active", make: () => rnd(4) > 0 },
  ip: { label: "ip", make: () => `${10 + rnd(200)}.${rnd(256)}.${rnd(256)}.${1 + rnd(254)}` },
  createdAt: { label: "created_at", make: () => new Date(Date.now() - rnd(365 * 86400) * 1000).toISOString() },
};

export function fakeData(el, ctx) {
  const st = ctx.store;
  const chosen = new Set(st.get("fields", ["id", "fullName", "email", "phone", "city", "status", "createdAt"]));
  const box = h("div", { class: "opts" }, h("span", { class: "opt-label muted" }, "Fields:"),
    Object.entries(FIELDS).map(([k, f]) => h("label", { class: "opt check" }, h("input", { type: "checkbox", checked: chosen.has(k), onchange: (e) => { e.target.checked ? chosen.add(k) : chosen.delete(k); st.set("fields", [...chosen]); el.querySelector(".pane .btn")?.click(); } }), f.label)));
  el.append(box);
  generator(el, ctx, {
    defaults: { n: 25, fmt: "json", locale: "in", table: "users" },
    options: [
      { id: "n", type: "number", label: "Rows", min: 1, max: 5000 },
      { id: "fmt", type: "seg", choices: [["json", "JSON"], ["csv", "CSV"], ["sql", "SQL INSERT"], ["jsonl", "JSON Lines"]] },
      { id: "locale", type: "select", label: "Phones", choices: [["in", "India +91"], ["us", "US +1"]] },
      { id: "table", type: "text", label: "Table", width: "110px", when: (o) => o.fmt === "sql" },
    ],
    filename: (o) => `test-data.${o.fmt === "jsonl" ? "jsonl" : o.fmt}`,
    note: "Every value is random and fake — safe for staging databases and screenshots. PAN numbers follow the format but aren't real.",
    make(o) {
      const keys = Object.keys(FIELDS).filter((k) => chosen.has(k));
      if (!keys.length) throw new Error("Pick at least one field");
      const n = Math.min(Math.max(1, o.n | 0), 5000);
      const rows = Array.from({ length: n }, (_, i) => {
        const r = { first: pick(FIRST), last: pick(LAST), city: pick(CITIES) };
        return Object.fromEntries(keys.map((k) => [FIELDS[k].label, FIELDS[k].make(i, r, o)]));
      });
      const cols = keys.map((k) => FIELDS[k].label);
      if (o.fmt === "json") return { text: JSON.stringify(rows, null, 2), info: `${n} rows` };
      if (o.fmt === "jsonl") return { text: rows.map((r) => JSON.stringify(r)).join("\n"), info: `${n} rows` };
      if (o.fmt === "csv") return { text: [cols.join(","), ...rows.map((r) => cols.map((c) => { const v = String(r[c]); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(","))].join("\n"), info: `${n} rows` };
      const lit = (v) => (typeof v === "number" ? v : typeof v === "boolean" ? String(v).toUpperCase() : `'${String(v).replace(/'/g, "''")}'`);
      return { text: `INSERT INTO ${o.table || "users"} (${cols.join(", ")}) VALUES\n${rows.map((r) => `  (${cols.map((c) => lit(r[c])).join(", ")})`).join(",\n")};`, info: `${n} rows` };
    },
  });
}

// ── Password / tokens ─────────────────────────────────────────────

const WORDS = "able acid aged also area army away baby back ball band bank base bath bear beat bell belt best bird blow blue boat body bone book boot born boss both bowl bulk burn bush busy cake call calm came camp card care cart case cash cast cell chat chip city clay club coal coat code cold cook cool cope copy core cost crew crop dark data date dawn deal dear debt deck deep deer desk dial diet dirt dish disk dock door dose down draw drop drum dust duty earn east easy edge else even ever exit face fact fair fall farm fast fate fear feed feel file fill film find fine fire firm fish five flag flat flow folk food foot ford form fort four free frog fuel full fund gain game gate gear gift girl glad goal gold golf good gray grid grow gulf hair half hall hand hang hard harm head hear heat held hero hide high hill hint hire hold hole holy home hope horn host hour huge hunt idea inch iron item jazz join jump jury just keen keep kind king kite knee knot lady lake lamp land lane last late lawn lead leaf lean left lens life lift like line link lion list live load loan lock loft long look loop lord loud love luck lung made mail main make mall many mark mask mass meal mean meat menu mild milk mill mind mine mint mode mood moon more most move much nail name navy near neat neck need nest news next nice nine node none noon norm nose note oak odd okay once open oval oven pace pack page pain pair palm park part pass past path peak pick pine pink pipe plan play plot plug poem poet pole pond pool port pose post pour pure push quiz race rack rail rain rank rare rate read real rice rich ride ring rise risk road rock role roof room root rope rose ruby rule rush safe sage sail salt same sand save seal seat seed seek self sell send ship shoe shop shot show side sign silk sing site size skin slow snow soap sock soft soil solo song soon sort soul soup spot star stay step stop such suit sure swim tail take tale talk tall tank tape task team tent term test text then tide tile time tiny tone tool tour town tree trip true tube tune turn twin type unit upon used user vast verb very view vote wage wait wake walk wall want warm wash wave wear week well west wide wife wild will wind wine wing wire wise wish wolf wood wool word work yard yarn year yoga zero zone".split(" ");

export function password(el, ctx) {
  generator(el, ctx, {
    defaults: { kind: "password", len: 20, n: 5, lower: true, upper: true, digits: true, symbols: true, ambig: true, words: 5, sepw: "-" },
    options: [
      { id: "kind", type: "seg", choices: [["password", "Password"], ["passphrase", "Passphrase"], ["hex", "Hex key"], ["b64", "Base64url token"], ["pin", "PIN"]] },
      { id: "len", type: "number", label: "Length", min: 4, max: 512, when: (o) => o.kind !== "passphrase" },
      { id: "words", type: "number", label: "Words", min: 3, max: 12, when: (o) => o.kind === "passphrase" },
      { id: "sepw", type: "text", label: "Separator", width: "50px", when: (o) => o.kind === "passphrase" },
      { id: "lower", type: "check", label: "a-z", when: (o) => o.kind === "password" },
      { id: "upper", type: "check", label: "A-Z", when: (o) => o.kind === "password" },
      { id: "digits", type: "check", label: "0-9", when: (o) => o.kind === "password" },
      { id: "symbols", type: "check", label: "!@#…", when: (o) => o.kind === "password" },
      { id: "ambig", type: "check", label: "Avoid look-alikes (Il1O0)", when: (o) => o.kind === "password" },
      { id: "n", type: "number", label: "How many", min: 1, max: 200 },
    ],
    filename: "secrets.txt",
    note: "Generated with crypto.getRandomValues in this tab. Nothing is stored or sent.",
    make(o) {
      const n = Math.min(Math.max(1, o.n | 0), 200);
      const len = Math.min(Math.max(4, o.len | 0), 512);
      let one, bits;
      if (o.kind === "passphrase") {
        const w = Math.min(Math.max(3, o.words | 0), 12);
        one = () => Array.from({ length: w }, () => pick(WORDS)).join(o.sepw);
        bits = w * Math.log2(WORDS.length);
      } else if (o.kind === "hex") { one = () => hex(crypto.getRandomValues(new Uint8Array(Math.ceil(len / 2)))).slice(0, len); bits = len * 4; }
      else if (o.kind === "b64") {
        one = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(Math.ceil((len * 3) / 4))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, len);
        bits = len * 6;
      } else if (o.kind === "pin") { one = () => Array.from({ length: len }, () => rnd(10)).join(""); bits = len * Math.log2(10); }
      else {
        let sets = [o.lower && "abcdefghijkmnopqrstuvwxyz" + (o.ambig ? "" : "l"), o.upper && "ABCDEFGHJKLMNPQRSTUVWXYZ" + (o.ambig ? "" : "IO"), o.digits && "23456789" + (o.ambig ? "" : "01"), o.symbols && "!@#$%^&*()-_=+[]{};:,.?/~"].filter(Boolean);
        if (!sets.length) throw new Error("Pick at least one character set");
        const all = sets.join("");
        one = () => {
          const c = Array.from({ length: len }, () => all[rnd(all.length)]);
          sets.forEach((s, i) => { if (i < len) c[rnd(len)] = s[rnd(s.length)]; }); // at least one of each set
          return c.join("");
        };
        bits = len * Math.log2(all.length);
      }
      const strength = bits >= 128 ? "excellent" : bits >= 80 ? "strong" : bits >= 60 ? "fair" : "weak";
      return { text: Array.from({ length: n }, one).join("\n"), info: `≈ ${Math.round(bits)} bits of entropy each · ${strength}` };
    },
  });
}

// ── Boundary strings ──────────────────────────────────────────────

const EDGE = [
  ["Empty & blank", ["", " ", "   ", "\t", "\n", "\u00A0"]],
  ["Null-ish", ["null", "NULL", "undefined", "NaN", "None", "nil", "0", "false", "[]", "{}"]],
  ["Numbers", ["-1", "0", "1", "2147483647", "2147483648", "-2147483649", "9007199254740993", "1e308", "1.7976931348623157e309", "0.1+0.2", "00012", "١٢٣"]],
  ["Dates", ["2024-02-29", "2023-02-29", "1970-01-01T00:00:00Z", "2038-01-19T03:14:08Z", "9999-12-31", "0000-00-00", "31/12/2026", "2026-03-29T02:30:00+01:00"]],
  ["Emails", ["a@b.co", "first.last+tag@example.co.uk", "\"quoted@at\"@example.com", "user@[127.0.0.1]", "plainaddress", "@no-local.com", "user@localhost", "üñîçøðé@example.com"]],
  ["Unicode", ["नमस्ते", "مرحبا", "שָׁלוֹם", "你好", "👩🏽\u200D💻", "🏳️\u200D🌈", "é vs é", "Z̤͔ͧ̑̓ä͖̭̈̇lͮ̒ͫǧ̗͚̚o̙̔ͮ̇", "\u202Eevil.exe", "\u200Bzero-width"]],
  ["Injection (test your escaping)", ["' OR '1'='1", "'; DROP TABLE users;--", "<script>alert(1)</script>", "\"><img src=x onerror=alert(1)>", "{{7*7}}", "${7*7}", "../../etc/passwd", "%00", "$(whoami)", "\\u0000"]],
  ["Formatting", ["Line1\nLine2", "Tab\tSeparated", "Comma, \"quoted\"", "Trailing space ", " Leading space", "ALLCAPS", "MiXeD cAsE"]],
];

export function boundary(el, ctx) {
  generator(el, ctx, {
    defaults: { len: 256, pattern: "ruler", unit: "chars" },
    options: [
      { id: "len", type: "number", label: "Length", min: 1, max: 1000000 },
      { id: "pattern", type: "select", label: "Pattern", choices: [["ruler", "Ruler (…10…20…) — see where it cuts"], ["a", "aaaa…"], ["alnum", "Random letters & digits"], ["words", "Words with spaces"], ["multibyte", "Multibyte (ä, ₹, 😀)"], ["hindi", "Devanagari"]] },
    ],
    filename: (o) => `string-${o.len}.txt`,
    make(o) {
      const n = Math.min(Math.max(1, o.len | 0), 1_000_000);
      let s = "";
      if (o.pattern === "ruler") { while (s.length < n) { const m = String(s.length + 10); s += ".".repeat(10 - m.length) + m; } s = s.slice(0, n); }
      else if (o.pattern === "a") s = "a".repeat(n);
      else if (o.pattern === "alnum") { const a = "abcdefghijklmnopqrstuvwxyz0123456789"; s = Array.from({ length: n }, () => a[rnd(36)]).join(""); }
      else if (o.pattern === "words") { while (s.length < n) s += pick(WORDS) + " "; s = s.slice(0, n); }
      else if (o.pattern === "multibyte") { const a = ["ä", "₹", "😀", "é", "ß", "中"]; const arr = []; for (let i = 0; i < n; i++) arr.push(a[i % a.length]); s = arr.join(""); }
      else { const a = [..."नमस्तेभारतकखगघ"]; s = Array.from({ length: n }, (_, i) => a[i % a.length]).join(""); }
      return { text: s, info: `${[...s].length.toLocaleString()} characters · ${s.length.toLocaleString()} UTF-16 units · ${utf8Len(s).toLocaleString()} UTF-8 bytes` };
    },
  });
  const cat = h("div", { class: "grid2", style: { marginTop: "18px" } }, EDGE.map(([title, items]) =>
    h("div", { class: "block", style: { marginTop: 0 } },
      h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, title), btn("Copy all", () => copy(items.join("\n")), "tiny ghost")),
      h("div", { style: { padding: "8px", display: "flex", flexWrap: "wrap", gap: "6px" } }, items.map((x) =>
        h("button", { type: "button", class: "tag", style: { cursor: "pointer", font: "12px var(--mono)" }, title: "Copy", onclick: () => copy(x) },
          JSON.stringify(x).slice(1, -1) || "(empty)"))))));
  el.append(h("h2", { class: "pane-title", style: { display: "block", margin: "28px 0 0" } }, "Edge-case inputs — click to copy"), cat);
}

// ── Cards ─────────────────────────────────────────────────────────

export const luhn = (num) => {
  const d = num.replace(/\D/g, "");
  if (d.length < 12) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let x = +d[d.length - 1 - i];
    if (i % 2) { x *= 2; if (x > 9) x -= 9; }
    sum += x;
  }
  return sum % 10 === 0;
};
const brand = (d) => /^4/.test(d) ? "Visa" : /^(5[1-5]|2[2-7])/.test(d) ? "Mastercard" : /^3[47]/.test(d) ? "Amex" : /^6(011|5|4[4-9])/.test(d) ? "Discover" : /^(60|65|81|82|508)/.test(d) ? "RuPay" : /^35/.test(d) ? "JCB" : /^3(0[0-5]|[68])/.test(d) ? "Diners" : "Unknown";
const TEST_CARDS = [
  ["4242 4242 4242 4242", "Visa", "Succeeds (Stripe)"],
  ["4000 0566 5566 5556", "Visa debit", "Succeeds (Stripe)"],
  ["5555 5555 5555 4444", "Mastercard", "Succeeds (Stripe)"],
  ["3782 822463 10005", "Amex", "Succeeds (Stripe)"],
  ["6011 1111 1111 1117", "Discover", "Succeeds (Stripe)"],
  ["4000 0000 0000 0002", "Visa", "Declined (Stripe)"],
  ["4000 0000 0000 9995", "Visa", "Insufficient funds (Stripe)"],
  ["4000 0000 0000 0069", "Visa", "Expired card (Stripe)"],
  ["4000 0027 6000 3184", "Visa", "Requires 3-D Secure (Stripe)"],
  ["4111 1111 1111 1111", "Visa", "Generic test number (many gateways)"],
];

export function card(el, ctx) {
  transform(el, ctx, {
    sampleText: "4242 4242 4242 4242\n4242 4242 4242 4241\n3782 822463 10005",
    inLabel: "Card numbers (one per line)",
    outLabel: "Check",
    swap: false,
    run(s) {
      const rows = s.split("\n").filter((x) => x.trim()).map((x) => {
        const d = x.replace(/\D/g, "");
        const ok = luhn(d);
        return [x.trim(), brand(d), `${d.length} digits`, h("span", { class: `tag ${ok ? "pill-ok" : "pill-err"}` }, ok ? "Luhn ✓" : "Luhn ✗")];
      });
      return { node: table(["Number", "Network", "Length", "Checksum"], rows), text: rows.map((r) => `${r[0]}\t${r[1]}\t${r[3].textContent}`).join("\n") };
    },
  });
  const gen = h("input", { class: "field", type: "text", value: "411111", placeholder: "Prefix (BIN)", style: { width: "140px" } });
  const out = h("span", { class: "tag", style: { font: "14px var(--mono)", padding: "4px 10px" } });
  const make = () => {
    let d = gen.value.replace(/\D/g, "").slice(0, 15);
    while (d.length < 15) d += rnd(10);
    for (let c = 0; c < 10; c++) if (luhn(d + c)) { out.textContent = (d + c).replace(/(.{4})/g, "$1 ").trim(); break; }
  };
  el.append(
    h("div", { class: "opts", style: { marginTop: "16px" } }, h("span", { class: "opt-label muted" }, "Make a Luhn-valid number from"), gen, btn("Generate", make, "ghost"), out, btn("Copy", () => copy(out.textContent.replace(/ /g, "")), "tiny ghost")),
    h("div", { class: "block" }, h("header", { class: "pane-head" }, h("span", { class: "pane-title" }, "Public sandbox test cards — use any future expiry and any CVC")),
      table(["Number", "Network", "Behaviour", ""], TEST_CARDS.map(([n, b, w]) => [n, b, w, btn("Copy", () => copy(n.replace(/ /g, "")), "tiny ghost")]))),
    h("p", { class: "muted small" }, "These only work in payment sandboxes. Generated numbers pass the checksum but belong to nobody."),
  );
  make();
}

// ── Lorem ─────────────────────────────────────────────────────────

const LOREM = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum".split(" ");
export function lorem(el, ctx) {
  generator(el, ctx, {
    defaults: { unit: "paras", n: 3, start: true },
    options: [
      { id: "unit", type: "seg", choices: [["words", "Words"], ["sentences", "Sentences"], ["paras", "Paragraphs"]] },
      { id: "n", type: "number", label: "How many", min: 1, max: 500 },
      { id: "start", type: "check", label: "Start with “Lorem ipsum…”" },
    ],
    filename: "lorem.txt",
    make(o) {
      const n = Math.min(Math.max(1, o.n | 0), 500);
      let first = o.start;
      const words = (k) => { const w = Array.from({ length: k }, () => pick(LOREM)); if (first) { w.splice(0, 2, "lorem", "ipsum"); first = false; } return w; };
      const sentence = () => { const w = words(6 + rnd(10)); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join(" ") + "."; };
      const para = () => Array.from({ length: 4 + rnd(4) }, sentence).join(" ");
      if (o.unit === "words") return words(n).join(" ");
      if (o.unit === "sentences") return Array.from({ length: n }, sentence).join(" ");
      return Array.from({ length: n }, para).join("\n\n");
    },
  });
}
