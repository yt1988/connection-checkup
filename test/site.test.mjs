// The built pages keep the 1ms.dog tool contract (1ms-shell docs/tool-contract.md) and draw every slot up front.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { LANGS, FRAME_SRC } from "../scripts/build.mjs";
import { TOOLS, SECTIONS, nameOf } from "../src/tools.mjs";

const page = slug => readFile(new URL(`../public/${slug ? slug + "/" : ""}index.html`, import.meta.url), "utf8");

test("every language page keeps the shell contract", async () => {
  for (const [lang, slug] of LANGS) {
    const h = await page(slug);
    assert.match(h, new RegExp(`<html lang="${lang}"`), lang);
    assert.match(h, /<head>\r?\n<meta charset="utf-8">\r?\n<script>/, lang + ": charset first, then the pre-paint script");
    assert.match(h, /id="helpBtn"[^>]*aria-haspopup="dialog"/, lang + ": help button");
    assert.match(h, /<div class="scrim" id="help" hidden>/, lang + ": help dialog hidden by default");
    assert.match(h, /class="logo-light" src="\/assets\/logo-light.svg" width="90" height="36"[^>]*loading="lazy"/);
    assert.ok(!/\{\{[\w:]+\}\}/.test(h), lang + ": unfilled placeholder");
    assert.ok(h.length < 60000, lang + ": page is " + h.length + " bytes");
    assert.equal((h.match(/<script>/g) || []).length, 1, lang + ": the only inline script is the pre-paint one");
    assert.equal((h.match(/<div data-ms-more><\/div>/g) || []).length, 1, lang + ": one place for the shell's tool list");
    assert.ok(h.indexOf("data-ms-more") < h.indexOf('class="scrim"'), lang + ": tool list before the dialogs");
    const order = ["id=\"lang\"", "id=\"helpBtn\"", "class=\"icon-btn gh\"", "id=\"theme\""].map(s => h.indexOf(s));
    assert.deepEqual([...order].sort((a, b) => a - b), order, lang + ": header button order");
    assert.match(h, /<link rel="canonical" href="https:\/\/check\.1ms\.dog\//, lang + ": canonical");
    assert.match(h, /hreflang="x-default"/, lang);
    assert.match(h, /"@type":"FAQPage"/, lang + ": FAQ structured data");
    assert.match(h, /<meta property="og:image" content="https:\/\/check\.1ms\.dog\/og\/[a-z-]+\.png">/, lang);
    assert.ok(!/manifest|serviceWorker/.test(h), lang + ": no manifest or service worker of our own");
    assert.ok(!/id="shareDlg"/.test(h), lang + ": no share dialog of its own");
    // each tool's name in this page, as tools.mjs gives it (the bar's wording, except the home page's)
    for (const id of TOOLS) assert.ok(h.includes(`<span class="t-name">${nameOf(id, lang).replace(/&/g, "&amp;")}</span>`), `${lang}: ${id}'s name`);
  }
});

test("every slot of the report is drawn before anything runs", async () => {
  const h = await page("");
  for (const id of TOOLS) assert.match(h, new RegExp(`<article class="tool card" data-tool="${id}" data-st="wait" data-open="0"`), id + ": collapsed by default");
  assert.match(h, /<section class="tools card" id="tools" data-open="0" hidden>/, "the test log starts collapsed");
  for (const id of TOOLS) assert.match(h, new RegExp(`<li data-tool="${id}" data-st="wait">`), id + " chip");
  for (const s of SECTIONS) for (const p of ["sg", "sh", "ss", "sf", "sl"]) assert.match(h, new RegExp(`id="${p}-${s.id}"`), `${p}-${s.id}`);
  for (const id of ["vGrade", "vHead", "vSub", "vMiss", "kIpqs", "kUnlock", "kDown", "finds", "progTxt", "go", "shareBtn"]) assert.match(h, new RegExp(`id="${id}"`), id);
  assert.match(h, /<section class="hero card" id="hero" data-st="idle">/);
});

test("the CSP frames the tools' hosts and nothing frames this page", async () => {
  const hd = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  assert.ok(hd.includes("frame-src 'self' " + FRAME_SRC), FRAME_SRC);
  assert.ok(hd.includes("frame-ancestors 'none'"));
  assert.ok(hd.includes(`/assets/share/*
  ! Cache-Control
  Cache-Control: public, max-age=0, must-revalidate`), "the share dialog revalidates");
});

test("shared reports are not indexed, the pages are", async () => {
  const r = await readFile(new URL("../public/robots.txt", import.meta.url), "utf8");
  assert.match(r, /Disallow: \/r\//); assert.match(r, /Disallow: \/zh-cn\/r\//); assert.match(r, /Sitemap: https:\/\/check\.1ms\.dog\/sitemap\.xml/);
});

test("no served script uses regex lookbehind (Safari before 16.4 can't parse it)", async () => {
  const root = new URL("../public/", import.meta.url);
  const files = (await readdir(root, { recursive: true })).filter(f => /\.m?js$/.test(f));
  assert.ok(files.length > 3, "found the scripts");
  for (const f of files) assert.doesNotMatch(await readFile(new URL(f.replace(/\\/g, "/"), root), "utf8"), /\(\?<[=!]/, f);
});

test("every SVG the page draws at runtime names its namespace (Dark Reader reloads an <svg> as a data: URL)", async () => {
  // outerHTML cannot carry the namespace, so an icon built in JS and serialized that way fails to decode unless the
  // markup itself says xmlns. The page's own <svg> marks are HTML and get it from the shell's rewriter; scripts don't.
  const root = new URL("../public/assets/", import.meta.url);
  const files = (await readdir(root)).filter(f => /^app\..*\.js$/.test(f));
  assert.ok(files.length, "the page script");
  for (const f of files) {
    const js = await readFile(new URL(f, root), "utf8");
    const tags = js.match(/<svg\b[^>]*>/g) || [];
    for (const tag of tags) assert.ok(tag.includes('xmlns="http://www.w3.org/2000/svg"'), f + ": " + tag.slice(0, 80));
  }
});

test("every slot still fills on a browser without replaceChildren (iOS 13, old Android WebView)", async () => {
  const { replaceKids } = await import("../src/dom.mjs");
  // an element as those browsers give it: no replaceChildren, textContent clears the children
  const oldEl = () => {
    const e = { kids: ["old"], _t: "old", appendChild(n) { this.kids.push(n); } };
    Object.defineProperty(e, "textContent", { get() { return this._t; }, set(v) { this._t = v; this.kids = []; } });
    return e;
  };
  const a = oldEl();
  replaceKids(a, "new", "nodes");
  assert.equal(a.textContent, "");
  assert.deepEqual(a.kids, ["new", "nodes"]);
  const b = oldEl();
  replaceKids(b);
  assert.deepEqual(b.kids, [], "no nodes clears the slot");
  const modern = { calls: [], replaceChildren(...n) { this.calls.push(n); } };
  replaceKids(modern, "new");
  assert.deepEqual(modern.calls, [["new"]], "replaceChildren when the browser has it");
  // the page goes through the helper, so no call site can reintroduce the old-browser throw
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.doesNotMatch(app, /\.replaceChildren\s*\(/, "app.js calls replaceKids()");
});

test("the root's language redirect keeps the path, so an English shared report opens in the visitor's language", async () => {
  const h = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(h, /location\.replace\(P\[l\]\+location\.pathname\.slice\(1\)\+location\.search\+location\.hash\)/);
});

test("the page's own scripts are ES2019: no ?., ??, or ||= &&= ??= (Safari before 13.1 and Chrome before 80 can't parse them)", async () => {
  const root = new URL("../public/", import.meta.url);
  const files = (await readdir(new URL("assets/", root))).filter(f => /^(app|l)\..*\.js$/.test(f)).map(f => "assets/" + f);
  assert.ok(files.length >= 11, "the page script and 10 string files");
  const html = await readFile(new URL("index.html", root), "utf8");
  for (const [f, s] of [...await Promise.all(files.map(async f => [f, await readFile(new URL(f, root), "utf8")])), ["index.html (inline)", (html.match(/<script>([\s\S]*?)<\/script>/g) || []).join("")]])
    assert.doesNotMatch(s, /\?\.(?!\d)|\?\?|(\|\||&&)=/, f);
});

test("the copied share dialog is ES2019 too (1ms-shell share v9 and later)", async () => {
  const dir = new URL("../public/assets/share/", import.meta.url);
  for (const f of (await readdir(dir)).filter(f => f.endsWith(".js"))) assert.doesNotMatch(await readFile(new URL(f, dir), "utf8"), /\?\.(?!\d)|\?\?|(\|\||&&)=/, f);
});

test("the page answers the shell's report dialog with this run (window.msReport)", async () => {
  const h = await page("");
  const src = (h.match(/<script src="\/assets\/(app\.[0-9a-f]+\.js)"/) || [])[1];
  assert.ok(src, "the page script");
  const js = await readFile(new URL("../public/assets/" + src, import.meta.url), "utf8");
  assert.match(js, /window\.msReport\s*=/, "window.msReport is defined");
  // msReport(...) → { summary, data, picks }; the minifier's identifier can start with $, so \w alone is not enough
  assert.match(js, /summary:\s*[\w$]+\(/, "and returns a summary");
});

test("every string the report dialog uses is shipped to the browser", async () => {
  const h = await page("");
  const sName = (h.match(/<script src="\/assets\/(l\.[a-z-]+\.[0-9a-f]+\.js)"/) || [])[1];
  assert.ok(sName, "the strings file");
  const js = await readFile(new URL("../public/assets/" + sName, import.meta.url), "utf8");
  const L = JSON.parse(js.replace(/^window\.L1MS=/, "").replace(/;\s*$/, ""));
  // the sentence, the picks and the verdict: every key src/msreport.mjs reaches for (og_sub left BUILD_ONLY for this)
  const keys = ["app_name", "og_sub", "tools_sum", "partial", "k_unlock", "k_down", "v_none",
    "v_ap", "v_a", "v_b", "v_c", "v_d", "v_f"];
  for (const s of SECTIONS) keys.push("sec_" + s.id);
  for (const k of keys) assert.ok(k in L, k + " is not in " + sName);
});
