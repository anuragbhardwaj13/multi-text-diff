import { CATEGORIES, TOOLS, byId } from "./registry.js";
import { h, store, copy, toast } from "./ui.js";

const app = store("app");
const view = document.getElementById("view");
const crumbs = document.getElementById("crumbs");
const favBtn = document.getElementById("favBtn");
const linkBtn = document.getElementById("linkBtn");
let cleanup = null;
let currentId = null;

const favs = () => app.get("favs", []);
const recent = () => app.get("recent", []);

// ── Theme ─────────────────────────────────────────────────────────
document.getElementById("themeBtn").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = cur === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("tools:theme", JSON.stringify(next));
});

// ── Sidebar ───────────────────────────────────────────────────────
function renderSide() {
  const nav = document.getElementById("sideNav");
  nav.replaceChildren();
  const link = (t) =>
    h("a", { href: `#/${t.id}`, class: "side-link", "data-id": t.id, "aria-current": t.id === currentId ? "page" : null }, t.name);

  const f = favs().map((id) => byId.get(id)).filter(Boolean);
  if (f.length) nav.append(h("div", { class: "side-group" }, h("h3", {}, "Favourites"), f.map(link)));

  for (const c of CATEGORIES) {
    const tools = TOOLS.filter((t) => t.cat === c.id);
    nav.append(
      h("div", { class: "side-group" },
        h("h3", {}, h("a", { href: `#/c/${c.id}` }, c.name), h("span", { class: "count" }, tools.length)),
        tools.map(link)),
    );
  }
}

function markActive() {
  document.querySelectorAll(".side-link").forEach((a) => {
    if (a.dataset.id === currentId) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

// ── Mobile menu ───────────────────────────────────────────────────
const side = document.getElementById("side");
document.getElementById("menuBtn").addEventListener("click", () => side.classList.toggle("open"));
side.addEventListener("click", (e) => { if (e.target.closest("a")) side.classList.remove("open"); });

// ── Home & category pages ─────────────────────────────────────────
function toolCard(t) {
  return h("a", { class: "card", href: `#/${t.id}` },
    h("span", { class: "card-name" }, t.name),
    h("span", { class: "card-desc" }, t.desc));
}

function renderHome(catId) {
  currentId = null;
  favBtn.hidden = linkBtn.hidden = true;
  const cat = CATEGORIES.find((c) => c.id === catId);
  crumbs.replaceChildren(cat ? h("span", {}, h("a", { href: "#/" }, "All tools"), h("span", { class: "sep" }, "/"), cat.name) : h("span", {}, "All tools"));
  document.title = cat ? `${cat.name} — Tools` : "Tools — debugging tools for everyone, right in your browser";

  const filter = h("input", { class: "home-filter", type: "search", placeholder: `Filter ${TOOLS.length} tools…`, autocomplete: "off" });
  const body = h("div", { class: "home-body" });

  const draw = () => {
    const q = filter.value.trim().toLowerCase();
    body.replaceChildren();
    const match = (t) => !q || `${t.name} ${t.desc} ${t.keys}`.toLowerCase().includes(q);

    if (!cat && !q) {
      const f = favs().map((id) => byId.get(id)).filter(Boolean);
      const r = recent().map((id) => byId.get(id)).filter(Boolean).slice(0, 6);
      if (f.length) body.append(section("Favourites", f));
      if (r.length) body.append(section("Recently used", r));
    }
    let any = false;
    for (const c of cat ? [cat] : CATEGORIES) {
      const list = TOOLS.filter((t) => t.cat === c.id && match(t));
      if (!list.length) continue;
      any = true;
      body.append(section(c.name, list, c.id));
    }
    if (!any) body.append(h("p", { class: "empty" }, `No tool matches “${filter.value}”. `, h("a", { href: "mailto:a4anurag13@gmail.com?subject=Tool%20request" }, "Ask for it →")));
  };
  const section = (title, list, id) =>
    h("section", { class: "home-sec" },
      h("h2", {}, id ? h("a", { href: `#/c/${id}` }, title) : title, h("span", { class: "count" }, list.length)),
      h("div", { class: "cards" }, list.map(toolCard)));

  filter.addEventListener("input", draw);
  view.replaceChildren(
    h("div", { class: "home" },
      cat ? h("header", { class: "home-head" }, h("h1", {}, cat.name)) :
        h("header", { class: "home-head" },
          h("h1", {}, "Debugging tools for everyone", h("br"), h("span", { class: "dim" }, "right in your browser.")),
          h("p", { class: "lede" },
            `${TOOLS.length} tools for working out what went wrong: read logs, mark up screenshots, hide private data, compare text, convert times. `,
            "No sign-up, no uploads, works offline. Your logs and customer data stay on your device."),
          h("ul", { class: "quick" },
            ["annotate", "redact", "error-summary", "bug-report", "log-viewer", "text-diff", "json-formatter", "timestamp"].map((id) => {
              const t = byId.get(id);
              return h("li", {}, h("a", { href: `#/${id}` }, t.name));
            }))),
      filter, body),
  );
  draw();
}

// ── Tool page ─────────────────────────────────────────────────────
async function renderTool(id) {
  const t = byId.get(id);
  if (!t) return renderHome();
  currentId = id;
  markActive();
  const cat = CATEGORIES.find((c) => c.id === t.cat);
  crumbs.replaceChildren(h("span", {}, h("a", { href: `#/c/${cat.id}` }, cat.name), h("span", { class: "sep" }, "/"), t.name));
  document.title = `${t.name} — Tools`;
  favBtn.hidden = linkBtn.hidden = false;
  syncFav();

  app.set("recent", [id, ...recent().filter((x) => x !== id)].slice(0, 12));

  const body = h("div", { class: "tool-body" }, h("div", { class: "loading" }, "Loading…"));
  view.replaceChildren(
    h("article", { class: "tool" },
      h("header", { class: "tool-head" }, h("h1", {}, t.name), h("p", {}, t.desc)),
      body),
  );
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);

  try {
    body.replaceChildren();
    if (t.legacy) {
      const mod = await import(`./tools/${t.legacy}.js`);
      const inst = new mod.default();
      body.classList.add("legacy");
      inst.render(body);
      cleanup = () => inst.cleanup?.();
    } else {
      const mod = await import(`./tools/${t.file}.js`);
      const ret = mod[t.fn](body, { id, tool: t, store: store(id) });
      cleanup = typeof ret === "function" ? ret : null;
    }
  } catch (e) {
    console.error(e);
    body.replaceChildren(h("p", { class: "status err" }, `Couldn't load this tool: ${e.message}`));
  }
}

function syncFav() {
  const on = favs().includes(currentId);
  favBtn.classList.toggle("on", on);
  favBtn.setAttribute("aria-label", on ? "Remove from favourites" : "Add to favourites");
  favBtn.title = on ? "Remove from favourites" : "Add to favourites";
}
favBtn.addEventListener("click", () => {
  const f = favs();
  app.set("favs", f.includes(currentId) ? f.filter((x) => x !== currentId) : [...f, currentId]);
  syncFav();
  renderSide();
  toast(favs().includes(currentId) ? "Added to favourites" : "Removed from favourites");
});
linkBtn.addEventListener("click", () => copy(location.href, "Link copied"));

// ── Router ────────────────────────────────────────────────────────
function route() {
  cleanup?.();
  cleanup = null;
  const path = location.hash.replace(/^#\/?/, "");
  if (!path) renderHome();
  else if (path.startsWith("c/")) renderHome(path.slice(2));
  else renderTool(path);
  markActive();
}
window.addEventListener("hashchange", route);

// ── Command palette ───────────────────────────────────────────────
const pal = document.getElementById("palette");
const pIn = document.getElementById("paletteInput");
const pList = document.getElementById("paletteList");
let sel = 0, results = [];

function score(t, q) {
  if (!q) return 1;
  const name = t.name.toLowerCase();
  if (name.startsWith(q)) return 100;
  if (name.includes(q)) return 60;
  const words = q.split(/\s+/);
  const hay = `${name} ${t.keys} ${t.desc.toLowerCase()}`;
  return words.every((w) => hay.includes(w)) ? 20 + (t.keys.includes(q) ? 10 : 0) : 0;
}
function drawPalette() {
  const q = pIn.value.trim().toLowerCase();
  const rec = recent();
  results = TOOLS.map((t) => [t, score(t, q) + (q ? 0 : rec.includes(t.id) ? 50 - rec.indexOf(t.id) : 0)])
    .filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 12);
  sel = Math.min(sel, Math.max(results.length - 1, 0));
  pList.replaceChildren(...results.map((t, i) =>
    h("li", { role: "option", "aria-selected": i === sel, onmousemove: () => { if (sel !== i) { sel = i; drawPalette(); } }, onclick: () => go(t) },
      h("span", { class: "p-name" }, t.name),
      h("span", { class: "p-cat" }, CATEGORIES.find((c) => c.id === t.cat).short))));
  if (!results.length) pList.append(h("li", { class: "p-empty" }, "No tools found"));
}
function go(t) { pal.close(); location.hash = `#/${t.id}`; }
function openPalette() {
  pIn.value = "";
  sel = 0;
  drawPalette();
  pal.showModal();
  pIn.focus();
}
pIn.addEventListener("input", () => { sel = 0; drawPalette(); });
pIn.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, results.length - 1); drawPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); drawPalette(); }
  else if (e.key === "Enter" && results[sel]) go(results[sel]);
});
pal.addEventListener("click", (e) => { if (e.target === pal) pal.close(); });
document.getElementById("openSearch").addEventListener("click", openPalette);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    pal.open ? pal.close() : openPalette();
  } else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !pal.open) {
    e.preventDefault();
    openPalette();
  }
});

// ── Boot ──────────────────────────────────────────────────────────
renderSide();
route();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
