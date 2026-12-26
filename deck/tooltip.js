/**
 * Symbols that explain themselves on hover: the tooltip gives the space a variable lives in
 * and a short description. A presentation links `/deck/tooltip.css` in its index.html and
 * gives its own dictionary once, at the top level of its helpers.js:
 *
 *   import { defineVariables } from "deck/tooltip.js";
 *   export { v, vt } from "deck/tooltip.js";
 *
 *   defineVariables({
 *     h: { sym: "h_v", dim: "\\mathbb{R}^{d}", desc: "Hidden state of node v" },
 *   });
 *
 * The tooltip shows `sym ∈ dim` above `desc`, or `math` instead when an entry gives it.
 * A click on a symbol keeps its tooltip open, and several can stay open together. A second
 * click on the symbol closes its own, a click elsewhere or another slide closes them all.
 * Any other element (a cell, an SVG group) becomes hoverable with a `data-v="key"` attribute.
 */
import { tex } from "./components.js";

const WIDTH = 1920;
const HEIGHT = 1080;
const MARGIN = 24; // kept free along the edges of the stage
const GAP = 16; // between the symbol and the tooltip

let variables = {};
let pinnable = true;
let installed = null; // the stage, once it is listened to
let hovered = null; // symbol under the pointer whose tooltip is not pinned
const tips = new Map(); // symbol → its open tooltip

/**
 * Sets the dictionary, replacing an earlier one, so that a live update shows the new texts.
 * - `pin`: a click on a symbol keeps its tooltip open, next to those already open
 *   (true by default).
 * - `opacity`: background of the tooltip, from 0 (transparent) to 1 (opaque). The text stays
 *   fully opaque.
 */
export function defineVariables(entries, { pin = true, opacity = 0.92 } = {}) {
  variables = entries;
  pinnable = pin;
  install();
  installed?.style.setProperty("--tip-opacity", `${opacity * 100}%`);
  if (!pin) closeAll();
}

/** Hoverable variable for HTML text, showing its symbol or the given LaTeX. */
export function v(key, latex) {
  return `<span class="var-dim" data-v="${key}">${tex(latex ?? variables[key]?.sym ?? key)}</span>`;
}

/** Hoverable variable inside a larger formula: LaTeX to insert in the argument of `tex()`. */
export function vt(latex, key) {
  return `\\htmlData{v=${key}}{\\htmlClass{var-dim}{${latex}}}`;
}

/** Listens to the symbols of the stage, once. */
function install() {
  const stage = document.querySelector(".stage");
  if (installed || !stage) return;
  installed = stage;

  const hoverable = (node) => node?.closest?.("[data-v]");
  stage.addEventListener("pointerover", (event) => {
    const target = hoverable(event.target);
    if (target === hovered) return;
    leave();
    if (target && !tips.has(target) && open(stage, target)) hovered = target;
  });
  stage.addEventListener("pointerout", (event) => {
    if (!hoverable(event.relatedTarget)) leave();
  });
  document.addEventListener("click", (event) => {
    if (!pinnable) return;
    const target = stage.contains(event.target) ? hoverable(event.target) : null;
    if (!target) closeAll();
    else if (target === hovered) hovered = null; // pinned: leaving it no longer closes it
    else if (tips.has(target)) close(target);
    else open(stage, target);
  });
  // The slide of a symbol goes away: so does its tooltip.
  new MutationObserver(() => {
    for (const target of [...tips.keys()]) if (!target.isConnected || target.closest(".leaving")) close(target);
  }).observe(stage, { childList: true });
}

/** Opens the tooltip of a symbol. Returns false when the dictionary does not have it. */
function open(stage, target) {
  const entry = variables[target.getAttribute("data-v")];
  if (!entry) return false;
  const tip = document.createElement("div");
  tip.className = "dim-tip";
  tip.innerHTML =
    `<div class="dim-tip-math">${tex(entry.math ?? `${entry.sym} \\in ${entry.dim}`)}</div>` +
    `<div class="dim-tip-desc">${entry.desc}</div>`;
  stage.appendChild(tip);

  // Screen pixels to stage pixels.
  const frame = stage.getBoundingClientRect();
  const scale = frame.width / WIDTH || 1;
  const inStage = (node) => {
    const rect = node.getBoundingClientRect();
    return {
      left: (rect.left - frame.left) / scale,
      right: (rect.right - frame.left) / scale,
      top: (rect.top - frame.top) / scale,
      bottom: (rect.bottom - frame.top) / scale,
    };
  };
  const symbol = inStage(target);

  // The layout size ignores transforms, so it is already in stage pixels.
  const half = tip.offsetWidth / 2;
  const height = tip.offsetHeight;
  const x = Math.max(MARGIN + half, Math.min(WIDTH - MARGIN - half, (symbol.left + symbol.right) / 2));

  // Above the symbol, or below when there is no room above or another tooltip is there.
  const others = [...tips.values()].map(inStage);
  const free = (top) => others.every((o) => o.right <= x - half || o.left >= x + half || o.bottom <= top || o.top >= top + height);
  const above = symbol.top - GAP - height;
  const under = symbol.bottom + GAP;
  const fitsAbove = above >= MARGIN;
  const fitsBelow = under + height <= HEIGHT - MARGIN;
  const below = fitsBelow && (!fitsAbove || (!free(above) && free(under)));
  tip.classList.toggle("below", below);
  tip.style.left = `${x}px`;
  tip.style.top = `${below ? symbol.bottom : symbol.top}px`;
  tip.classList.add("visible");
  target.classList.add("is-active");
  tips.set(target, tip);
  return true;
}

function close(target) {
  target.classList.remove("is-active");
  tips.get(target)?.remove();
  tips.delete(target);
  if (hovered === target) hovered = null;
}

/** Closes the tooltip shown on hover, unless a click pinned it. */
function leave() {
  if (hovered) close(hovered);
}

function closeAll() {
  [...tips.keys()].forEach(close);
}
