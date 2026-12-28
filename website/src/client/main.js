// Mobile View website: language choice, the interactive demos and fresh Chrome Web Store numbers.
import "./analytics.js";

// A language picked from the menu is remembered, so the English homepage stops
// redirecting to the device language (see the <head> script on that page).
document.addEventListener("click", (event) => {
  const choice = event.target.closest?.("[data-lang-choice]");
  if (choice) try { localStorage.setItem("mv-lang", choice.dataset.langChoice === "en" ? "" : choice.dataset.langChoice); } catch {}
  const menu = document.querySelector("[data-menu][open]");
  if (menu && (!menu.contains(event.target) || event.target.closest("a"))) menu.open = false;
});
document.addEventListener("keydown", (event) => {
  const menu = event.key === "Escape" && document.querySelector("[data-menu][open]");
  if (!menu) return;
  menu.open = false;
  menu.querySelector("summary").focus();
});

const each = (selector, run) => document.querySelectorAll(selector).forEach(run);

const screens = [...document.querySelectorAll("[data-scroll]")];
const scrollAll = document.querySelector("[data-scroll-all]");
let lead = null;
let release = 0;

function takeLead(source) {
  if (lead && lead !== source) return false;
  lead = source;
  clearTimeout(release);
  release = setTimeout(() => { lead = null; }, 150);
  return true;
}

function scrollTo(ratio, source) {
  for (const screen of screens) if (screen !== source) screen.scrollTop = ratio * (screen.scrollHeight - screen.clientHeight);
}

for (const screen of screens) {
  screen.addEventListener("scroll", () => {
    if (!takeLead(screen)) return;
    const ratio = screen.scrollTop / Math.max(1, screen.scrollHeight - screen.clientHeight);
    scrollTo(ratio, screen);
    if (scrollAll) scrollAll.value = String(Math.round(ratio * 1000));
  }, { passive: true });
}
scrollAll?.addEventListener("input", () => {
  lead = null;
  takeLead(scrollAll);
  scrollTo(scrollAll.value / 1000);
});

const chart = document.querySelector("[data-chart]");
if (chart) {
  const boxes = [...chart.querySelectorAll("rect[data-name]")];
  const now = chart.querySelector("[data-chart-now]");
  const name = document.querySelector("[data-chart-name]");
  const size = document.querySelector("[data-chart-size]");
  const step = document.querySelector("[data-chart-step]");
  const chips = [...document.querySelectorAll("button[data-group]")];
  const show = (index) => {
    const box = boxes[index];
    for (const key of ["x", "y", "width", "height", "rx", "class"]) now.setAttribute(key, box.getAttribute(key));
    name.textContent = box.dataset.name;
    size.textContent = `${box.getAttribute("width")} × ${box.getAttribute("height")}`;
    step.value = String(index);
    step.setAttribute("aria-valuetext", `${name.textContent}, ${size.textContent}`);
    for (const chip of chips) chip.setAttribute("aria-pressed", String(chip.dataset.group === box.dataset.group));
  };
  step.addEventListener("input", () => show(Number(step.value)));
  for (const chip of chips) {
    chip.addEventListener("click", () => {
      const group = boxes.filter((box) => box.dataset.group === chip.dataset.group);
      show(boxes.indexOf(group[Math.floor(group.length / 2)]));
    });
  }
}

each("[data-wipe]", (wipe) => {
  const range = wipe.querySelector("[data-wipe-range]");
  range.addEventListener("input", () => wipe.style.setProperty("--wipe", `${range.value}%`));
});

const fixPrompt = "The timetable is wider than the phone. On iPhone 18 Pro (402 px) the page scrolls sideways by 14 px because of .timetable { min-width: 392px } in styles/home.css. Make the page fit without sideways scrolling, and keep the 820 px and 1512 px layouts as they are.";
each("[data-copy-prompt]", (button) => {
  button.addEventListener("click", () => {
    navigator.clipboard?.writeText(fixPrompt)
      .then(() => { button.querySelector("span").textContent = button.dataset.copied; })
      .catch(() => {});
  });
});

// Store numbers are rendered at build time; refresh them from the latest
// data/store.json so a cached page still shows today's rating.
const live = document.querySelectorAll("[data-store]");
if (live.length) {
  const lang = document.documentElement.lang || "en";
  fetch(new URL("../data/store.json", import.meta.url), { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .then((store) => {
      if (!store || !Number.isFinite(store.rating)) return;
      const format = {
        rating: (v) => new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v),
        ratingCount: (v) => new Intl.NumberFormat(lang).format(v),
        users: (v) => new Intl.NumberFormat(lang).format(v),
      };
      for (const node of live) {
        const key = node.dataset.store;
        if (Number.isFinite(store[key])) node.textContent = format[key](store[key]);
      }
    })
    .catch(() => {});
}
