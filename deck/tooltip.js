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
 * Any other element (a cell, an SVG group) becomes hoverable with a `data-v="key"` attribute.
 */
import { tex } from "./components.js";

const WIDTH = 1920;
const HEIGHT = 1080;
const MARGIN = 24; // kept free along the edges of the stage
const GAP = 16; // between the symbol and the tooltip

let variables = {};
let tip = null;
let active = null;

/** Sets the dictionary, replacing an earlier one, so that a live update shows the new texts. */
export function defineVariables(entries) {
  variables = entries;
  install();
}

/** Hoverable variable for HTML text, showing its symbol or the given LaTeX. */
export function v(key, latex) {
  return `<span class="var-dim" data-v="${key}">${tex(latex ?? variables[key]?.sym ?? key)}</span>`;
}

/** Hoverable variable inside a larger formula: LaTeX to insert in the argument of `tex()`. */
export function vt(latex, key) {
  return `\\htmlData{v=${key}}{\\htmlClass{var-dim}{${latex}}}`;
}

/** Adds the tooltip to the scaled stage and listens to it, once. */
function install() {
  const stage = document.querySelector(".stage");
  if (tip || !stage) return;
  tip = document.createElement("div");
  tip.className = "dim-tip";
  stage.appendChild(tip);

  const hoverable = (node) => node?.closest?.("[data-v]");
  stage.addEventListener("pointerover", (event) => {
    const target = hoverable(event.target);
    if (target) show(stage, target);
  });
  stage.addEventListener("pointerout", (event) => {
    if (hoverable(event.target) && !hoverable(event.relatedTarget)) hide();
  });
}

function show(stage, target) {
  const entry = variables[target.getAttribute("data-v")];
  hide();
  if (!entry) return;
  active = target;
  active.classList.add("is-active");
  tip.innerHTML =
    `<div class="dim-tip-math">${tex(entry.math ?? `${entry.sym} \\in ${entry.dim}`)}</div>` +
    `<div class="dim-tip-desc">${entry.desc}</div>`;

  // Screen pixels to stage pixels.
  const frame = stage.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const scale = frame.width / WIDTH || 1;
  const center = (rect.left + rect.width / 2 - frame.left) / scale;
  const top = (rect.top - frame.top) / scale;
  const bottom = (rect.bottom - frame.top) / scale;

  // The layout size ignores transforms, so it is already in stage pixels.
  const half = tip.offsetWidth / 2;
  const height = tip.offsetHeight;
  const below = top - GAP - height < MARGIN && bottom + GAP + height <= HEIGHT - MARGIN;
  tip.classList.toggle("below", below);
  tip.style.left = `${Math.max(MARGIN + half, Math.min(WIDTH - MARGIN - half, center))}px`;
  tip.style.top = `${below ? bottom : top}px`;
  tip.classList.add("visible");
}

function hide() {
  active?.classList.remove("is-active");
  active = null;
  tip.classList.remove("visible");
}
