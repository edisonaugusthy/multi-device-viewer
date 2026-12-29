// Build the product website into dist-site/.
//   node scripts/site/build.mjs
// Renders every page from website/src templates into clean URLs (folder/index.html),
// hashes the CSS and JS, and writes the sitemap, robots.txt, 404 page and redirects
// from the old .html addresses.
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";
import { site, url, abs, locales, defaultLocale } from "../../website/src/config.mjs";
import { translator, plain } from "../../website/src/render/html.mjs";
import { layout } from "../../website/src/render/layout.mjs";
import { homeBody } from "../../website/src/render/home.mjs";
import { parseContent, guideBody, guidesIndexBody, changelogBody, privacy, terms, notFoundBody } from "../../website/src/render/docs.mjs";
import { homeSchema, articleSchema, guidesIndexSchema, pageSchema } from "../../website/src/schema.mjs";
import { requirePrivateArtwork } from "../private-artwork.mjs";

const OUT = "dist-site";
const SRC = "website";
const today = new Date().toISOString().slice(0, 10);

const hash = (content) => createHash("sha256").update(content).digest("hex").slice(0, 10);
const gitDate = (...paths) => {
  try { return execFileSync("git", ["log", "-1", "--format=%cs", "--", ...paths], { encoding: "utf8" }).trim() || today; }
  catch { return today; }
};
async function write(path, content) {
  const file = join(OUT, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

// ── assets ──────────────────────────────────────────────────────────────
await rm(OUT, { recursive: true, force: true });
await cp(join(SRC, "public"), OUT, { recursive: true });
await write("ARTWORK-LICENSE.txt", await readFile("ARTWORK-LICENSE.txt", "utf8"));
await write("LICENSE.txt", await readFile("LICENSE", "utf8"));

const css = (await esbuild.transform(await readFile(join(SRC, "src/styles/site.css"), "utf8"), { loader: "css", minify: true })).code;
const js = (await esbuild.build({ entryPoints: [join(SRC, "src/client/main.js")], bundle: true, minify: true, format: "esm", target: "es2020", write: false })).outputFiles[0].text;
const assets = { css: url(`assets/site-${hash(css)}.css`), js: url(`assets/main-${hash(js)}.js`) };
await write(assets.css.slice(site.base.length), css);
await write(assets.js.slice(site.base.length), js);

// ── data ────────────────────────────────────────────────────────────────
const store = existsSync(join(SRC, "public/data/store.json")) ? JSON.parse(await readFile(join(SRC, "public/data/store.json"), "utf8")) : null;
const english = JSON.parse(await readFile(join(SRC, "i18n/en.json"), "utf8"));
const messages = (locale) => {
  const file = join(SRC, `i18n/${locale.id}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
};

// Frame art and screen geometry come from the extension's own frame catalog.
const frameSource = readFileSync("src/domain/device/device-art-frames.ts", "utf8");
const frameCatalog = JSON.parse(frameSource.slice(frameSource.indexOf("= [") + 2, frameSource.lastIndexOf("]") + 1));
const shown = [
  { key: "phone", id: "apple-iphone-18-pro-2026", name: "iPhone 18 Pro" },
  { key: "tablet", id: "apple-ipad-air-4", name: "iPad Air 4" },
  { key: "laptop", id: "apple-macbook-pro-14-m5-2025", name: "MacBook Pro 14-inch" },
];
for (const { id } of shown) {
  await write(`frames/${id}.webp`, await readFile(await requirePrivateArtwork(`mockups/${id}.webp`)));
}
const percent = (part, whole) => +((part / whole) * 100).toFixed(3);
const devices = Object.fromEntries(shown.map(({ key, id, name }) => {
  const art = frameCatalog.find((f) => f.id === id);
  if (!art) throw new Error(`Missing device frame ${id}`);
  const screen = Object.values(art.viewport)[0];
  const width = art.width * art.renderScale;
  const height = art.height * art.renderScale;
  // A notched Mac leaves its menu bar strip open above the page, and the browser picture fills it.
  const menu = screen.menuBar?.height ?? 0;
  const corner = percent(screen.cornerRadius ?? 0, width);
  const topCorner = menu ? percent(screen.menuBar.cornerRadius ?? 0, width) : corner;
  return [key, {
    key, id, name,
    cssWidth: art.cssViewport.width,
    artWidth: art.width,
    artHeight: art.height,
    ratio: +(width / height).toFixed(5),
    screen: {
      left: percent(screen.left, width), top: percent(screen.top - menu, height),
      width: percent(screen.width, width), height: percent(screen.height + menu, height),
      radius: `${topCorner}cqw ${topCorner}cqw ${corner}cqw ${corner}cqw`,
    },
  }];
}));

const catalogModule = (await esbuild.build({ entryPoints: ["src/domain/device/device-catalog.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const { devices: presets } = await import(`data:text/javascript,${encodeURIComponent(catalogModule)}`);
const groupOf = ({ type, tags }) => type === "phone" ? (tags.includes("ios") ? "ios" : "android") : type === "tv" ? "desktop" : type;
const catalog = presets
  .map((device) => ({ name: device.name.replace(/^Apple (?!Watch)/, ""), ...device.cssViewport, group: groupOf(device) }))
  .sort((a, b) => a.width - b.width || a.height - b.height);
if (catalog.length !== site.deviceCount) throw new Error(`The site says ${site.deviceCount} devices; the catalog has ${catalog.length}.`);

const guides = await Promise.all(
  JSON.parse((await readFile(join(SRC, "content/guides-index.html"), "utf8")).match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]).order
    .map(async (slug) => parseContent(await readFile(join(SRC, `content/guides/${slug}.html`), "utf8"))),
);
const guidesIndex = parseContent(await readFile(join(SRC, "content/guides-index.html"), "utf8"));
const changelog = parseContent(await readFile(join(SRC, "content/changelog.html"), "utf8"));

// ── pages ───────────────────────────────────────────────────────────────
const sitemap = [];
const en = translator(english, english);
const homeAlternates = [
  ...locales.filter((l) => messages(l)).map((l) => ({ hreflang: l.hreflang, href: abs(l.path) })),
  { hreflang: "x-default", href: abs("") },
];
const homeLastmod = gitDate("website/src", "website/i18n");
// Screenshots shown on every homepage, listed in the image sitemap.
const homeImages = () => ["page-phone", "page-tablet", "page-laptop"].map((file) => ({ loc: abs(`screenshots/${file}.webp`) }));

for (const locale of locales) {
  const own = messages(locale);
  if (!own) { console.warn(`Skipping ${locale.id}: no translation file`); continue; }
  const t = translator(own, english);
  const html = layout({
    locale, t, home: true,
    path: locale.path,
    title: plain(t("meta.title")),
    description: plain(t("meta.description")),
    ogTitle: plain(t("meta.ogTitle")),
    ogImageAlt: plain(t("meta.ogImageAlt")),
    alternates: homeAlternates,
    jsonLd: homeSchema({ t, locale, store }),
    body: homeBody({ t, locale, store, devices, catalog }),
  }, assets);
  await write(locale.path + "index.html", html);
  sitemap.push({ path: locale.path, lastmod: homeLastmod, alternates: homeAlternates, images: homeImages() });
}

const englishPage = async (path, { title, description, body, jsonLd, current, ogType, lastmod, robots, file }) => {
  const html = layout({ locale: defaultLocale, t: en, path, title, description, body, jsonLd, current, ogType, robots }, assets);
  await write(file ?? path + "index.html", html);
  if (!robots) sitemap.push({ path, lastmod });
};

await englishPage(privacy.path, { title: privacy.title, description: privacy.description, body: privacy.body(), current: "privacy", lastmod: privacy.updated,
  jsonLd: pageSchema({ path: privacy.path, title: privacy.title, description: privacy.description, name: "Privacy policy", updated: privacy.updated }) });
await englishPage(terms.path, { title: terms.title, description: terms.description, body: terms.body(), lastmod: terms.updated > today ? today : terms.updated,
  jsonLd: pageSchema({ path: terms.path, title: terms.title, description: terms.description, name: "Terms of use", updated: terms.updated }) });
await englishPage("changelog/", { title: changelog.meta.title, description: changelog.meta.description, body: changelogBody(changelog), lastmod: gitDate("website/content/changelog.html"),
  jsonLd: pageSchema({ path: "changelog/", title: changelog.meta.title, description: changelog.meta.description, name: "Changelog" }) });
await englishPage("guides/", { title: guidesIndex.meta.title, description: guidesIndex.meta.description, body: guidesIndexBody(guidesIndex, guides), current: "guides",
  lastmod: gitDate("website/content"), jsonLd: guidesIndexSchema(guidesIndex.meta, guides) });
for (const guide of guides) {
  await englishPage(`guides/${guide.meta.slug}/`, { title: guide.meta.title, description: guide.meta.description, body: guideBody(guide, guides), current: "guides", ogType: "article",
    lastmod: guide.meta.dateModified, jsonLd: articleSchema(guide.meta) });
}
// GitHub Pages serves 404.html for any missing path, so its links are absolute.
await englishPage("404.html", { title: "Page not found | Mobile View", description: "This page has moved or never existed.", body: notFoundBody(), robots: "noindex", file: "404.html" });

// Old .html addresses keep working and pass their signals to the clean URLs.
const redirects = {
  "index.html": "", "privacy.html": "privacy/", "changelog.html": "changelog/",
  ...Object.fromEntries(guides.map((g) => [`guides/${g.meta.slug}.html`, `guides/${g.meta.slug}/`])),
};
for (const [from, to] of Object.entries(redirects)) {
  if (from === "index.html") continue; // the homepage itself is index.html
  await write(from, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${abs(to)}"><meta http-equiv="refresh" content="0; url=${url(to)}"><meta name="robots" content="noindex"></head><body><p>This page moved to <a href="${url(to)}">${abs(to)}</a>.</p></body></html>\n`);
}

// ── sitemap, robots, manifest ───────────────────────────────────────────
// Google ignores <priority> and <changefreq>; <lastmod> is the date the page content last changed.
const xmlText = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
await write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemap.map((entry) => [
  "  <url>",
  `    <loc>${xmlText(abs(entry.path))}</loc>`,
  `    <lastmod>${entry.lastmod}</lastmod>`,
  ...(entry.alternates ?? []).map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${xmlText(a.href)}"/>`),
  ...(entry.images ?? []).map((image) => `    <image:image><image:loc>${xmlText(image.loc)}</image:loc></image:image>`),
  "  </url>",
].join("\n")).join("\n")}
</urlset>
`);
await write("robots.txt", `User-agent: *
Allow: /

# LLM-readable product summary
# ${abs("llms.txt")}

Sitemap: ${abs("sitemap.xml")}
`);
await write("site.webmanifest", JSON.stringify({
  name: site.fullName, short_name: site.name, start_url: url(), scope: url(), display: "browser",
  background_color: "#E3E8E9", theme_color: "#E3E8E9",
  icons: [{ src: url("icons/icon-128.png"), sizes: "128x128", type: "image/png" }],
}, null, 2) + "\n");

// llms.txt: absolute URLs follow the configured origin and base.
const llms = (await readFile(join(SRC, "llms.txt"), "utf8")).replaceAll("{{site}}", abs("").replace(/\/$/, "")).replaceAll("{{store}}", site.storeUrl).replaceAll("{{repo}}", site.repo);
await write("llms.txt", llms);

const pages = (await readdir(OUT, { recursive: true })).filter((f) => f.endsWith(".html")).length;
console.log(`Built ${sitemap.length} indexable pages (${pages} HTML files) into ${OUT}/ with ${locales.filter(messages).length} homepage languages.`);
