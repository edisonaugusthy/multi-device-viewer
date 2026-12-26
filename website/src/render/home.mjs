import { site, url } from "../config.mjs";
import { esc, icons, dateLabel, number } from "./html.mjs";

/** Pick the strongest real reviews: five stars, a few sentences, never the publisher's own. */
export function pickReviews(store, limit = 3) {
  return (store?.reviews ?? [])
    .filter((r) => r.rating === 5 && r.text && r.text.length >= 20 && r.text.length <= 240 && r.author !== site.author)
    .sort((a, b) => b.helpful - a.helpful || b.text.length - a.text.length || (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, limit);
}

const screenshot = (name) => url(`screenshots/${name}.webp`);

const pageImage = (name, { alt = "", top, lazy = true } = {}) => {
  const [width, height] = { phone: [683, 3975], "phone-design": [643, 3760], tablet: [984, 2152], laptop: [1600, 2535] }[name];
  return `<img class="page${top === undefined ? "" : " page-still"}" src="${screenshot(`page-${name}`)}" width="${width}" height="${height}" alt="${alt}"${top === undefined ? "" : ` style="--top:${top}%"`}${lazy ? ' loading="lazy"' : ""} decoding="async">`;
};

const tape = (device, color) => `<span class="tape tape-${color}"><span>${esc(device.name)}</span><span>${device.cssWidth}</span></span>`;

function deviceFrame(device, { className = "", screen, color, extra = "", lazy = true, scroll }) {
  const { screen: s } = device;
  const attributes = scroll ? ` data-scroll tabindex="0" role="region" aria-label="${scroll}"` : "";
  return `<div class="device device-${device.key}${className ? ` ${className}` : ""}" style="--ratio:${device.ratio};--sl:${s.left}%;--st:${s.top}%;--sw:${s.width}%;--sh:${s.height}%;--sr:${s.radius}cqw">
        <div class="device-screen"><div class="device-page"${attributes}>${screen}</div><img class="device-ui" src="${screenshot(`browser-${device.key}`)}" alt=""${lazy ? ' loading="lazy"' : ""} decoding="async"></div>
        <img class="device-art" src="${url(`frames/${device.id}.webp`)}" width="${device.artWidth}" height="${device.artHeight}" alt=""${lazy ? ' loading="lazy"' : ""} decoding="async">
        ${color ? tape(device, color) : ""}${extra}
      </div>`;
}

const chartColors = { ios: "yellow", android: "yellow", tablet: "pink", laptop: "blue", desktop: "blue", custom: "green", watch: "green" };
const chartRadius = { ios: 48, android: 48, watch: 60 };

function chart(catalog, first) {
  const box = ({ width, height, group }) => `x="${1280 - width / 2}" y="${1920 - height}" width="${width}" height="${height}" rx="${chartRadius[group] ?? 22}" class="c-${chartColors[group]}"`;
  return `<svg class="chart-svg" viewBox="-6 -6 2572 1932" aria-hidden="true" data-chart>
        ${catalog.map((d) => `<rect ${box(d)} data-name="${esc(d.name)}" data-group="${d.group}"/>`).join("")}
        <g class="chart-now"><rect ${box(catalog[first])} data-chart-now/></g>
      </svg>`;
}

const code = [
  [".departures {"], ["padding: 32px 24px;"], ["}"], [""],
  [".timetable {"], ["width: 100%;", true], ["border-collapse: collapse;"], ["}"], [""],
  [".timetable td {"], ["padding: 14px 0;"], ["border-top: 1px solid #dfe5e6;"], ["}"],
];

const codeLine = ([text, saved], index) => {
  const [property, value] = text.split(": ");
  const body = value ? `  <i>${property}</i>: ${value}` : text.endsWith("{") ? `<b>${text}</b>` : text;
  return `<span class="line${saved ? " line-saved" : ""}"><span class="line-no">${index + 41}</span><span>${body}</span></span>`;
};

export function homeBody({ t, locale, store, devices, catalog }) {
  const lang = locale.lang;
  const { phone, tablet, laptop } = devices;
  const hasRating = Number.isFinite(store?.rating);
  const rating = hasRating ? number(store.rating, lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "";
  const ratingText = t("reviews.stars", { rating: { raw: `<span data-store="rating">${rating}</span>` } });
  const [firstReview, ...otherReviews] = pickReviews(store);
  const stop = { ja: "。", zh_CN: "。", zh_TW: "。", hi: "।", bn: "।", am: "።", th: "" }[locale.id] ?? ".";
  const deviceCount = number(site.deviceCount, lang);
  const faqGuides = locale.id === "en" ? {
    2: ["guides/test-localhost-on-mobile/", "How to test localhost on mobile"],
    3: ["guides/mobile-view-device-emulator/", "How to view the mobile version of a website in Chrome"],
  } : {};

  const live = (device, color) => {
    const label = t("demo.frameTitle", { device: device.name });
    return deviceFrame(device, { color, scroll: label, lazy: false, screen: pageImage(device.key, { alt: label, lazy: false }) });
  };

  const first = catalog.findIndex((d) => d.name === phone.name);
  const groups = [
    ["ios", "iPhone"], ["android", t("tour.groupAndroid")], ["tablet", t("tour.groupTablets")], ["laptop", t("tour.groupLaptops")],
    ["desktop", t("tour.groupDesktops")], ["custom", t("tour.groupCustom")], ["watch", t("tour.groupWatches")],
  ].map(([id, label]) => `<button class="chip" type="button" data-group="${id}" aria-pressed="${id === catalog[first].group}">${label} <span>${number(catalog.filter((d) => d.group === id).length, lang)}</span></button>`);

  const review = (r, className = "") => `<figure class="review${className}">
          <blockquote lang="en" dir="ltr">${esc(r.text)}</blockquote>
          <figcaption><strong>${esc(r.author)}</strong><span>${esc(dateLabel(r.date, lang, { year: "numeric", month: "long" }))}</span></figcaption>
        </figure>`;

  return `
<section class="hero" aria-labelledby="hero-title">
  <div class="wrap hero-grid">
    <div class="hero-copy">
      <h1 id="hero-title">${t("hero.title")}</h1>
      <p class="hero-lede">${t("hero.lede")}</p>
      <div class="actions">
        <a class="btn btn-ink" href="${site.storeUrl}">${icons.download()}<span>${t("hero.install")}</span></a>
        ${hasRating ? `<a class="link" href="#reviews">${ratingText}</a>` : ""}
      </div>
    </div>
    <div class="hero-devices">
      ${live(phone, "yellow")}
      ${live(tablet, "pink")}
      ${live(laptop, "blue")}
    </div>
  </div>
  <div class="scroll-all"><div class="glass">${icons.link()}<label for="scroll-all">${t("hero.scrollAll")}</label><input class="range" id="scroll-all" type="range" min="0" max="1000" value="0" autocomplete="off" data-scroll-all></div></div>
</section>

<section id="tour" class="band-ink" aria-labelledby="tour-all">
  <div class="wrap band chart-grid">
    <div class="stack">
      <h2 id="tour-all" class="display">${t("tour.allTitle")}</h2>
      <p class="text">${t("tour.workspaceText", { count: deviceCount })}</p>
      <div class="chips">${groups.join("")}</div>
    </div>
    <div>
      ${chart(catalog, first)}
      <div class="chart-foot">
        <p aria-live="polite" dir="ltr"><strong data-chart-name>${esc(catalog[first].name)}</strong> <span data-chart-size>${catalog[first].width} × ${catalog[first].height}</span></p>
        <input class="range" type="range" min="0" max="${catalog.length - 1}" value="${first}" autocomplete="off" aria-label="${t("tour.stepDevices")}" data-chart-step>
      </div>
    </div>
  </div>
</section>

<section class="band-pink" aria-labelledby="tour-fix">
  <div class="wrap fix-grid">
    <div class="stack fix-copy">
      <h2 id="tour-fix" class="display">${t("tour.fixTitle")}</h2>
      <p class="text">${t("tour.fixCheck")} ${t("tour.fixText")}</p>
      <div class="glass problem">
        <div><h3>${t("tour.bugTitle")}</h3><p>${t("tour.bugText")}</p></div>
        <ul class="fits"><li class="fits-not"><span dir="ltr">402 +14 px</span></li><li><span>820</span> ${t("tour.fits")}</li><li><span>1512</span> ${t("tour.fits")}</li></ul>
        <code dir="ltr">.timetable { min-width: 392px }</code>
        <button class="btn btn-ink" type="button" data-copy-prompt data-copied="${t("tour.copied")}">${icons.copy()}<span aria-live="polite">${t("tour.copyPrompt")}</span></button>
      </div>
    </div>
    <div class="fix-devices" aria-hidden="true">
      ${deviceFrame(phone, { color: "yellow", screen: `${pageImage("phone", { top: -21.6 })}<span class="overflow-mark"></span><span class="overflow-label">+14 px</span>` })}
      ${deviceFrame(tablet, { color: "white", screen: pageImage("tablet", { top: -29.5 }) })}
    </div>
  </div>
</section>

<section class="band-blue" aria-labelledby="tour-design">
  <div class="wrap band design-grid">
    <div class="stack">
      <h2 id="tour-design" class="display">${t("tour.designTitle")}</h2>
      <p class="text">${t("tour.designText")}</p>
    </div>
    <div class="wipe" data-wipe>
      ${deviceFrame(phone, {
        screen: `${pageImage("phone", { alt: t("tour.yourPage") })}<div class="wipe-design">${pageImage("phone-design", { alt: t("tour.design") })}</div><span class="wipe-line"></span>`,
        extra: [17.5, 38.5, 83].map((top, i) => `<span class="mark" style="top:${top}%" aria-hidden="true">${i + 1}</span>`).join(""),
      })}
      <div class="wipe-control" dir="ltr"><span dir="auto">${t("tour.yourPage")}</span><input class="range" type="range" min="0" max="100" value="50" autocomplete="off" aria-label="${t("tour.designTitle")}" data-wipe-range><span dir="auto">${t("tour.design")}</span></div>
    </div>
    <ol class="differences">
      ${[1, 2, 3].map((n) => `<li><span class="number" aria-hidden="true">${n}</span><div><h3>${t(`tour.diff${n}`)}</h3><p>${t(`tour.diff${n}Text`)}</p></div></li>`).join("\n      ")}
    </ol>
  </div>
</section>

<section class="band-yellow" aria-labelledby="tour-save">
  <div class="wrap band-top">
    <div class="two two-end"><h2 id="tour-save" class="display">${t("tour.saveTitle")}</h2><p class="text">${t("tour.saveText")}</p></div>
    <div class="editor" dir="ltr" aria-hidden="true">
      <div class="editor-window"><div class="editor-bar"><strong>home.css</strong><span>styles</span></div><pre>${code.map(codeLine).join("")}</pre></div>
      ${deviceFrame(phone, { color: "white", screen: pageImage("phone-design", { top: -14 }) })}
    </div>
  </div>
</section>

<section id="reviews" class="band-stage" aria-labelledby="reviews-title">
  <div class="wrap band reviews">
    <div class="two two-end">
      <h2 id="reviews-title" class="display">${t("reviews.title")}</h2>
      <p class="text">${hasRating ? `${ratingText} · ${t("reviews.summary", {
        count: { raw: `<span data-store="ratingCount">${number(store.ratingCount, lang)}</span>` },
        users: { raw: `<span data-store="users">${number(store.users ?? 0, lang)}</span>` },
      })} · ` : ""}<a class="link" href="${site.reviewsUrl}">${t("reviews.readAll")}</a></p>
    </div>
    ${firstReview ? `<div class="two">
      ${review(firstReview, " review-large")}
      <div class="review-rest">${otherReviews.map((r) => review(r)).join("")}</div>
    </div>` : `<p class="text">${t("reviews.empty")}</p>`}
  </div>
</section>

<section class="band-green" aria-labelledby="privacy-title">
  <div class="wrap band">
    <h2 id="privacy-title" class="display privacy-lines"><span>${t("privacy.title")}</span><span>${t("privacy.item1")}${stop} ${t("privacy.item2")}${stop}</span><span>${t("privacy.item3")}${stop}</span></h2>
    <p class="text privacy-links"><a class="link" href="${site.repo}">${t("footer.source")}</a><a class="link" href="${url("privacy/")}">${t("privacy.link")}</a></p>
  </div>
</section>

<section id="faq" class="band-surface" aria-labelledby="faq-title">
  <div class="wrap band faq-grid">
    <h2 id="faq-title" class="display">${t("faq.title")}</h2>
    <div class="faq-list">
      ${[1, 2, 3, 4, 5].map((n) => {
        const guide = faqGuides[n];
        const link = guide ? ` <a href="${url(guide[0])}">${esc(guide[1])}</a>.` : "";
        return `<details${n === 1 ? " open" : ""}><summary><span>${t(`faq.q${n}`)}</span>${icons.plus()}</summary><p>${t(`faq.a${n}`)}${link}</p></details>`;
      }).join("\n      ")}
    </div>
  </div>
</section>

<section class="closing" aria-labelledby="cta-title">
  <div class="wrap closing-grid">
    <div class="stack closing-copy">
      <h2 id="cta-title" class="display">${t("cta.title")}</h2>
      <p class="text">${t("cta.text")}</p>
      <div class="actions">
        <a class="btn btn-ink" href="${site.storeUrl}">${icons.download()}<span>${t("cta.install")}</span></a>
        <a class="btn btn-glass" href="${site.reviewsUrl}">${t("cta.review")}</a>
      </div>
    </div>
    <div class="closing-devices" aria-hidden="true">
      ${deviceFrame(laptop, { screen: pageImage("laptop") })}
      ${deviceFrame(phone, { screen: pageImage("phone") })}
    </div>
  </div>
</section>`;
}
