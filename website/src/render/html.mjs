import { url } from "../config.mjs";
// Small helpers shared by every page template.
export const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Fill {name} placeholders. Values are escaped unless passed as { raw }. */
export const fill = (text, vars = {}) => esc(text).replace(/\{(\w+)\}/g, (match, key) => {
  if (!(key in vars)) return match;
  const value = vars[key];
  return value && typeof value === "object" && "raw" in value ? value.raw : esc(value);
});

/** Translator for one locale with English fallback for any missing key. */
export function translator(messages, fallback) {
  const lookup = (source, key) => key.split(".").reduce((node, part) => node?.[part], source);
  return (key, vars) => fill(lookup(messages, key) ?? lookup(fallback, key) ?? key, vars);
}

export const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Display the raster export; editable logo paths stay in private storage. */
export const logo = (size = 32) => `<img src="${url("icons/icon-128.png")}" width="${size}" height="${size}" alt="" aria-hidden="true">`;

const stroke = (size, paths, width = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const icons = {
  download: (s = 20) => stroke(s, '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  link: (s = 20) => stroke(s, '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  copy: (s = 18) => stroke(s, '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>'),
  menu: (s = 24) => stroke(s, '<path d="M4 8h16M4 16h16"/>'),
  plus: (s = 22) => stroke(s, '<path d="M12 5v14M5 12h14"/>'),
  globe: (s = 18) => stroke(s, '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
};

export const dateLabel = (iso, lang, options = { year: "numeric", month: "long", day: "numeric" }) =>
  iso ? new Intl.DateTimeFormat(lang, { ...options, timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z")) : "";

export const number = (value, lang, options) => new Intl.NumberFormat(lang, options).format(value);
