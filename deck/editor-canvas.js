/**
 * Direct manipulation of the elements of a scene slide (deck/scene.js) in the editor: select
 * (click, Shift+click, marquee), move with magnetic guides, resize with handles, draw shapes
 * and lines, copy and paste, delete, change the stacking order and undo.
 *
 * A layer laid over the stage, in its 1920×1080 coordinates, catches the pointer. While a slide
 * is edited it is shown in its final state, the elements of other steps faded, so that every
 * element can be reached. A change is applied to the scene object the slide renders from, the
 * slide is built again in place, and the scene file is saved shortly after (tools/serve.py).
 * On a slide written in code, the elements go in a layer drawn over it (`overlay`).
 */
import { renderElement, textStyle, visibleAt } from "./scene.js";

const NS_STAGE = { w: 1920, h: 1080 };
/** Snapping distance and handle size, in screen pixels. */
const SNAP = 7;
const MIN_SIZE = 8;
const SAVE_DELAY = 400;
const NUDGE_PAUSE = 800;
const HISTORY_LIMIT = 100;
const MARGIN = 80;
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const LINES = new Set(["line", "arrow"]);
const CLIPBOARD_KEY = "deck-editor-clipboard";
/** Look of a new shape: the theme's category colours, translucent fill and plain stroke. */
const NEW_SHAPE = {
  rect: { fill: "blue-fill", stroke: "blue", strokeWidth: 3, radius: 12 },
  ellipse: { fill: "green-fill", stroke: "green", strokeWidth: 3 },
  line: { stroke: "ink", strokeWidth: 3 },
  arrow: { stroke: "ink", strokeWidth: 3 },
};
const DEFAULT_SIZE = { w: 360, h: 220 };

export const SHAPE_TOOLS = ["text", "rect", "ellipse", "line", "arrow"];
/** Elements that hold text: double-click (or Enter) writes in them. */
const TEXT_TYPES = new Set(["text", "bullets", "rect", "ellipse"]);
/** A text box (not a title) or a list: the list button turns one into the other. */
const listable = (element) => (element.type === "text" && element.role !== "title") || element.type === "bullets";
/** Text whose height follows its content. */
const FLOWING = new Set(["text", "bullets"]);
const NEW_TEXT = { size: 40, w: 640 };
/** Inline formatting kept from what is typed or pasted, and colours as theme classes. */
const INLINE = { b: "b", strong: "b", i: "i", em: "i", u: "u", sub: "sub", sup: "sup" };
export const TEXT_COLORS = ["ink", "ink-soft", "blue", "green", "red"];

/**
 * `stage`: the deck's stage. `slides`, `entries`: the slides and their manifest entries.
 * `current()`: the mounted slide `{ el, tl, stops }`. `position()`: `{ index, step }`.
 * `refresh()`: builds the current slide again. `onSaved(index)`: a scene file was written.
 * `onTool(tool)`: the tool changed. `onContext(point)`: right click on an element.
 * `onError(message)`: a save failed. `onFormula()`: a formula was double-clicked (its source
 * is edited in the side panel). `onOverlay(index, src)`: the layer of a slide in code got its
 * file, which slides.json must name.
 */
export function createCanvas({ stage, slides, entries, current, position, refresh, onSaved, onTool, onContext, onError, onFormula, onOverlay }) {
  const layer = document.createElement("div");
  layer.className = "ed-canvas";
  stage.appendChild(layer);
  const state = { on: false, tool: "select", selection: [], drag: null, hover: null, editing: null };
  const history = new Map();
  let lastNudge = 0;
  let saveTimer = null;
  let pending = -1;

  // ---------- data ----------

  /**
   * What is edited on a slide: its scene, or for a slide in code the layer drawn over it
   * (deck/scene.js `overlaid()`), created empty the first time.
   */
  const scene = (index = position().index) => {
    const slide = slides[index];
    if (slide?.scene) return slide.scene;
    if (slide && "overlay" in slide) return (slide.overlay ??= { elements: [] });
    return null;
  };
  const isOverlay = (index = position().index) => !slides[index]?.scene;
  /** Where the elements are drawn: the slide, or the layer over a slide in code. */
  const host = () => {
    const el = current()?.el;
    return isOverlay() ? (el?.querySelector(":scope > .scene-overlay") ?? null) : el;
  };
  const elements = () => (scene().elements ??= []);
  const byId = (id) => elements().find((element) => element.id === id);
  const selected = () => state.selection.map(byId).filter(Boolean);
  const nodeOf = (id) => host()?.querySelector(`:scope > [data-id="${CSS.escape(id)}"]`) ?? null;
  const isLine = (element) => LINES.has(element.type);
  const scale = () => stage.getBoundingClientRect().width / NS_STAGE.w;

  /** Editable: a scene of slides.json, or a slide in code of slides.json (its layer). */
  const editable = (index) => {
    const slide = slides[index];
    if (!slide || !entries[index]?.src) return false;
    return slide.scene ? entries[index].src.endsWith(".json") : "overlay" in slide;
  };

  /** Box of an element in stage pixels, measured on the slide (titles and lists have no size). */
  function bounds(element) {
    if (isLine(element)) {
      const { x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = element;
      return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    }
    const node = nodeOf(element.id);
    if (node) return { x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight };
    return { x: element.x ?? 0, y: element.y ?? 0, w: element.w ?? 0, h: element.h ?? 0 };
  }

  function union(boxes) {
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
  }

  function point(event) {
    const rect = stage.getBoundingClientRect();
    const k = rect.width / NS_STAGE.w;
    return { x: (event.clientX - rect.left) / k, y: (event.clientY - rect.top) / k };
  }

  /** Topmost element under a stage point (a line within a few pixels of its stroke). */
  function hit(p) {
    const tolerance = SNAP / scale();
    const list = elements();
    for (let i = list.length - 1; i >= 0; i--) {
      const element = list[i];
      if (!element.id) continue;
      if (isLine(element)) {
        if (distance(p, element) <= Math.max(tolerance, (element.strokeWidth ?? 3) / 2 + 2)) return element;
      } else {
        const b = bounds(element);
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return element;
      }
    }
    return null;
  }

  function freshId(type) {
    const prefix = { rect: "rect", ellipse: "ellipse", line: "line", arrow: "arrow" }[type] ?? type;
    const used = new Set(elements().map((element) => element.id));
    let n = 1;
    while (used.has(`${prefix}${n}`)) n++;
    return `${prefix}${n}`;
  }

  // ---------- history and saving ----------

  /** The scene and the selection, as Ctrl+Z restores them. */
  const record = () => JSON.stringify({ scene: scene(), selection: state.selection });

  // Element history of each slide, by file: it follows the slide when the order changes.
  const historyKey = (index = position().index) => entries[index]?.src;

  function remember(snapshot = record()) {
    const key = historyKey();
    if (!history.has(key)) history.set(key, []);
    const list = history.get(key);
    list.push(snapshot);
    if (list.length > HISTORY_LIMIT) list.shift();
  }

  /** The scene changed: build the slide again and save it a moment later. */
  function changed() {
    const { index } = position();
    refresh();
    // A change waiting for another slide is written at once.
    if (saveTimer && pending !== index) flush();
    clearTimeout(saveTimer);
    pending = index;
    saveTimer = setTimeout(() => save(index), SAVE_DELAY);
  }

  /** Writes the change still waiting, if any, at once. */
  async function flush() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    await save(pending);
  }

  /** Layer files being created, by slide: a second save waits for the first one. */
  const creating = new Map();

  async function save(index) {
    saveTimer = null;
    try {
      const entry = entries[index];
      const overlay = isOverlay(index);
      await creating.get(index);
      const src = overlay ? entry.overlay : entry.src;
      const post = async () => {
        const response = await fetch(new URL("__scene", location.href), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // A new layer gets a free name next to the slides (pages/<name>-overlay-N.json).
          body: JSON.stringify(src ? { src, data: scene(index) } : { data: scene(index), prefix: `${entry.src.split("/").pop().replace(/\.\w+$/, "")}-overlay` }),
        });
        const answer = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(answer.error ?? response.status);
        return answer;
      };
      if (overlay && !src) {
        const job = post().then((answer) => {
          entry.overlay = answer.src;
          return onOverlay(index, answer.src);
        });
        creating.set(index, job);
        await job.finally(() => creating.delete(index));
      } else await post();
      onSaved(index);
    } catch (error) {
      onError(error.message);
    }
  }

  /** Replaces the scene's content in place (the slide function keeps the same object). */
  function restore(snapshot) {
    const { scene: saved, selection } = JSON.parse(snapshot);
    const data = scene();
    for (const key of Object.keys(data)) delete data[key];
    Object.assign(data, saved);
    state.selection = selection.filter((id) => byId(id));
  }

  // ---------- pointer ----------

  layer.addEventListener("pointerdown", (event) => {
    if (!state.on || event.button === 1) return;
    const p = point(event);
    if (event.button === 2) {
      const element = hit(p);
      if (element && !state.selection.includes(element.id)) state.selection = [element.id];
      if (!element) state.selection = [];
      draw();
      return;
    }
    event.preventDefault();
    layer.setPointerCapture(event.pointerId);
    if (state.tool !== "select") {
      state.drag = { kind: "create", start: p, end: p, shift: event.shiftKey };
      return draw();
    }
    const handle = event.target.dataset.handle;
    if (handle) {
      const [element] = selected();
      state.drag = { kind: "resize", handle, id: element.id, before: structuredClone(element), box: bounds(element), start: p, snapshot: record() };
      return;
    }
    const element = hit(p);
    if (element) {
      if (event.shiftKey) state.selection = toggle(state.selection, element.id);
      else if (!state.selection.includes(element.id)) state.selection = [element.id];
      const moving = selected();
      state.drag = moving.length
        ? { kind: "move", start: p, dx: 0, dy: 0, box: union(moving.map(bounds)), boxes: moving.map((e) => [e, bounds(e)]), snapshot: record() }
        : null;
    } else {
      if (!event.shiftKey) state.selection = [];
      state.drag = { kind: "marquee", start: p, end: p, base: [...state.selection] };
    }
    draw();
  });

  layer.addEventListener("pointermove", (event) => {
    if (!state.on) return;
    const p = point(event);
    const drag = state.drag;
    if (!drag) {
      const element = state.tool === "select" ? hit(p) : null;
      if (element?.id !== state.hover) (state.hover = element?.id ?? null), draw();
      layer.style.cursor = state.tool !== "select" ? "crosshair" : element ? "move" : "default";
      return;
    }
    if (drag.kind === "move") moveTo(p, event.shiftKey);
    else if (drag.kind === "resize") resizeTo(p, event.shiftKey);
    else if (drag.kind === "marquee") {
      drag.end = p;
      const box = rectOf(drag.start, p);
      const inside = elements().filter((e) => e.id && intersects(bounds(e), box)).map((e) => e.id);
      state.selection = [...new Set([...drag.base, ...inside])];
      draw();
    } else if (drag.kind === "create") {
      drag.end = p;
      drag.shift = event.shiftKey;
      draw();
    }
  });

  layer.addEventListener("dblclick", (event) => {
    if (!state.on || state.tool !== "select") return;
    const element = hit(point(event));
    if (element?.type === "tex") onFormula();
    else if (element) startEdit(element, { at: { x: event.clientX, y: event.clientY } });
  });
  layer.addEventListener("pointerup", () => finish());
  layer.addEventListener("pointercancel", () => finish(true));
  layer.addEventListener("pointerleave", () => state.hover && ((state.hover = null), draw()));
  layer.addEventListener("contextmenu", (event) => {
    if (!state.on) return;
    event.preventDefault();
    onContext({ x: event.clientX, y: event.clientY });
  });

  function finish(cancel = false) {
    const drag = state.drag;
    state.drag = null;
    guides([]);
    if (!drag) return;
    if (drag.kind === "move") {
      for (const [element] of drag.boxes) {
        const node = nodeOf(element.id);
        if (node) node.style.translate = "";
      }
      if (cancel || (!drag.dx && !drag.dy)) return draw();
      remember(drag.snapshot);
      for (const [element, box] of drag.boxes) translate(element, box, drag.dx, drag.dy);
      changed();
    } else if (drag.kind === "resize") {
      if (cancel || JSON.stringify(byId(drag.id)) === JSON.stringify(drag.before)) return draw();
      remember(drag.snapshot);
      changed();
    } else if (drag.kind === "create" && !cancel) create(drag);
    else draw();
  }

  // ---------- moving ----------

  function moveTo(p, shift) {
    const drag = state.drag;
    let dx = p.x - drag.start.x;
    let dy = p.y - drag.start.y;
    // Shift keeps the move horizontal or vertical.
    if (shift) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
    const ids = new Set(state.selection);
    const snapped = snap(drag.box, dx, dy, ids, shift);
    drag.dx = Math.round(snapped.dx);
    drag.dy = Math.round(snapped.dy);
    for (const [element] of drag.boxes) {
      const node = nodeOf(element.id);
      if (node) node.style.translate = `${drag.dx}px ${drag.dy}px`;
    }
    guides(snapped.lines);
    draw({ dx: drag.dx, dy: drag.dy });
  }

  /** Lines the moving box can stick to: the frame, its centre, the margins, the other elements. */
  function targets(ids) {
    const xs = [0, MARGIN, NS_STAGE.w / 2, NS_STAGE.w - MARGIN, NS_STAGE.w];
    const ys = [0, MARGIN, NS_STAGE.h / 2, NS_STAGE.h - MARGIN, NS_STAGE.h];
    for (const element of elements()) {
      if (!element.id || ids.has(element.id)) continue;
      const b = bounds(element);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    return { xs, ys };
  }

  /** Shift (dx, dy) so that an edge or the centre of `box` meets the nearest guide. */
  function snap(box, dx, dy, ids, locked = false) {
    const { xs, ys } = targets(ids);
    const tolerance = SNAP / scale();
    const best = (values, candidates) => {
      let found = null;
      for (const c of candidates) for (const v of values) if (Math.abs(v - c) <= tolerance && (!found || Math.abs(v - c) < Math.abs(found.delta))) found = { delta: v - c, at: v };
      return found;
    };
    const fx = locked && dx === 0 ? null : best(xs, [box.x + dx, box.x + box.w / 2 + dx, box.x + box.w + dx]);
    const fy = locked && dy === 0 ? null : best(ys, [box.y + dy, box.y + box.h / 2 + dy, box.y + box.h + dy]);
    const lines = [];
    if (fx) (dx += fx.delta), lines.push({ x: fx.at });
    if (fy) (dy += fy.delta), lines.push({ y: fy.at });
    return { dx, dy, lines };
  }

  /** Writes a move into an element. Titles and lists placed by the theme get a position. */
  function translate(element, box, dx, dy) {
    if (isLine(element)) {
      for (const key of ["x1", "x2"]) element[key] = Math.round((element[key] ?? 0) + dx);
      for (const key of ["y1", "y2"]) element[key] = Math.round((element[key] ?? 0) + dy);
      return;
    }
    element.x = Math.round(box.x + dx);
    element.y = Math.round(box.y + dy);
    if (element.w === undefined) element.w = Math.round(box.w);
  }

  // ---------- resizing ----------

  function resizeTo(p, shift) {
    const drag = state.drag;
    const element = byId(drag.id);
    const tolerance = SNAP / scale();
    const { xs, ys } = targets(new Set([drag.id]));
    const stick = (value, values) => {
      const near = values.filter((v) => Math.abs(v - value) <= tolerance).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
      return near ?? value;
    };
    const lines = [];
    if (isLine(element)) {
      // Endpoints: Shift keeps the angle a multiple of 45°.
      const [mx, my, ox, oy] = drag.handle === "p1" ? ["x1", "y1", "x2", "y2"] : ["x2", "y2", "x1", "y1"];
      let x = p.x;
      let y = p.y;
      if (shift) {
        const angle = Math.round(Math.atan2(y - drag.before[oy], x - drag.before[ox]) / (Math.PI / 4)) * (Math.PI / 4);
        const length = Math.hypot(x - drag.before[ox], y - drag.before[oy]);
        x = drag.before[ox] + Math.cos(angle) * length;
        y = drag.before[oy] + Math.sin(angle) * length;
      } else {
        x = stick(x, xs);
        y = stick(y, ys);
        if (x !== p.x) lines.push({ x });
        if (y !== p.y) lines.push({ y });
      }
      element[mx] = Math.round(x);
      element[my] = Math.round(y);
    } else {
      const b = drag.box;
      let left = b.x;
      let top = b.y;
      let right = b.x + b.w;
      let bottom = b.y + b.h;
      const h = drag.handle;
      if (h.includes("w")) left = stick(p.x, xs);
      if (h.includes("e")) right = stick(p.x, xs);
      if (h.includes("n")) top = stick(p.y, ys);
      if (h.includes("s")) bottom = stick(p.y, ys);
      // Shift on a corner keeps the proportions, which an image keeps without it.
      if ((element.type === "image" ? !shift : shift) && h.length === 2 && b.w && b.h) {
        const ratio = b.w / b.h;
        const w = Math.abs(right - left);
        const hgt = w / ratio;
        if (h.includes("n")) top = bottom - hgt;
        else bottom = top + hgt;
      }
      if (right - left < MIN_SIZE) h.includes("w") ? (left = right - MIN_SIZE) : (right = left + MIN_SIZE);
      if (bottom - top < MIN_SIZE) h.includes("n") ? (top = bottom - MIN_SIZE) : (bottom = top + MIN_SIZE);
      for (const [edge, value, raw] of [["x", left, p.x], ["x", right, p.x], ["y", top, p.y], ["y", bottom, p.y]]) {
        if (value !== raw && Math.abs(value - raw) <= tolerance) lines.push({ [edge]: value });
      }
      Object.assign(element, { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) });
      // A list, or a text without a height pulled by its sides, keeps following its content.
      if (element.type === "bullets" || (FLOWING.has(element.type) && drag.before.h === undefined && !/[ns]/.test(h))) delete element.h;
    }
    redrawElement(element);
    guides(lines);
    draw();
  }

  /** Draws one element again in place (during a resize), faded if it is out of this step. */
  function redrawElement(element) {
    const old = nodeOf(element.id);
    if (!old) return;
    const node = renderElement(old.parentNode, element);
    old.parentNode.insertBefore(node, old);
    node.classList.toggle("ed-ghost", old.classList.contains("ed-ghost"));
    old.remove();
  }

  // ---------- creating ----------

  function create(drag) {
    const type = state.tool;
    let { start: a, end: b } = drag;
    const dragged = Math.hypot(b.x - a.x, b.y - a.y) * scale() > 4;
    if (type === "text") return createText(a, dragged ? b : null);
    const element = { id: freshId(type), type, ...structuredClone(NEW_SHAPE[type]) };
    const step = position().step + 1;
    if (step > 1) element.step = step;
    if (LINES.has(type)) {
      if (!dragged) b = { x: a.x + DEFAULT_SIZE.w, y: a.y };
      else if (drag.shift) b = snapAngle(a, b);
      Object.assign(element, { x1: Math.round(a.x), y1: Math.round(a.y), x2: Math.round(b.x), y2: Math.round(b.y) });
    } else {
      let box = dragged ? rectOf(a, b) : { x: a.x - DEFAULT_SIZE.w / 2, y: a.y - DEFAULT_SIZE.h / 2, w: DEFAULT_SIZE.w, h: DEFAULT_SIZE.h };
      if (dragged && drag.shift) box = { ...box, w: Math.max(box.w, box.h), h: Math.max(box.w, box.h) };
      Object.assign(element, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(Math.max(box.w, MIN_SIZE)), h: Math.round(Math.max(box.h, MIN_SIZE)) });
    }
    remember();
    elements().push(element);
    state.selection = [element.id];
    setTool("select");
    changed();
  }

  /** A new text box where the pointer is (as wide as the drag), written in at once. */
  function createText(a, b) {
    const before = record();
    const element = { id: freshId("text"), type: "text", html: "", size: NEW_TEXT.size };
    const step = position().step + 1;
    if (step > 1) element.step = step;
    const box = b ? rectOf(a, b) : { x: a.x, y: a.y - NEW_TEXT.size * 0.7, w: NEW_TEXT.w };
    Object.assign(element, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(Math.max(box.w, 80)) });
    elements().push(element);
    setTool("select");
    refresh();
    startEdit(element, { before });
  }

  // ---------- writing in an element ----------

  /**
   * Makes the text of an element editable in place: its source is shown (formulas as `$…$`),
   * the pointer layer lets the clicks through, and a click elsewhere or Esc ends it.
   */
  function startEdit(element, { at = null, before = record() } = {}) {
    if (!TEXT_TYPES.has(element.type)) return false;
    // A shape gets an empty label to write in.
    if (element.html === undefined && !FLOWING.has(element.type)) {
      element.html = "";
      redrawElement(element);
    }
    const node = nodeOf(element.id);
    const target = node?.matches(".el-content") ? node : node?.querySelector(".el-content");
    if (!target) return false;
    target.innerHTML = element.type === "bullets" ? (element.items?.length ? element.items : [""]).map((item) => `<li>${item || "<br>"}</li>`).join("") : (element.html ?? "");
    node.classList.remove("ed-ghost");
    target.contentEditable = "true";
    state.editing = { id: element.id, index: position().index, node, target, before };
    state.selection = [element.id];
    layer.classList.add("typing");
    target.addEventListener("keydown", typingKey);
    target.addEventListener("paste", plainPaste);
    target.addEventListener("input", typed);
    target.focus();
    caret(target, at);
    onTool(state.tool);
    draw();
    return true;
  }

  /** Ends the writing: the text is cleaned and saved, an empty text box is removed. */
  function endEdit({ keepEmpty = false } = {}) {
    const editing = state.editing;
    if (!editing) return;
    state.editing = null;
    layer.classList.remove("typing");
    const { target } = editing;
    target.contentEditable = "false";
    target.removeEventListener("keydown", typingKey);
    target.removeEventListener("paste", plainPaste);
    target.removeEventListener("input", typed);
    getSelection()?.removeAllRanges();
    // The page moved to another slide meanwhile (presenter window): the text is dropped.
    if (editing.index !== position().index) return;
    const element = byId(editing.id);
    if (element) {
      if (element.type === "bullets") element.items = [...target.querySelectorAll(":scope > li")].map((li) => clean(li.innerHTML)).filter(Boolean);
      else element.html = clean(target.innerHTML);
      const empty = element.type === "bullets" ? !element.items.length : !element.html;
      if (empty && !keepEmpty && FLOWING.has(element.type) && element.role !== "title") {
        scene().elements = elements().filter((other) => other !== element);
        state.selection = [];
      } else if (empty && !FLOWING.has(element.type)) delete element.html;
    }
    if (JSON.stringify(JSON.parse(editing.before).scene) === JSON.stringify(scene())) refresh();
    else {
      remember(editing.before);
      changed();
    }
    onTool(state.tool);
  }

  const isListKey = (event) => (event.ctrlKey || event.metaKey) && event.shiftKey && event.code === "Digit8";

  function typingKey(event) {
    if (isListKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      return toggleList();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      endEdit();
      draw();
    }
    // Tab indents by four spaces instead of moving the focus out of the text.
    if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.shiftKey) document.execCommand("insertText", false, "\u00a0".repeat(4));
    }
  }

  /** Pasted text arrives without its formatting. */
  function plainPaste(event) {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  }

  const typed = () => draw();

  // A click outside the text (but not in the toolbar, which formats it) ends the writing.
  addEventListener(
    "pointerdown",
    (event) => {
      if (state.editing && !state.editing.target.contains(event.target) && !event.target.closest?.(".ed-toolbar, .ed-pop")) endEdit();
    },
    true,
  );

  /**
   * Formatting from the toolbar. While writing, bold, italic, underline and a colour apply to
   * the selected words. Otherwise, and for the font, the size and the alignment, they apply
   * to the whole of the selected elements. `value` undefined removes the property.
   */
  function format(prop, value) {
    const editing = state.editing;
    if (editing) {
      editing.target.focus();
      const words = !getSelection().isCollapsed && editing.target.contains(getSelection().anchorNode);
      if (["bold", "italic", "underline"].includes(prop)) return document.execCommand(prop), onTool(state.tool);
      if (prop === "color" && words) return paint(value), onTool(state.tool);
    }
    const list = editing ? [byId(editing.id)] : selected().filter((element) => TEXT_TYPES.has(element.type) || element.type === "tex");
    if (!list.length) return;
    if (!editing) remember();
    for (const element of list) {
      if (value === undefined) delete element[prop];
      else element[prop] = value;
    }
    if (editing) {
      // The element keeps its editable text: only its style changes.
      const [element] = list;
      const holder = FLOWING.has(element.type) ? editing.node : editing.target.parentElement;
      textStyle(holder, FLOWING.has(element.type) ? element : { align: "center", ...element });
      draw();
    } else changed();
    onTool(state.tool);
  }

  /**
   * A text box becomes a bulleted list, one item per line, and a list becomes a text box
   * again. While writing, the writing goes on in the new form.
   */
  function toggleList() {
    const writing = state.editing;
    // An empty box being written in is kept: it becomes an empty list.
    if (writing) endEdit({ keepEmpty: true });
    const list = selected().filter(listable);
    if (!list.length) return;
    remember();
    for (const element of list) {
      if (element.type === "text") {
        element.type = "bullets";
        element.items = (element.html ?? "").split(/<br\s*\/?>/).map((line) => line.trim()).filter(Boolean);
        delete element.html;
        delete element.valign;
      } else {
        element.type = "text";
        element.html = (element.items ?? []).join("<br>");
        delete element.items;
      }
      delete element.h;
    }
    changed();
    if (writing && list.length === 1) startEdit(list[0]);
  }

  /** Colours the selected words with a theme class (the default ink removes the colour). */
  function paint(token) {
    const range = getSelection().getRangeAt(0);
    const words = range.extractContents();
    words.querySelectorAll("span[class^='c-']").forEach((span) => span.replaceWith(...span.childNodes));
    const span = document.createElement("span");
    span.className = `c-${token}`;
    span.appendChild(words);
    range.insertNode(span);
    getSelection().selectAllChildren(span);
  }

  /** Text style of the element being written in, or of the first selected text. */
  function textState() {
    const element = state.editing ? byId(state.editing.id) : selected().find((e) => TEXT_TYPES.has(e.type) || e.type === "tex");
    if (!element) return null;
    const node = nodeOf(element.id);
    const holder = node?.querySelector(".el-label") ?? node;
    const style = holder ? getComputedStyle(holder) : null;
    const writing = Boolean(state.editing);
    const command = (name) => writing && document.queryCommandState(name);
    return {
      writing,
      type: element.type,
      listable: listable(element),
      font: element.font ?? "serif",
      size: element.size ?? Math.round(parseFloat(style?.fontSize) || 40),
      bold: writing ? command("bold") : Boolean(element.bold),
      italic: writing ? command("italic") : Boolean(element.italic),
      underline: writing ? command("underline") : Boolean(element.underline),
      color: element.color ?? "ink",
      align: element.align ?? (FLOWING.has(element.type) ? "left" : "center"),
      valign: element.valign ?? "top",
    };
  }

  // ---------- properties (side panel) ----------

  let lastPatch = { key: "", at: 0 };

  /**
   * Sets properties of the selected elements (`undefined` or "" removes one). With `merge`,
   * a run of changes of the same properties (a slider, a formula being typed) is undone at once.
   */
  function update(patch, { merge = false } = {}) {
    const list = selected();
    if (!list.length) return;
    const key = Object.keys(patch).join();
    if (!merge || key !== lastPatch.key || Date.now() - lastPatch.at > NUDGE_PAUSE * 2) remember();
    lastPatch = { key, at: Date.now() };
    for (const element of list) {
      for (const [name, value] of Object.entries(patch)) {
        if (value === undefined || value === "" || value === null || Number.isNaN(value)) delete element[name];
        else element[name] = value;
      }
    }
    changed();
  }

  /** Adds an element in the middle of the stage, at the next step, and selects it. */
  function insert(element) {
    remember();
    const step = position().step + 1;
    if (step > 1) element.step = step;
    elements().push(element);
    state.selection = [element.id];
    setTool("select");
    changed();
    return element;
  }

  function insertFormula() {
    return insert({ id: freshId("formula"), type: "tex", tex: "a^2 + b^2 = c^2", size: 64, x: 760, y: 480 });
  }

  /** Saves an image file in assets/ (tools/serve.py) and places it, at most 960×600. */
  async function insertImage(file) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const response = await fetch(new URL("__asset", location.href), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name || "image.png", data }),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error ?? response.status);
    const size = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 640, h: img.naturalHeight || 400 });
      img.onerror = () => resolve({ w: 640, h: 400 });
      img.src = new URL(answer.src, location.href).href;
    });
    const k = Math.min(1, 960 / size.w, 600 / size.h);
    const w = Math.round(size.w * k);
    const h = Math.round(size.h * k);
    return insert({ id: freshId("image"), type: "image", src: answer.src, x: Math.round((NS_STAGE.w - w) / 2), y: Math.round((NS_STAGE.h - h) / 2), w, h });
  }

  // ---------- drawing the layer ----------

  function guides(lines) {
    layer.querySelectorAll(".ed-guide").forEach((node) => node.remove());
    for (const line of lines) {
      const node = document.createElement("div");
      node.className = `ed-guide ${line.x !== undefined ? "v" : "h"}`;
      if (line.x !== undefined) node.style.left = `${line.x}px`;
      else node.style.top = `${line.y}px`;
      layer.appendChild(node);
    }
  }

  /** Selection the toolbar was last drawn for (its formatting bar follows the selection). */
  let shown = "";

  /** Selection boxes, handles, hover outline, marquee and the shape being drawn. */
  function draw(offset = { dx: 0, dy: 0 }) {
    const key = state.on ? state.selection.join() : "";
    if (key !== shown && !state.drag) {
      shown = key;
      onTool(state.tool);
    }
    layer.querySelectorAll(":scope > :not(.ed-guide)").forEach((node) => node.remove());
    layer.style.setProperty("--ed-inv", 1 / (scale() || 1));
    if (!state.on) return;
    const add = (className, box) => {
      const node = document.createElement("div");
      node.className = className;
      Object.assign(node.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      layer.appendChild(node);
      return node;
    };
    const hover = state.hover && !state.selection.includes(state.hover) ? byId(state.hover) : null;
    if (hover && !state.drag) add("ed-hover", bounds(hover));
    const list = selected();
    for (const element of list) {
      const b = bounds(element);
      const box = { ...b, x: b.x + offset.dx, y: b.y + offset.dy };
      if (!isLine(element)) add("ed-box", box);
    }
    if (list.length === 1 && !(state.drag?.kind === "move")) {
      const [element] = list;
      if (isLine(element)) {
        for (const [handle, x, y] of [["p1", element.x1, element.y1], ["p2", element.x2, element.y2]]) {
          const node = add("ed-handle round", { x, y, w: 0, h: 0 });
          node.dataset.handle = handle;
        }
        add("ed-line-box", bounds(element));
      } else {
        const b = bounds(element);
        for (const handle of HANDLES) {
          const x = b.x + (handle.includes("w") ? 0 : handle.includes("e") ? b.w : b.w / 2);
          const y = b.y + (handle.includes("n") ? 0 : handle.includes("s") ? b.h : b.h / 2);
          const node = add(`ed-handle ${handle}`, { x, y, w: 0, h: 0 });
          node.dataset.handle = handle;
        }
      }
    } else if (list.length > 1) {
      const group = union(list.map(bounds));
      add("ed-group", { ...group, x: group.x + offset.dx, y: group.y + offset.dy });
    }
    const drag = state.drag;
    if (drag?.kind === "marquee") add("ed-marquee", rectOf(drag.start, drag.end));
    if (drag?.kind === "create") {
      if (LINES.has(state.tool)) {
        const end = drag.shift ? snapAngle(drag.start, drag.end) : drag.end;
        const length = Math.hypot(end.x - drag.start.x, end.y - drag.start.y);
        const node = add("ed-draft-line", { x: drag.start.x, y: drag.start.y, w: length, h: 0 });
        node.style.rotate = `${Math.atan2(end.y - drag.start.y, end.x - drag.start.x)}rad`;
      } else {
        let box = rectOf(drag.start, drag.end);
        if (drag.shift) box = { ...box, w: Math.max(box.w, box.h), h: Math.max(box.w, box.h) };
        add(`ed-draft ${state.tool}`, box);
      }
    }
  }

  /** Faded elements: those that are not on screen at the current step. */
  function ghost() {
    const { step } = position();
    for (const element of elements()) {
      const node = element.id ? nodeOf(element.id) : null;
      node?.classList.toggle("ed-ghost", !visibleAt(element, step + 1));
    }
  }

  // ---------- operations ----------

  function setTool(tool) {
    state.tool = tool;
    layer.dataset.tool = tool;
    if (tool !== "select") state.selection = [];
    onTool(tool);
    draw();
  }

  function removeSelected() {
    if (!state.selection.length) return false;
    remember();
    const ids = new Set(state.selection);
    scene().elements = elements().filter((element) => !ids.has(element.id));
    state.selection = [];
    changed();
    return true;
  }

  function nudge(dx, dy) {
    const list = selected();
    if (!list.length) return false;
    // A run of arrow presses is undone at once.
    if (Date.now() - lastNudge > NUDGE_PAUSE) remember();
    lastNudge = Date.now();
    for (const element of list) translate(element, bounds(element), dx, dy);
    changed();
    return true;
  }

  function copy(cut = false) {
    const list = selected();
    if (!list.length) return false;
    writeClipboard({ kind: "elements", from: entries[position().index].src, path: location.pathname, items: structuredClone(list) });
    if (cut) removeSelected();
    return true;
  }

  /** Pastes copied elements: shifted when they come from this very slide, new ids if taken. */
  function paste() {
    const clip = readClipboard();
    if (clip?.kind !== "elements" || !clip.items?.length) return false;
    remember();
    const here = clip.path === location.pathname && clip.from === entries[position().index].src;
    const shift = here ? 24 : 0;
    const added = clip.items.map((item) => {
      const element = structuredClone(item);
      element.id = byId(element.id) ? freshId(element.type) : element.id;
      if (isLine(element)) for (const key of ["x1", "y1", "x2", "y2"]) element[key] = (element[key] ?? 0) + shift;
      else if (element.x !== undefined) (element.x += shift), (element.y += shift);
      elements().push(element);
      return element.id;
    });
    // Copies arrive one after the other: they are pushed again in the clipboard, shifted.
    if (here) writeClipboard({ ...clip, items: clip.items.map((item) => shifted(item, shift)) });
    state.selection = added;
    changed();
    return true;
  }

  function duplicate() {
    if (!selected().length) return false;
    copy();
    return paste();
  }

  /** Stacking order: "front", "forward", "backward" or "back". */
  function arrange(where) {
    const ids = new Set(state.selection);
    if (!ids.size) return false;
    remember();
    const list = elements();
    const moving = list.filter((e) => ids.has(e.id));
    const rest = list.filter((e) => !ids.has(e.id));
    let at;
    if (where === "front") at = rest.length;
    else if (where === "back") at = 0;
    else {
      const first = list.findIndex((e) => ids.has(e.id));
      const last = list.findLastIndex((e) => ids.has(e.id));
      // One step past the neighbour above (or below) the selection.
      at = where === "forward" ? Math.min(rest.length, list.slice(0, last + 1).filter((e) => !ids.has(e.id)).length + 1) : Math.max(0, list.slice(0, first).filter((e) => !ids.has(e.id)).length - 1);
    }
    rest.splice(at, 0, ...moving);
    scene().elements = rest;
    changed();
    return true;
  }

  function undo() {
    endEdit();
    const list = history.get(historyKey());
    if (!state.on || !list?.length) return false;
    restore(list.pop());
    changed();
    return true;
  }

  return {
    SHAPE_TOOLS,
    /** True when the slide at `index` is a scene that can be edited. */
    editable,
    /** Shows or hides the layer for the current slide, after every navigation or rebuild. */
    sync(active) {
      const { index } = position();
      if (state.editing && (!active || state.editing.index !== index)) endEdit();
      // Building the slide again (a style change) would end the writing: it is kept as it is.
      if (state.editing) return draw();
      const on = active && editable(index);
      if (!on && state.on) state.selection = [];
      state.on = on;
      layer.classList.toggle("on", on);
      if (on) {
        const slide = current();
        slide?.tl.seek(slide.tl.duration(), false);
        ghost();
        state.selection = state.selection.filter((id) => byId(id));
      }
      draw();
    },
    tool: () => state.tool,
    textState,
    format,
    toggleList,
    /** True while the user writes in an element. */
    writing: () => Boolean(state.editing),
    setTool,
    hasSelection: () => state.on && state.selection.length > 0,
    canPaste: () => state.on && readClipboard()?.kind === "elements",
    undo,
    /** Element changes of the current slide that Ctrl+Z can undo. */
    hasHistory: () => (history.get(historyKey())?.length ?? 0) > 0,
    /** The selected elements of the current slide (the side panel shows their properties). */
    selection: () => (state.on ? selected() : []),
    /** Box of an element in stage pixels. */
    bounds,
    update,
    insertFormula,
    insertImage,
    /** The slides were read again: the selection belonged to the previous slide. */
    rebuild() {
      clearTimeout(saveTimer);
      saveTimer = null;
      state.selection = [];
      state.hover = null;
    },
    /** Element keys. Returns true when the key is consumed. */
    handleKey(event) {
      if (!state.on) return false;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const has = state.selection.length > 0;
      if (event.key === "Escape") {
        if (state.tool !== "select") return setTool("select"), true;
        if (has) return (state.selection = []), draw(), true;
        return false;
      }
      if (ctrl && key === "a") return (state.selection = elements().filter((e) => e.id).map((e) => e.id)), draw(), true;
      if (ctrl && key === "c") return copy();
      if (ctrl && key === "x") return copy(true);
      if (ctrl && key === "v") return paste();
      if (ctrl && key === "d") return duplicate();
      if (!has) return false;
      // Enter writes in the selected text, Ctrl+B / I / U format the whole of it.
      if (event.key === "Enter" && state.selection.length === 1) return startEdit(byId(state.selection[0]));
      if (isListKey(event)) return toggleList(), true;
      const style = { b: "bold", i: "italic", u: "underline" }[key];
      if (ctrl && style && textState()) return format(style, !textState()[style] || undefined), true;
      if ((event.key === "Delete" || event.key === "Backspace") && !ctrl) return removeSelected();
      if (ctrl && event.key === "ArrowUp") return arrange(event.shiftKey ? "front" : "forward");
      if (ctrl && event.key === "ArrowDown") return arrange(event.shiftKey ? "back" : "backward");
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[event.key] && !ctrl) {
        const k = event.shiftKey ? 10 : 1;
        return nudge(arrows[event.key][0] * k, arrows[event.key][1] * k);
      }
      return false;
    },
    /** Items of the right-click menu on the slide (labels of i18n keys `ed.*`). */
    menuItems() {
      const has = state.selection.length > 0;
      return [
        { label: "ed.cut", shortcut: "Ctrl+x", run: () => copy(true), disabled: !has },
        { label: "ed.copy", shortcut: "Ctrl+c", run: () => copy(), disabled: !has },
        { label: "ed.paste", shortcut: "Ctrl+v", run: paste, disabled: readClipboard()?.kind !== "elements" },
        { label: "ed.duplicateEl", shortcut: "Ctrl+d", run: duplicate, disabled: !has },
        { label: "ed.deleteEl", shortcut: "Delete", run: removeSelected, disabled: !has },
        "-",
        { label: "ed.front", shortcut: "Ctrl+Shift+ArrowUp", run: () => arrange("front"), disabled: !has },
        { label: "ed.forward", shortcut: "Ctrl+ArrowUp", run: () => arrange("forward"), disabled: !has },
        { label: "ed.backward", shortcut: "Ctrl+ArrowDown", run: () => arrange("backward"), disabled: !has },
        { label: "ed.back", shortcut: "Ctrl+Shift+ArrowDown", run: () => arrange("back"), disabled: !has },
        "-",
        { label: "ed.selectAll", shortcut: "Ctrl+a", run: () => ((state.selection = elements().filter((e) => e.id).map((e) => e.id)), draw()) },
      ];
    },
    /** Redraws the selection (the stage was resized). */
    relayout: () => draw(),
    /** Saves at once (leaving the page). */
    flush,
  };
}

const toggle = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function rectOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** End point at the nearest multiple of 45° from `a`. */
function snapAngle(a, b) {
  const angle = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: a.x + Math.cos(angle) * length, y: a.y + Math.sin(angle) * length };
}

/** Distance from a point to a segment element. */
function distance(p, { x1 = 0, y1 = 0, x2 = 0, y2 = 0 }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - (x1 + t * dx), p.y - (y1 + t * dy));
}

function shifted(item, shift) {
  const element = structuredClone(item);
  if (LINES.has(element.type)) for (const key of ["x1", "y1", "x2", "y2"]) element[key] = (element[key] ?? 0) + shift;
  else if (element.x !== undefined) (element.x += shift), (element.y += shift);
  return element;
}

/** Clipboard of the editor, shared by the tabs (slides and elements). */
export function readClipboard() {
  try {
    return JSON.parse(localStorage.getItem(CLIPBOARD_KEY));
  } catch {
    return null;
  }
}

export function writeClipboard(value) {
  try {
    localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(value));
  } catch {}
}

/**
 * HTML of a written text, reduced to what a scene keeps: plain text, line breaks, bold,
 * italic, underline, indices and theme colours. The lines the browser wraps in <div> become
 * <br>, and the formulas stay as typed (`$…$`).
 */
export function clean(html) {
  const source = document.createElement("div");
  source.innerHTML = html;
  const walk = (node) => {
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        // A run of spaces (Tab writes four) keeps its width: all but the last become &nbsp;.
        out += child.data
          .replace(/\u00a0/g, " ")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/ {2,}/g, (run) => "&nbsp;".repeat(run.length - 1) + " ");
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      const inner = walk(child);
      const colour = tag === "span" && [...child.classList].find((name) => /^c-[\w-]+$/.test(name));
      if (tag === "br") out += "<br>";
      else if (tag === "div" || tag === "p" || tag === "li") out += (out && !out.endsWith("<br>") ? "<br>" : "") + inner;
      else if (INLINE[tag]) out += inner ? `<${INLINE[tag]}>${inner}</${INLINE[tag]}>` : "";
      else if (colour) out += inner ? `<span class="${colour}">${inner}</span>` : "";
      else out += inner;
    }
    return out;
  };
  return walk(source)
    .replace(/(<br>)+$/, "")
    .replace(/^\s+|\s+$/g, "");
}

/** Puts the caret where the user double-clicked, or at the end of the text. */
function caret(target, at) {
  const selection = getSelection();
  let range = at && document.caretRangeFromPoint?.(at.x, at.y);
  if (!range || !target.contains(range.startContainer)) {
    range = document.createRange();
    // In a list, the caret goes in the last item (typed text outside an item would be lost).
    range.selectNodeContents(target.tagName === "UL" ? (target.lastElementChild ?? target) : target);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}
