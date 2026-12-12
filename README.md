# tools.anuragb.dev

64 debugging tools in one static site, for anyone who has to work out what went wrong: developers, QA, support, design, product. Everything runs in the browser tab: nothing is uploaded, there's no backend, and it works offline after the first visit.

**Live:** https://tools.anuragb.dev

## What's in it

| Category | Tools |
|---|---|
| Logs & Debugging | Log Viewer, Error Summary, HAR Viewer, JSON Lines Viewer, Filter Lines (grep), Stack Trace Formatter, Escape / Unescape, Invisible Character Finder |
| Report & Share | Bug Report Builder, Hide Sensitive Data, My Device Info, QR Code, Keyboard Tester |
| Images & Design | Mark Up Screenshot, Image Compare, Resize & Compress Image, Contrast Checker, Color Converter |
| JSON & Data | JSON Formatter, JSON Query, JSON Diff, JSON → Types (TS / Kotlin / Java / Go), JSON ↔ YAML, CSV ↔ JSON, JSON Stringify / Parse |
| Text | Word & Character Counter, Multi-Text Diff, Text Diff, Case Converter, Line Tools, List Formatter, Find & Replace, Extract Data, Slugify, Markdown Preview |
| Encode & Decode | Base64 Text, Base64 ↔ File, URL Encode / Decode, JWT Decoder, Hash Generator, HTML Entities, Unicode Inspector, Text ↔ Hex / Binary, Gzip / Deflate |
| Convert & Format | Timestamp Converter, Time Difference, Time Zone Converter, Number Base, SQL Formatter, XML Formatter, Data Size Converter, cURL Converter |
| Generate & Test Data | UUID Generator, Test Data Generator, Password & Random String, Boundary String Generator, Luhn / Test Card Numbers, Lorem Ipsum |
| Web & Reference | Regex Tester, URL & Query Parser, HTTP Status Codes, Cron Explainer, User-Agent Parser, Chmod Calculator |

Search with <kbd>⌘K</kbd> or <kbd>/</kbd>. Star tools to pin them to the sidebar. Every tool has its own link (`/#/jwt`, `/#/log-viewer`, …) and remembers your last input in `localStorage`.

## Run locally

No build step. Any static server works:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(ES modules don't load from `file://`, so opening `index.html` directly won't work.)

## Layout

```
index.html            shell: sidebar, top bar, ⌘K palette
css/app.css           all styles, light + dark
js/app.js             hash router, sidebar, palette, favourites, theme
js/registry.js        list of tools (id, category, module, keywords)
js/ui.js              DOM helpers + transform(): input → options → output
js/tools/*.js         tools, grouped by category; each export renders one tool
js/vendor/js-yaml.mjs js-yaml 4.x (MIT), the only dependency
sw.js                 offline cache — bump CACHE when shipping changes
```

### Adding a tool

1. Add an entry to `TOOLS` in `js/registry.js`.
2. Export a function `(el, ctx) => void` from the matching file in `js/tools/`. For input → output tools, `transform(el, ctx, { options, run })` from `ui.js` gives you panes, copy/download, file drop and persistence for free.
3. Add the file to `CORE` in `sw.js` if it's new, and bump `CACHE`.

## Deploy

GitHub Pages serves `main` from the repo root. The `CNAME` file sets the custom domain; DNS needs a `CNAME` record `tools → anuragbhardwaj13.github.io`.
