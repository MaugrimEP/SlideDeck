/**
 * Colour palette of the visual editor, as in Google Slides: the colours of the theme, the
 * colours used most in the presentation, the last colours chosen, and a button that opens the
 * system colour picker for any other colour.
 *
 * A colour of the theme is written as its token (`blue`), any other as `#rrggbb`.
 */

import { t } from "./i18n.js";

const RECENT_KEY = "slidedeck.colors.recent";
/** Colours shown in the rows of frequent and recent colours. */
const ROW = 8;

/** The last custom colours chosen, most recent first. */
export function recentColors() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter(isHex).slice(0, ROW) : [];
  } catch {
    return [];
  }
}

/** Puts a custom colour at the head of the recent colours (a token of the theme is ignored). */
export function rememberColor(value) {
  if (!isHex(value)) return;
  const list = [value.toLowerCase(), ...recentColors().filter((colour) => colour !== value.toLowerCase())];
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, ROW)));
  } catch {
    // Private browsing: the recent colours last as long as the page.
  }
}

export const isHex = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/**
 * The custom colours used most in the scenes given (slides and layers), most used first: the
 * colours of the elements and those of the words in their texts and table cells.
 */
export function usedColors(scenes) {
  const count = new Map();
  const add = (value) => isHex(value) && count.set(value.toLowerCase(), (count.get(value.toLowerCase()) ?? 0) + 1);
  const words = (html) => String(html ?? "").replace(/color:\s*(#[0-9a-f]{6})/gi, (_, colour) => add(colour));
  for (const scene of scenes) {
    for (const element of scene?.elements ?? []) {
      for (const key of ["fill", "stroke", "color"]) add(element[key]);
      words(element.html);
      (element.items ?? []).forEach(words);
      (element.cells ?? []).flat().forEach(words);
    }
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, ROW)
    .map(([colour]) => colour);
}

/**
 * HTML of a palette. `attrs(value)` gives the attributes of the button that applies a colour
 * (`data-color="…"` in the toolbar, `data-set="fill" data-value="…"` in the panel), `custom`
 * names the colour field. `tokens` are the colours of the theme (`none` draws a crossed circle).
 */
export function palette({ tokens, value, attrs, custom, used = [], title = (token) => token }) {
  const swatch = (colour, label) => {
    const on = (value ?? "none").toLowerCase() === colour.toLowerCase() ? " on" : "";
    const background = colour === "none" ? "transparent" : isHex(colour) ? colour : `var(--${colour})`;
    return `<button class="ed-swatch${colour === "none" ? " none" : ""}${on}" ${attrs(colour)} title="${label}" style="--swatch: ${background}"></button>`;
  };
  const row = (heading, list) => (list.length ? `<div class="ed-swatch-head">${heading}</div><div class="ed-swatches">${list.map((colour) => swatch(colour, colour)).join("")}</div>` : "");
  const recent = recentColors();
  // A custom colour in use that no row shows still appears, chosen, among the recent ones.
  const shown = new Set([...tokens, ...used, ...recent].map((colour) => colour.toLowerCase()));
  const extra = isHex(value) && !shown.has(value.toLowerCase()) ? [value] : [];
  const picker = `<label class="ed-swatch ed-custom" title="${t("ed.colorCustom")}">+<input type="color" data-custom="${custom}" value="${isHex(value) ? value : "#1f3a5f"}" /></label>`;
  return `<div class="ed-palette">
    <div class="ed-swatch-head">${t("ed.colorTheme")}</div>
    <div class="ed-swatches">${tokens.map((token) => swatch(token, title(token))).join("")}</div>
    ${row(t("ed.colorUsed"), used)}
    <div class="ed-swatch-head">${t("ed.colorRecent")}</div>
    <div class="ed-swatches">${[...extra, ...recent].map((colour) => swatch(colour, colour)).join("")}${picker}</div>
  </div>`;
}
