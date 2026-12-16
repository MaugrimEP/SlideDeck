/**
 * Slides described as data (`pages/*.json`), for the visual editor and for agents alike.
 *
 * A scene is a list of elements (text, shapes, lines, formulas, images, tables) in 1920×1080 stage
 * pixels. Each element appears at a step (`step`, from 1) with an entrance effect (`enter`)
 * and may leave at a later one (`exit`). The renderer builds the DOM in its final state and
 * returns a GSAP timeline whose steps are marked with `pause()`, exactly like a slide written
 * in code: navigation, presenter view, exports and captures do not tell them apart.
 *
 *   {
 *     "elements": [
 *       { "id": "t1", "type": "text", "role": "title", "html": "Objective" },
 *       { "id": "r1", "type": "rect", "x": 200, "y": 300, "w": 500, "h": 280,
 *         "fill": "blue-fill", "stroke": "blue", "radius": 16, "step": 2, "enter": "pop" },
 *       { "id": "a1", "type": "arrow", "x1": 700, "y1": 440, "x2": 1000, "y2": 440, "step": 2 },
 *       { "id": "f1", "type": "tex", "x": 1040, "y": 400, "tex": "h_v^{(k+1)}", "size": 56, "step": 3 },
 *       { "id": "table1", "type": "table", "x": 200, "y": 640, "cols": [300, 300], "rows": [72, 72],
 *         "cells": [["Model", "Accuracy"], ["GIN", "$0.91$"]], "accent": "green" }
 *     ]
 *   }
 *
 * Colours are theme tokens (`blue`, `blue-fill`, `ink`, `ink-soft`, `paper`, `panel`…) or any
 * CSS colour, and fonts are `serif`, `display` or a CSS font family. In a text, `$…$` and
 * `$$…$$` are rendered with KaTeX.
 */
import { gsap } from "gsap";
import { tex } from "./components.js";
import { pause } from "./deck.js";

const NS = "http://www.w3.org/2000/svg";
/** Theme tokens accepted as bare names in colours (`"fill": "blue-fill"`). */
const TOKENS = new Set([
  "ink", "ink-soft", "paper", "panel", "rule",
  "blue", "green", "red", "blue-fill", "green-fill", "red-fill",
]);
const FONTS = { serif: "var(--serif)", display: "var(--display)" };
const STAGGER = 0.05;
const EMPTY_STEP = 0.3;
const ENTER = {
  fade: { opacity: 0, duration: 0.7 },
  rise: { opacity: 0, y: 24, duration: 0.8 },
  pop: { opacity: 0, scale: 0.6, duration: 0.6, ease: "back.out(2)" },
  slide: { opacity: 0, x: -40, duration: 0.8 },
  none: { opacity: 0, duration: 0.15, ease: "none" },
};
const DEFAULT_ENTER = { text: "rise", bullets: "rise", tex: "rise", image: "fade", table: "rise", rect: "fade", ellipse: "fade", line: "draw", arrow: "draw" };

/** CSS value of a colour: theme token, `var(--…)` or any CSS colour. */
export function color(value) {
  if (!value) return "";
  return TOKENS.has(value) ? `var(--${value})` : value;
}

const px = (value) => (value === undefined || value === null ? "" : `${value}px`);

/** Slide function `(root) => timeline` for a scene, named after its file for the notes. */
export function sceneSlide(data, name, base = location.href) {
  const slide = (root) => renderScene(root, data ?? {}, base).tl;
  slide.slideName = name;
  slide.scene = data;
  return slide;
}

/**
 * Builds the scene in `root` and returns `{ tl, nodes }`, `nodes` mapping element ids to
 * their DOM node (used by the editor to select and move them).
 */
export function renderScene(root, data, base = location.href) {
  root.classList.add("scene");
  if (data.background) root.style.background = color(data.background);
  const nodes = new Map();
  const built = (data.elements ?? [])
    .filter((element) => element && RENDER[element.type])
    .map((element) => {
      const node = renderElement(root, element, base);
      if (element.id) nodes.set(element.id, node);
      return { element, node };
    });
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  const last = Math.max(1, ...built.map(({ element }) => Math.max(step(element.step), element.exit ? step(element.exit) : 1)));
  for (let s = 1; s <= last; s++) {
    // Exits of this step come first, right after the previous stop.
    let at = tl.duration();
    const leaving = built.filter(({ element }) => element.exit && s > 1 && step(element.exit) === s);
    if (leaving.length) {
      tl.to(leaving.map(({ node }) => node), { opacity: 0, duration: 0.4, ease: "power2.in" }, at);
      at += 0.2;
    }
    built.filter(({ element }) => step(element.step) === s).forEach(({ element, node }, k) => enter(tl, node, element, at + STAGGER * k));
    if (tl.duration() <= at) tl.to({}, { duration: EMPTY_STEP }, at);
    pause(tl);
  }
  return { tl, nodes };
}

const step = (value) => Math.max(1, Math.round(Number(value) || 1));

/** DOM node of one element, appended to `root` (the editor redraws an element alone with it). */
export function renderElement(root, element, base = location.href) {
  const node = RENDER[element.type](root, element, base);
  node.classList.add("el", `el-${element.type}`);
  if (element.id) node.dataset.id = element.id;
  if (element.rotate) gsap.set(node, { rotation: element.rotate });
  if (element.opacity !== undefined) node.style.opacity = element.opacity;
  return node;
}

/** Visible at step `s` (from 1): entered and not left yet. */
export const visibleAt = (element, s) => step(element.step) <= s && !(element.exit && step(element.exit) <= s);

/** Entrance of an element at `at`, in `limit` seconds at most (a step of a slide in code). */
function enter(tl, node, element, at, limit = Infinity) {
  const kind = element.enter ?? DEFAULT_ENTER[element.type] ?? "fade";
  if (kind === "draw") {
    const paths = [...node.querySelectorAll("[data-draw]")];
    if (paths.length) {
      for (const path of paths) {
        const length = path.getTotalLength();
        gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
      }
      const duration = Math.min(0.8, limit);
      tl.to(paths, { strokeDashoffset: 0, duration, ease: "power2.inOut" }, at);
      const heads = node.querySelectorAll("[data-head]");
      if (heads.length) tl.from(heads, { opacity: 0, duration: duration / 4 }, at + duration * 0.75);
      return;
    }
  }
  const preset = ENTER[kind] ?? ENTER.fade;
  tl.from(node, { ...preset, duration: Math.min(preset.duration, limit) }, at);
}

/**
 * A slide written in code with a layer of elements drawn over it (`overlay`, a scene edited in
 * the visual editor). Its elements appear within the steps of the code: an element of step k
 * enters during that step and has finished by its end, so that the steps keep their timing.
 * `wrapped.overlay` is read at each mount, which lets the editor change it in place.
 */
export function overlaid(slide, data, base = location.href) {
  const wrapped = (root) => {
    const tl = slide(root);
    if (wrapped.overlay) drawOverlay(root, tl, wrapped.overlay, base);
    return tl;
  };
  wrapped.context = slide.context;
  wrapped.slideName = slide.slideName ?? slide.name;
  wrapped.overlay = data ?? null;
  return wrapped;
}

function drawOverlay(root, tl, data, base) {
  const layer = document.createElement("div");
  layer.className = "scene-overlay";
  Object.assign(layer.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  root.appendChild(layer);
  // The ends of the steps, as deck/mount.js reads them.
  const times = Object.entries(tl.labels).filter(([name]) => name.startsWith("stop-")).map(([, time]) => time);
  const stops = [...new Set(times)].filter((time) => time > 0).sort((a, b) => a - b);
  if (!stops.length || stops.at(-1) < tl.duration() - 1e-6) stops.push(tl.duration());
  const begin = (k) => (k <= 1 ? 0 : stops[k - 2]);
  const end = (k) => stops[k - 1];
  const clamp = (value) => Math.min(step(value), stops.length);
  for (const element of data.elements ?? []) {
    if (!element || !RENDER[element.type]) continue;
    const node = renderElement(layer, element, base);
    const k = clamp(element.step);
    const window = end(k) - begin(k);
    // A step too short to play an entrance (or the start of the slide) shows the element at once.
    if (window >= 0.1) enter(tl, node, element, begin(k), window);
    else if (k > 1) tl.fromTo(node, { opacity: 0 }, { opacity: 1, duration: 0.05, immediateRender: false }, Math.max(0, end(k) - 0.05));
    if (element.exit && step(element.exit) > k && step(element.exit) <= stops.length) {
      const e = step(element.exit);
      tl.to(node, { opacity: 0, duration: Math.min(0.4, Math.max(0.05, end(e) - begin(e))), ease: "power2.in" }, begin(e));
    }
  }
}

// ---------- elements ----------

/** Absolutely positioned box of an element. */
function box(root, element, tag = "div") {
  const node = document.createElement(tag);
  Object.assign(node.style, { position: "absolute", left: px(element.x), top: px(element.y), width: px(element.w), height: px(element.h) });
  root.appendChild(node);
  return node;
}

/** Text style shared by text elements and the label of a shape (the editor applies it live). */
export function textStyle(node, element) {
  Object.assign(node.style, {
    fontFamily: FONTS[element.font] ?? element.font ?? "",
    fontSize: px(element.size),
    color: color(element.color),
    textAlign: element.align ?? "",
    lineHeight: element.lineHeight ?? "",
    fontWeight: element.bold ? "600" : "",
    fontStyle: element.italic ? "italic" : "",
    textDecoration: element.underline ? "underline" : "",
  });
}

/** `$…$` (inline) and `$$…$$` (display) rendered with KaTeX, `\$` kept as a dollar. */
export function richText(html = "") {
  return html
    .replace(/\\\$/g, "\u0000")
    .replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (_, display, inline) => formulaHtml(decode(display ?? inline), Boolean(display)))
    .replace(/\u0000/g, "$");
}

/**
 * KaTeX HTML of a formula. A formula that does not parse (being typed in the editor, or
 * mistyped) shows its source in red instead of breaking the whole slide.
 */
function formulaHtml(source, display) {
  try {
    return tex(source, display);
  } catch (error) {
    const safe = source.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    return `<span class="tex-error" title="${error.message.replace(/"/g, "&quot;")}" style="color: var(--red); font-family: monospace">${safe}</span>`;
  }
}

function decode(html) {
  const area = document.createElement("textarea");
  area.innerHTML = html;
  return area.value;
}

/** Vertical alignment of a text box: top (default), middle or bottom. */
function valign(node, element) {
  if (!element.valign || element.valign === "top") return;
  Object.assign(node.style, { display: "flex", flexDirection: "column", justifyContent: element.valign === "middle" ? "center" : "flex-end" });
}

function text(root, element) {
  // A title takes the theme's place and look, unless it is placed by hand.
  if (element.role === "title") {
    const node = document.createElement("div");
    node.className = "title el-content";
    node.innerHTML = richText(element.html);
    root.appendChild(node);
    for (const key of ["x", "y", "w", "h"]) if (element[key] !== undefined) node.style[{ x: "left", y: "top", w: "width", h: "height" }[key]] = px(element[key]);
    textStyle(node, element);
    return node;
  }
  const node = box(root, element);
  textStyle(node, element);
  valign(node, element);
  hug(node, element);
  node.innerHTML = valignWrap(element, richText(element.html));
  if (!node.querySelector(".el-content")) node.classList.add("el-content");
  return node;
}

/**
 * A left-aligned text without a set height is as wide as its longest line, up to its width
 * `w` where it wraps: its box fits the words and leaves no empty area to click by mistake.
 */
function hug(node, element) {
  if (element.w === undefined || element.h !== undefined || (element.align ?? "left") !== "left") return;
  Object.assign(node.style, { width: "fit-content", maxWidth: px(element.w) });
}

/** Flex alignment needs the content in a single child, which holds the text (`.el-content`). */
const valignWrap = (element, html) => (element.valign && element.valign !== "top" ? `<div class="el-content">${html}</div>` : html);

function bullets(root, element) {
  const node = document.createElement("ul");
  node.className = "bullets el-content";
  Object.assign(node.style, { left: px(element.x), top: px(element.y), width: px(element.w) });
  textStyle(node, element);
  hug(node, element);
  // An empty bullet keeps the height of one line and only shows while the editor is on. An
  // empty list has one, to be selected in the editor.
  const items = element.items?.length ? element.items : [""];
  for (const html of items) {
    const item = document.createElement("li");
    if (html) item.innerHTML = richText(html);
    else {
      item.className = "empty";
      item.innerHTML = "<br>";
    }
    node.appendChild(item);
  }
  root.appendChild(node);
  return node;
}

/**
 * Table: `cols` and `rows` give the widths and the (least) heights of its columns and rows in
 * px, `cells[r][c]` the text of each cell. The first row is a header in the `accent` colour of
 * the theme unless `header` is false. A cell grows with its content.
 */
function table(root, element) {
  const node = box(root, { x: element.x, y: element.y });
  const cols = element.cols ?? [];
  const rows = element.rows ?? [];
  node.classList.add("scene-table");
  if (element.header !== false) node.classList.add("has-head");
  Object.assign(node.style, {
    display: "grid",
    gridTemplateColumns: cols.map(px).join(" "),
    gridTemplateRows: rows.map((h) => `minmax(${h}px, auto)`).join(" "),
  });
  node.style.setProperty("--accent", color(element.accent ?? "blue"));
  node.style.setProperty("--cell-v", { top: "flex-start", bottom: "flex-end" }[element.valign] ?? "center");
  textStyle(node, element);
  rows.forEach((_, r) => {
    cols.forEach((_, c) => {
      const cell = document.createElement("div");
      cell.className = `el-cell${r % 2 ? " odd" : ""}`;
      cell.dataset.r = r;
      cell.dataset.c = c;
      // A cell may have its own alignment (`cellStyles[r][c]`), over that of the table.
      const own = element.cellStyles?.[r]?.[c];
      if (own?.align) cell.style.textAlign = own.align;
      if (own?.valign) cell.style.justifyContent = { top: "flex-start", middle: "center", bottom: "flex-end" }[own.valign];
      const text = document.createElement("div");
      text.className = "el-cell-text";
      text.innerHTML = richText(element.cells?.[r]?.[c] ?? "");
      cell.appendChild(text);
      node.appendChild(cell);
    });
  });
  root.appendChild(node);
  return node;
}

function formula(root, element) {
  const node = box(root, element);
  textStyle(node, element);
  valign(node, element);
  node.innerHTML = valignWrap(element, formulaHtml(element.tex ?? "", element.display !== false));
  return node;
}

/**
 * Image. `crop` (`{ l, t, r, b }`, fractions of the image cut from each side) shows a part of
 * it: the box holds that part, the rest of the image overflowing hidden.
 */
function image(root, element, base) {
  const { l = 0, t = 0, r = 0, b = 0 } = element.crop ?? {};
  if (element.crop && l + r < 1 && t + b < 1) {
    const node = box(root, element);
    node.style.overflow = "hidden";
    const img = document.createElement("img");
    img.src = new URL(element.src ?? "", base).href;
    img.alt = element.alt ?? "";
    img.draggable = false;
    const w = 1 - l - r;
    const h = 1 - t - b;
    Object.assign(img.style, { position: "absolute", maxWidth: "none", left: `${(-l / w) * 100}%`, top: `${(-t / h) * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` });
    node.appendChild(img);
    return node;
  }
  const node = box(root, element, "img");
  node.src = new URL(element.src ?? "", base).href;
  node.alt = element.alt ?? "";
  node.draggable = false;
  node.style.objectFit = element.fit ?? "contain";
  return node;
}

function svgNode(parent, tag, attrs) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== "") node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}

/** Stroke style of shapes and lines. */
function stroke(element, fallback) {
  const width = element.strokeWidth ?? 3;
  const dash = element.dash === "dashed" ? `${width * 4} ${width * 3}` : element.dash === "dotted" ? `0 ${width * 2.5}` : "";
  return {
    stroke: color(element.stroke ?? fallback) || "none",
    "stroke-width": width,
    "stroke-dasharray": dash,
    "stroke-linecap": element.dash === "dotted" ? "round" : "",
  };
}

function shape(root, element) {
  const node = box(root, element);
  const w = element.w ?? 0;
  const h = element.h ?? 0;
  const svg = svgNode(node, "svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, overflow: "visible" });
  Object.assign(svg.style, { position: "absolute", inset: "0", overflow: "visible" });
  const line = stroke(element, "ink");
  const inset = element.stroke === "none" ? 0 : line["stroke-width"] / 2;
  const fill = { fill: color(element.fill) || "none" };
  if (element.type === "ellipse") svgNode(svg, "ellipse", { cx: w / 2, cy: h / 2, rx: Math.max(0, w / 2 - inset), ry: Math.max(0, h / 2 - inset), ...fill, ...line });
  else svgNode(svg, "rect", { x: inset, y: inset, width: Math.max(0, w - 2 * inset), height: Math.max(0, h - 2 * inset), rx: element.radius ?? 0, ...fill, ...line });
  // A shape may carry a centred label (an empty one is kept, the editor writes in it).
  if (element.html !== undefined) {
    const label = document.createElement("div");
    label.className = "el-label";
    Object.assign(label.style, { position: "absolute", inset: "0", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 24px", textAlign: "center" });
    textStyle(label, { align: "center", ...element });
    label.innerHTML = `<div class="el-content">${richText(element.html)}</div>`;
    node.appendChild(label);
  }
  return node;
}

/**
 * Line or arrow from (x1, y1) to (x2, y2). Its box wraps the segment with a margin, as a
 * horizontal or vertical line would otherwise have an empty box, which is not painted.
 */
function segment(root, element) {
  const { x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = element;
  const line = stroke(element, "ink");
  const head = element.type === "arrow" ? Math.max(12, line["stroke-width"] * 4.5) : 0;
  const pad = Math.ceil(head / 2 + line["stroke-width"]);
  const left = Math.min(x1, x2) - pad;
  const top = Math.min(y1, y2) - pad;
  const w = Math.abs(x2 - x1) + 2 * pad;
  const h = Math.abs(y2 - y1) + 2 * pad;
  const node = box(root, { x: left, y: top, w, h });
  const svg = svgNode(node, "svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, overflow: "visible" });
  Object.assign(svg.style, { position: "absolute", inset: "0", overflow: "visible" });
  const a = [x1 - left, y1 - top];
  const b = [x2 - left, y2 - top];
  // The shaft stops at the base of the head, which is drawn as a filled triangle.
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const end = [b[0] - u[0] * head * 0.8, b[1] - u[1] * head * 0.8];
  svgNode(svg, "line", { x1: a[0], y1: a[1], x2: end[0], y2: end[1], ...line, "data-draw": "" });
  if (head) {
    const n = [-u[1], u[0]];
    const base = [b[0] - u[0] * head, b[1] - u[1] * head];
    const points = [b, [base[0] + n[0] * head * 0.45, base[1] + n[1] * head * 0.45], [base[0] - n[0] * head * 0.45, base[1] - n[1] * head * 0.45]];
    svgNode(svg, "polygon", { points: points.map((p) => p.join(",")).join(" "), fill: line.stroke, "data-head": "" });
  }
  return node;
}

const RENDER = { text, bullets, tex: formula, image, rect: shape, ellipse: shape, line: segment, arrow: segment, table };
