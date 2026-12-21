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
const TEXT_TYPES = new Set(["text", "bullets", "rect", "ellipse", "table"]);
/** A text box (not a title) or a list: the list button turns one into the other. */
const listable = (element) => (element.type === "text" && element.role !== "title") || element.type === "bullets";
/** Text whose height follows its content. */
const FLOWING = new Set(["text", "bullets"]);
const NEW_TEXT = { size: 40, w: 640 };
/** Smallest column and row of a table, and the look of a new one. */
const MIN_COL = 48;
const MIN_ROW = 36;
const NEW_TABLE = { col: 260, row: 76, width: 1500, size: 30 };
/** Width of the band along the frame of a selected table that moves it, in screen pixels. */
const TABLE_EDGE = 9;
/** The same band along a text, which a click elsewhere writes in. */
const TEXT_EDGE = 5;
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
  // `cells`: the cells chosen in the selected table, `{ id, r0, c0, r1, c1 }` (anchor and end).
  // `crop`: the image being cropped, `{ id, before, full }`, `full` being the whole image.
  const state = { on: false, tool: "select", selection: [], drag: null, hover: null, editing: null, cells: null, crop: null };
  const history = new Map();
  let lastNudge = 0;
  let saveTimer = null;
  let pending = -1;
  /** Saves being sent. */
  let saving = 0;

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
    saving += 1;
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
    } finally {
      saving -= 1;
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
    // A text selection of the page (Ctrl+A, a drag) goes away like the element selection.
    if (!state.editing) getSelection()?.removeAllRanges();
    document.body.classList.remove("ed-text-select");
    const p = point(event);
    if (state.crop && cropDown(event, p)) return;
    if (event.button === 2) {
      const element = hit(p);
      if (element && !state.selection.includes(element.id)) state.selection = expand([element.id]);
      if (!element) state.selection = [];
      // A right click in a table picks the cell under it, unless it is in the chosen ones.
      if (element?.type === "table") {
        const at = cellAt(element, p);
        if (!inRange(at)) state.cells = { id: element.id, r0: at.r, c0: at.c, r1: at.r, c1: at.c };
      }
      draw();
      return;
    }
    event.preventDefault();
    layer.setPointerCapture(event.pointerId);
    if (state.tool !== "select") {
      state.drag = { kind: "create", start: p, end: p, shift: event.shiftKey };
      return draw();
    }
    const grip = event.target.dataset.grip;
    if (grip) {
      const [element] = selected();
      const [axis, i] = grip.split(":");
      state.drag = { kind: "grip", axis, i: Number(i), id: element.id, before: structuredClone(element), grid: tableGrid(element), start: p, snapshot: record() };
      return;
    }
    const handle = event.target.dataset.handle;
    if (handle) {
      const [element] = selected();
      state.drag = { kind: "resize", handle, id: element.id, before: structuredClone(element), box: bounds(element), start: p, snapshot: record() };
      return;
    }
    const element = hit(p);
    // In a table already selected, a click picks a cell (Shift extends), and a drag a range.
    // Its frame still moves it.
    if (element?.type === "table" && state.selection.length === 1 && state.selection[0] === element.id && !onFrame(element, p)) {
      const at = cellAt(element, p);
      if (event.shiftKey && state.cells?.id === element.id) Object.assign(state.cells, { r1: at.r, c1: at.c });
      else state.cells = { id: element.id, r0: at.r, c0: at.c, r1: at.r, c1: at.c };
      state.drag = { kind: "cells", id: element.id };
      return draw();
    }
    if (element) {
      // A click on a text writes in it where it falls, once released without moving (a drag
      // still moves it). Its frame moves it, and a text of a group waits for its group to open.
      const alone = state.selection.length === 1 && state.selection[0] === element.id;
      const write = writesOnClick(element, p, alone) && !event.shiftKey ? { id: element.id, at: { x: event.clientX, y: event.clientY } } : null;
      // A click on an element of a group already selected picks that element alone (on release).
      const group = expand([element.id]);
      const member = group.length > 1 && group.every((id) => state.selection.includes(id)) && state.selection.length === group.length ? element.id : null;
      if (event.shiftKey) state.selection = state.selection.includes(element.id) ? state.selection.filter((id) => !group.includes(id)) : [...new Set([...state.selection, ...group])];
      else if (!state.selection.includes(element.id)) state.selection = group;
      const moving = selected();
      state.drag = moving.length
        ? { kind: "move", start: p, dx: 0, dy: 0, box: union(moving.map(bounds)), boxes: moving.map((e) => [e, bounds(e)]), snapshot: record(), member: event.shiftKey ? null : member, write }
        : null;
    } else if (!event.shiftKey && event.button === 0 && (state.drag = textDrag(event))) {
      // A drag from the text drawn by the slide's code (not an element) selects it, to copy it.
      state.selection = [];
    } else {
      if (!event.shiftKey) state.selection = [];
      state.drag = { kind: "marquee", start: p, end: p, base: [...state.selection] };
    }
    draw();
  });

  /** Text position under the pointer, seen through the editor's layer, or null off a text. */
  function caretAt(x, y) {
    layer.style.pointerEvents = "none";
    let caret = null;
    try {
      if (document.caretPositionFromPoint) {
        const position = document.caretPositionFromPoint(x, y);
        if (position) caret = { node: position.offsetNode, offset: position.offset };
      } else {
        const range = document.caretRangeFromPoint?.(x, y);
        if (range) caret = { node: range.startContainer, offset: range.startOffset };
      }
    } finally {
      layer.style.pointerEvents = "";
    }
    return caret?.node?.nodeType === Node.TEXT_NODE && stage.contains(caret.node) ? caret : null;
  }

  /** Text position under the pointer when it is on the lines of a text of the slide. */
  function textUnder(event) {
    const caret = caretAt(event.clientX, event.clientY);
    if (!caret) return null;
    // The nearest text is found even far from it: the pointer must be on its lines.
    const range = document.createRange();
    range.selectNodeContents(caret.node);
    const on = [...range.getClientRects()].some((r) => event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom);
    return on ? caret : null;
  }

  /** Starts a text selection when the press falls on a text of the slide, else returns null. */
  function textDrag(event) {
    const caret = textUnder(event);
    if (!caret) return null;
    document.body.classList.add("ed-text-select");
    getSelection().collapse(caret.node, caret.offset);
    return { kind: "text", anchor: caret };
  }

  layer.addEventListener("pointermove", (event) => {
    if (!state.on) return;
    const p = point(event);
    const drag = state.drag;
    if (!drag) {
      const element = state.tool === "select" ? hit(p) : null;
      if (element?.id !== state.hover) (state.hover = element?.id ?? null), draw();
      const alone = Boolean(element) && state.selection.length === 1 && state.selection[0] === element.id;
      const inTable = element?.type === "table" && alone && !onFrame(element, p);
      const onText = element && writesOnClick(element, p, alone);
      const onSlideText = !element && state.tool === "select" && textUnder(event);
      layer.style.cursor = state.tool !== "select" ? "crosshair" : inTable ? "cell" : onText || onSlideText ? "text" : element ? "move" : "default";
      return;
    }
    if (drag.kind === "cells") {
      const element = byId(drag.id);
      if (!element) return;
      const at = cellAt(element, p);
      if (at.r !== state.cells.r1 || at.c !== state.cells.c1) Object.assign(state.cells, { r1: at.r, c1: at.c }), draw();
      return;
    }
    if (drag.kind === "text") {
      const caret = caretAt(event.clientX, event.clientY);
      if (caret) getSelection().setBaseAndExtent(drag.anchor.node, drag.anchor.offset, caret.node, caret.offset);
      return;
    }
    if (drag.kind === "grip") return gripTo(p);
    if (drag.kind === "crop") return cropTo(p);
    if (drag.kind === "cropPan") return cropPan(p);
    if (drag.kind === "move") moveTo(p, event.shiftKey);
    else if (drag.kind === "resize") resizeTo(p, event.shiftKey);
    else if (drag.kind === "marquee") {
      drag.end = p;
      const box = rectOf(drag.start, p);
      const inside = expand(elements().filter((e) => e.id && intersects(bounds(e), box)).map((e) => e.id));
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
    else if (element?.type === "image") startCrop(element);
    else if (element?.type === "table") {
      const at = cellAt(element, point(event));
      state.selection = [element.id];
      startEdit(element, { cell: [at.r, at.c], at: { x: event.clientX, y: event.clientY } });
    } else if (element) startEdit(element, { at: { x: event.clientX, y: event.clientY } });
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
      if (!cancel && !drag.dx && !drag.dy && drag.write && byId(drag.write.id)) return startEdit(byId(drag.write.id), { at: drag.write.at });
      if (!cancel && !drag.dx && !drag.dy && drag.member) state.selection = [drag.member];
      if (cancel || (!drag.dx && !drag.dy)) return draw();
      remember(drag.snapshot);
      for (const [element, box] of drag.boxes) translate(element, box, drag.dx, drag.dy);
      changed();
    } else if (drag.kind === "resize" || drag.kind === "grip") {
      if (cancel || JSON.stringify(byId(drag.id)) === JSON.stringify(drag.before)) return draw();
      remember(drag.snapshot);
      changed();
    } else if (drag.kind === "create" && !cancel) create(drag);
    else if (drag.kind === "crop" || drag.kind === "cropPan") draw();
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
    if (element.w === undefined && element.type !== "table") element.w = Math.round(box.w);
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
      if (element.type === "table") fitTable(element, drag.before, b);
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
  function startEdit(element, { at = null, before = record(), cell = null } = {}) {
    if (!TEXT_TYPES.has(element.type)) return false;
    if (element.type === "table") return startCell(element, cell ?? (state.cells?.id === element.id ? [state.cells.r0, state.cells.c0] : [0, 0]), { at, before });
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

  /** Ends the writing: the text is cleaned and saved, an empty text box is removed (not an empty list). */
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
    if (element?.type === "table" && editing.cell) {
      const [r, c] = editing.cell;
      element.cells ??= [];
      element.cells[r] ??= [];
      element.cells[r][c] = clean(target.innerHTML);
    } else if (element) {
      if (element.type === "bullets") {
        // Empty bullets are kept, a list reduced to a single empty bullet is an empty list.
        const items = [...target.querySelectorAll(":scope > li")].map((li) => clean(li.innerHTML));
        element.items = items.length === 1 && !items[0] ? [] : items;
      }
      else element.html = clean(target.innerHTML);
      // An empty text box is removed, an empty list is kept to be filled later.
      const empty = element.type !== "bullets" && !element.html;
      if (empty && !keepEmpty && element.type === "text" && element.role !== "title") {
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
    if ((event.key === "Backspace" || event.key === "Delete") && removeEmptyBullet(event.key === "Delete")) {
      event.preventDefault();
      event.stopPropagation();
      return draw();
    }
    // In a table, Tab goes to the next cell (a new row after the last one), Shift+Tab back.
    if (event.key === "Tab" && state.editing?.cell && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      return nextCell(event.shiftKey ? -1 : 1);
    }
    // Tab indents by four spaces instead of moving the focus out of the text.
    if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.shiftKey) document.execCommand("insertText", false, "\u00a0".repeat(4));
    }
  }

  /**
   * Backspace or Delete in an empty bullet removes it, which browsers do unreliably after a
   * first deletion. The caret goes to the end of the bullet before (Backspace, or Delete in the
   * last one) or to the start of the next (Delete). The last bullet of the list stays.
   */
  function removeEmptyBullet(forward) {
    const selection = getSelection();
    const target = state.editing?.target;
    if (target?.tagName !== "UL" || !selection.rangeCount || !selection.isCollapsed) return false;
    const item = [...target.children].find((li) => li.contains(selection.anchorNode));
    if (!item || item.textContent.trim() || item.querySelector("img")) return false;
    if (target.children.length === 1) return true;
    const next = forward ? (item.nextElementSibling ?? item.previousElementSibling) : (item.previousElementSibling ?? item.nextElementSibling);
    const atStart = next === item.nextElementSibling;
    item.remove();
    const range = document.createRange();
    range.selectNodeContents(next);
    range.collapse(atStart);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  /** Pasted text arrives without its formatting. */
  function plainPaste(event) {
    event.preventDefault();
    document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
  }

  const typed = () => draw();

  // The words chosen in the text being written, kept for the toolbar, which takes the focus.
  document.addEventListener("selectionchange", () => {
    const editing = state.editing;
    const selection = getSelection();
    if (editing && selection.rangeCount && editing.target.contains(selection.anchorNode)) editing.range = selection.getRangeAt(0).cloneRange();
  });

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
      // The words chosen before a click in the toolbar (its size field takes the focus).
      if (editing.range) {
        getSelection().removeAllRanges();
        getSelection().addRange(editing.range);
      }
      const words = !getSelection().isCollapsed && editing.target.contains(getSelection().anchorNode);
      const flat = (text) => text.replace(/\s+/g, "");
      // All the words chosen: the style goes to the whole text, whose words drop their own.
      const all = words && flat(getSelection().toString()) === flat(editing.target.textContent);
      if (["bold", "italic", "underline"].includes(prop)) {
        if (!all) return document.execCommand(prop), onTool(state.tool);
        value = document.queryCommandState(prop) ? undefined : true;
        plain(editing.target, prop);
      }
      if (["color", "size", "font"].includes(prop) && all) editing.target.querySelectorAll("span").forEach((span) => unstyle(span, prop));
      else if (["color", "size", "font"].includes(prop) && words) return styleWords(prop, value), onTool(state.tool);
    }
    // In a table, the alignment goes to the cells written in or chosen.
    if ((prop === "align" || prop === "valign") && cellAlign(prop, value)) return onTool(state.tool);
    const list = editing ? [byId(editing.id)] : selected().filter((element) => TEXT_TYPES.has(element.type) || element.type === "tex");
    if (!list.length) return;
    if (!editing) remember();
    for (const element of list) {
      const table = element.type === "table" && (prop === "align" || prop === "valign");
      // A table centres its cells vertically by default: "top" is written out.
      const v = table && prop === "valign" && value === undefined ? "top" : value;
      if (v === undefined) delete element[prop];
      else element[prop] = v;
      // The whole table aligned: its cells drop their own alignment.
      if (table) setCellStyle(element, null, prop, undefined);
    }
    if (editing) {
      // The element keeps its editable text: only its style changes.
      const [element] = list;
      const whole = FLOWING.has(element.type) || element.type === "table";
      const holder = whole ? editing.node : editing.target.parentElement;
      textStyle(holder, whole ? element : { align: "center", ...element });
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
  /** Takes bold, italic or underline off the words of a text, which then follow their box. */
  function plain(target, prop) {
    const tags = { bold: "b, strong", italic: "i, em", underline: "u" }[prop];
    target.querySelectorAll(tags).forEach((node) => node.replaceWith(...node.childNodes));
    target.querySelectorAll("span").forEach((span) => {
      if (prop === "bold") span.classList.remove("nb"), (span.style.fontWeight = "");
      if (prop === "italic") span.classList.remove("ni"), (span.style.fontStyle = "");
      if (!span.classList.length && !span.getAttribute("style")?.trim()) span.replaceWith(...span.childNodes);
    });
  }

  /** Takes a word style (color, size or font) off a span, which goes when it has no other. */
  function unstyle(span, prop) {
    if (prop === "color") {
      [...span.classList].filter((name) => name.startsWith("c-") || name === "cc").forEach((name) => span.classList.remove(name));
      span.style.color = "";
    }
    if (prop === "size") span.classList.remove("fs"), (span.style.fontSize = "");
    if (prop === "font") span.classList.remove("f-serif", "f-display");
    if (!span.classList.length && !span.getAttribute("style")?.trim()) span.replaceWith(...span.childNodes);
  }

  /**
   * Styles the selected words on their own: a colour of the theme (`c-blue`), a size
   * (`<span class="fs" style="font-size: 56px">`) or a font of the theme (`f-display`). The
   * same style is first taken off the words inside, and the default ink removes the colour.
   */
  function styleWords(prop, value) {
    const range = getSelection().getRangeAt(0);
    const words = range.extractContents();
    words.querySelectorAll("span").forEach((span) => unstyle(span, prop));
    const span = document.createElement("span");
    // Ink is the default colour (no value): words in a box of another colour still need it.
    const box = state.editing && byId(state.editing.id)?.color;
    if (prop === "color" && value === undefined && box && box !== "ink") value = "ink";
    // A colour of the theme is a class, any other colour a `cc` span with its value.
    if (prop === "color" && value && !value.startsWith("#")) span.className = `c-${value}`;
    if (prop === "color" && value?.startsWith("#")) (span.className = "cc"), (span.style.color = value);
    if (prop === "size") (span.className = "fs"), (span.style.fontSize = `${value}px`);
    if (prop === "font") span.className = `f-${value ?? "serif"}`;
    span.appendChild(words);
    range.insertNode(span);
    getSelection().selectAllChildren(span);
    if (state.editing) state.editing.range = getSelection().getRangeAt(0).cloneRange();
    draw();
  }

  /** The element holding the caret (or the start of the chosen words) in the text being written. */
  function caretElement() {
    const live = getSelection().anchorNode;
    const node = live && state.editing.target.contains(live) ? live : state.editing?.range?.startContainer;
    const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return element && state.editing.target.contains(element) ? element : state.editing.target;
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
    // While writing, the style of the words where the caret is.
    const at = writing ? caretElement() : null;
    const own = (selector) => at?.closest(selector) && state.editing.target.contains(at.closest(selector)) ? at.closest(selector) : null;
    const painted = own("[class*='c-'], .cc");
    const colour = painted && (painted.classList.contains("cc") ? hex(painted.style.color) : [...painted.classList].find((name) => name.startsWith("c-"))?.slice(2));
    const font = own(".f-display, .f-serif");
    return {
      writing,
      type: element.type,
      listable: listable(element),
      font: font ? (font.classList.contains("f-display") ? "display" : "serif") : (element.font ?? "serif"),
      size: at ? Math.round(parseFloat(getComputedStyle(at).fontSize) || 40) : (element.size ?? Math.round(parseFloat(style?.fontSize) || 40)),
      bold: writing ? command("bold") : Boolean(element.bold),
      italic: writing ? command("italic") : Boolean(element.italic),
      underline: writing ? command("underline") : Boolean(element.underline),
      color: colour ?? element.color ?? "ink",
      align: cellOwn("align") ?? element.align ?? (FLOWING.has(element.type) || element.type === "table" ? "left" : "center"),
      valign: cellOwn("valign") ?? element.valign ?? (element.type === "table" ? "middle" : "top"),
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
      const box = element.type === "table" ? bounds(element) : null;
      const before = box && structuredClone(element);
      for (const [name, value] of Object.entries(patch)) {
        if (value === undefined || value === "" || value === null || Number.isNaN(value)) delete element[name];
        else element[name] = value;
      }
      if (box) fitTable(element, before, box);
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
      body: JSON.stringify({ name: file.name, data }), // the server names an unnamed file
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

  // ---------- tables ----------

  /**
   * Borders of the columns and rows of a table in stage pixels, measured on the slide (a row
   * grows with its text): `xs` has one more value than the columns, `ys` than the rows.
   */
  function tableGrid(element) {
    const node = nodeOf(element.id);
    const cols = element.cols ?? [];
    const rows = element.rows ?? [];
    if (!node) {
      const xs = [element.x ?? 0];
      for (const w of cols) xs.push(xs.at(-1) + w);
      const ys = [element.y ?? 0];
      for (const h of rows) ys.push(ys.at(-1) + h);
      return { xs, ys };
    }
    const cells = node.querySelectorAll(":scope > .el-cell");
    const left = node.offsetLeft;
    const top = node.offsetTop;
    const xs = cols.map((_, c) => left + cells[c].offsetLeft);
    xs.push(left + node.offsetWidth);
    const ys = rows.map((_, r) => top + cells[r * cols.length].offsetTop);
    ys.push(top + node.offsetHeight);
    return { xs, ys };
  }

  /** Cell under a stage point, the nearest one when the point is outside. */
  function cellAt(element, p) {
    const { xs, ys } = tableGrid(element);
    const index = (edges, v) => {
      for (let i = 1; i < edges.length - 1; i++) if (v < edges[i]) return i - 1;
      return edges.length - 2;
    };
    return { r: index(ys, p.y), c: index(xs, p.x) };
  }

  /** The chosen cells as row and column ranges. */
  function range() {
    const c = state.cells;
    return c && { r0: Math.min(c.r0, c.r1), r1: Math.max(c.r0, c.r1), c0: Math.min(c.c0, c.c1), c1: Math.max(c.c0, c.c1) };
  }

  const inRange = (at) => {
    const r = range();
    return Boolean(r) && at.r >= r.r0 && at.r <= r.r1 && at.c >= r.c0 && at.c <= r.c1;
  };

  /**
   * True when a click at `p` writes in a text box or a list: inside, off its frame, and for a
   * text of a group, once that text is selected alone.
   */
  function writesOnClick(element, p, alone) {
    if (!FLOWING.has(element.type) || (element.group && !alone)) return false;
    return !onFrame(element, p, TEXT_EDGE);
  }

  /** True on the band along the frame of a table, which moves it. */
  function onFrame(element, p, edge = TABLE_EDGE) {
    const b = bounds(element);
    const band = edge / scale();
    return p.x - b.x < band || b.x + b.w - p.x < band || p.y - b.y < band || b.y + b.h - p.y < band;
  }

  /**
   * The table was resized to `w`×`h` (or given them in the side panel): its columns and rows
   * take the new size in proportion, and the table keeps no size of its own.
   */
  function fitTable(element, before, box) {
    if (element.w !== undefined && box.w) {
      const k = element.w / box.w;
      element.cols = (before.cols ?? []).map((w) => Math.max(MIN_COL, Math.round(w * k)));
    }
    if (element.h !== undefined && box.h) {
      const k = element.h / box.h;
      element.rows = (before.rows ?? []).map((h) => Math.max(MIN_ROW, Math.round(h * k)));
    }
    delete element.w;
    delete element.h;
  }

  /**
   * Dragging a border: between two columns it shares their width, the last one changes the
   * width of the table. A row border changes the height of the row above it.
   */
  function gripTo(p) {
    const drag = state.drag;
    const element = byId(drag.id);
    const { before, grid, i } = drag;
    if (drag.axis === "col") {
      const cols = [...before.cols];
      let d = Math.round(p.x - drag.start.x);
      if (i < cols.length - 1) {
        d = Math.max(MIN_COL - cols[i], Math.min(cols[i + 1] - MIN_COL, d));
        cols[i] += d;
        cols[i + 1] -= d;
      } else cols[i] = Math.max(MIN_COL, cols[i] + d);
      element.cols = cols;
    } else {
      const rows = [...before.rows];
      // From the height the row shows, which its text may have made larger than its own.
      const shown = grid.ys[i + 1] - grid.ys[i];
      rows[i] = Math.max(MIN_ROW, Math.round(shown + p.y - drag.start.y));
      element.rows = rows;
    }
    redrawElement(element);
    draw();
  }

  /** Chosen cells and the borders that resize the columns and rows of the selected table. */
  function drawTable(element, add) {
    const { xs, ys } = tableGrid(element);
    const r = range();
    if (r) add("ed-cells", { x: xs[r.c0], y: ys[r.r0], w: xs[r.c1 + 1] - xs[r.c0], h: ys[r.r1 + 1] - ys[r.r0] });
    const grip = (kind, i, box) => (add(`ed-grip ${kind}`, box).dataset.grip = `${kind}:${i}`);
    xs.slice(1).forEach((x, i) => grip("col", i, { x, y: ys[0], w: 0, h: ys.at(-1) - ys[0] }));
    ys.slice(1).forEach((y, i) => grip("row", i, { x: xs[0], y, w: xs.at(-1) - xs[0], h: 0 }));
  }

  /** Writes in a cell of a table, `cell` being `[row, column]`. */
  function startCell(element, [r, c], { at, before }) {
    const node = nodeOf(element.id);
    const cellNode = node?.querySelector(`:scope > .el-cell[data-r="${r}"][data-c="${c}"]`);
    const target = cellNode?.querySelector(".el-cell-text");
    if (!target) return false;
    target.innerHTML = element.cells?.[r]?.[c] ?? "";
    node.classList.remove("ed-ghost");
    target.contentEditable = "true";
    state.editing = { id: element.id, index: position().index, node, target, before, cell: [r, c] };
    state.selection = [element.id];
    state.cells = { id: element.id, r0: r, c0: c, r1: r, c1: c };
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

  /** Tab while writing in a cell: the next one (a new row after the last), or the previous one. */
  function nextCell(direction) {
    const { id, cell } = state.editing;
    const element = byId(id);
    const width = element.cols.length;
    let k = cell[0] * width + cell[1] + direction;
    if (k < 0) k = 0;
    const grow = k >= element.rows.length * width;
    endEdit();
    if (grow) {
      remember();
      addRow(element, element.rows.length);
      changed();
    }
    startCell(byId(id), [Math.floor(k / width), k % width], { at: null, before: record() });
  }

  /** A new table of `rows`×`cols` in the middle of the stage, its first row as a header. */
  function insertTable(rows, cols) {
    const col = Math.round(Math.min(NEW_TABLE.col, NEW_TABLE.width / cols));
    const width = col * cols;
    const height = NEW_TABLE.row * rows;
    return insert({
      id: freshId("table"),
      type: "table",
      x: Math.round((NS_STAGE.w - width) / 2),
      y: Math.round(Math.max(MARGIN * 2, (NS_STAGE.h - height) / 2)),
      cols: Array(cols).fill(col),
      rows: Array(rows).fill(NEW_TABLE.row),
      cells: Array.from({ length: rows }, () => Array(cols).fill("")),
      size: NEW_TABLE.size,
    });
  }

  /** The selected table and its chosen cells (all of it when none are chosen). */
  function tableTarget() {
    const [element] = selected();
    if (state.selection.length !== 1 || element?.type !== "table") return null;
    const r = range() ?? { r0: 0, r1: element.rows.length - 1, c0: 0, c1: element.cols.length - 1 };
    return { element, ...r };
  }

  const cellsOf = (element) => (element.cells ??= element.rows.map(() => element.cols.map(() => "")));

  function addRow(element, at) {
    const cells = cellsOf(element);
    element.cellStyles?.splice(at, 0, element.cols.map(() => null));
    element.rows.splice(at, 0, element.rows[Math.max(0, Math.min(at, element.rows.length - 1))] ?? NEW_TABLE.row);
    cells.splice(at, 0, element.cols.map(() => ""));
  }

  /**
   * A new column next to the chosen ones, as wide as its neighbour. The table keeps its width
   * when that would make it cross the margin of the slide.
   */
  function addColumn(element, at) {
    const cells = cellsOf(element);
    const total = element.cols.reduce((a, b) => a + b, 0);
    element.cols.splice(at, 0, element.cols[Math.max(0, Math.min(at, element.cols.length - 1))]);
    for (const row of cells) row.splice(at, 0, "");
    for (const row of element.cellStyles ?? []) row.splice(at, 0, null);
    const room = NS_STAGE.w - MARGIN - (element.x ?? 0);
    const grown = element.cols.reduce((a, b) => a + b, 0);
    if (grown > room) {
      const k = Math.max(total, room) / grown;
      element.cols = element.cols.map((w) => Math.max(MIN_COL, Math.round(w * k)));
    }
  }

  /** Table operations of the right-click menu: `what` is one of TABLE_OPS. */
  function tableOp(what) {
    const target = tableTarget();
    if (!target) return false;
    const { element, r0, r1, c0, c1 } = target;
    remember();
    const cells = cellsOf(element);
    if (what === "rowAbove" || what === "rowBelow") {
      const at = what === "rowAbove" ? r0 : r1 + 1;
      addRow(element, at);
      state.cells = { id: element.id, r0: at, c0, r1: at, c1 };
    } else if (what === "colLeft" || what === "colRight") {
      const at = what === "colLeft" ? c0 : c1 + 1;
      addColumn(element, at);
      state.cells = { id: element.id, r0, c0: at, r1, c1: at };
    } else if (what === "deleteRows") {
      if (r1 - r0 + 1 >= element.rows.length) return removeSelected();
      element.rows.splice(r0, r1 - r0 + 1);
      cells.splice(r0, r1 - r0 + 1);
      element.cellStyles?.splice(r0, r1 - r0 + 1);
      state.cells = { id: element.id, r0: Math.min(r0, element.rows.length - 1), c0, r1: Math.min(r0, element.rows.length - 1), c1 };
    } else if (what === "deleteCols") {
      if (c1 - c0 + 1 >= element.cols.length) return removeSelected();
      element.cols.splice(c0, c1 - c0 + 1);
      for (const row of cells) row.splice(c0, c1 - c0 + 1);
      for (const row of element.cellStyles ?? []) row.splice(c0, c1 - c0 + 1);
      state.cells = { id: element.id, r0, c0: Math.min(c0, element.cols.length - 1), r1, c1: Math.min(c0, element.cols.length - 1) };
    } else if (what === "evenCols") {
      const part = element.cols.slice(c0, c1 + 1);
      const each = Math.round(part.reduce((a, b) => a + b, 0) / part.length);
      element.cols.splice(c0, part.length, ...part.map(() => each));
    } else if (what === "evenRows") {
      // From the heights the rows show, so that the table keeps its height.
      const { ys } = tableGrid(element);
      const each = Math.round((ys[r1 + 1] - ys[r0]) / (r1 - r0 + 1));
      for (let r = r0; r <= r1; r++) element.rows[r] = each;
    } else if (what === "clear") {
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (cells[r]) cells[r][c] = "";
    }
    changed();
    return true;
  }

  /** Keys on the chosen cells: arrows move (Shift extends), Enter or a letter writes. */
  function cellKey(event) {
    const element = byId(state.cells.id);
    const ctrl = event.ctrlKey || event.metaKey;
    const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (arrows[event.key] && !ctrl) {
      const [dr, dc] = arrows[event.key];
      const c = state.cells;
      const r = Math.max(0, Math.min(element.rows.length - 1, (event.shiftKey ? c.r1 : c.r0) + dr));
      const k = Math.max(0, Math.min(element.cols.length - 1, (event.shiftKey ? c.c1 : c.c0) + dc));
      state.cells = event.shiftKey ? { ...c, r1: r, c1: k } : { id: c.id, r0: r, c0: k, r1: r, c1: k };
      draw();
      return true;
    }
    if (event.key === "Escape") return (state.cells = null), draw(), true;
    if ((event.key === "Delete" || event.key === "Backspace") && !ctrl) return tableOp("clear");
    if (event.key === "Enter") return startCell(element, [state.cells.r0, state.cells.c0], { at: null, before: record() });
    if (event.key === "Tab") {
      const c = state.cells;
      const width = element.cols.length;
      const k = Math.max(0, Math.min(element.rows.length * width - 1, c.r0 * width + c.c0 + (event.shiftKey ? -1 : 1)));
      state.cells = { id: c.id, r0: Math.floor(k / width), c0: k % width, r1: Math.floor(k / width), c1: k % width };
      draw();
      return true;
    }
    // A letter typed on a cell replaces its text, as in a spreadsheet.
    if (event.key.length === 1 && !ctrl && !event.altKey) {
      const before = record();
      const [r, c] = [state.cells.r0, state.cells.c0];
      cellsOf(element)[r][c] = "";
      redrawElement(element);
      startCell(element, [r, c], { at: null, before });
      document.execCommand("insertText", false, event.key);
      return true;
    }
    return false;
  }

  /** Right-click items of a table (labels of i18n keys `ed.table.*`). */
  function tableItems() {
    const target = tableTarget();
    if (!target) return [];
    const { r0, r1, c0, c1 } = target;
    const rows = r1 - r0 + 1;
    const cols = c1 - c0 + 1;
    return [
      { label: "ed.table.rowAbove", run: () => tableOp("rowAbove") },
      { label: "ed.table.rowBelow", run: () => tableOp("rowBelow") },
      { label: "ed.table.colLeft", run: () => tableOp("colLeft") },
      { label: "ed.table.colRight", run: () => tableOp("colRight") },
      "-",
      { label: rows > 1 ? "ed.table.deleteRows" : "ed.table.deleteRow", run: () => tableOp("deleteRows") },
      { label: cols > 1 ? "ed.table.deleteCols" : "ed.table.deleteCol", run: () => tableOp("deleteCols") },
      "-",
      { label: "ed.table.evenCols", run: () => tableOp("evenCols"), disabled: cols < 2 },
      { label: "ed.table.evenRows", run: () => tableOp("evenRows"), disabled: rows < 2 },
      "-",
    ];
  }

  // ---------- alignment of table cells ----------

  /** Cells the alignment goes to: the one written in, or the chosen ones. */
  function alignedCells() {
    const editing = state.editing;
    if (editing?.cell) return { element: byId(editing.id), r0: editing.cell[0], r1: editing.cell[0], c0: editing.cell[1], c1: editing.cell[1] };
    const target = state.cells && tableTarget();
    return target && range() ? target : null;
  }

  /** Alignment of the first cell aligned on its own, if any (the toolbar shows it). */
  function cellOwn(prop) {
    const cells = alignedCells();
    return cells?.element.cellStyles?.[cells.r0]?.[cells.c0]?.[prop];
  }

  /**
   * Sets `prop` (align or valign) on the cells `r` of a table, or takes it off every cell
   * (`r` null, `value` undefined). An empty style is dropped, and so is an empty table of styles.
   */
  function setCellStyle(element, r, prop, value) {
    const rows = element.rows.length;
    const cols = element.cols.length;
    const styles = element.cellStyles ?? Array.from({ length: rows }, () => Array(cols).fill(null));
    const area = r ?? { r0: 0, r1: rows - 1, c0: 0, c1: cols - 1 };
    for (let i = area.r0; i <= area.r1; i++) {
      styles[i] ??= Array(cols).fill(null);
      for (let j = area.c0; j <= area.c1; j++) {
        const style = { ...(styles[i][j] ?? {}) };
        if (value === undefined) delete style[prop];
        else style[prop] = value;
        styles[i][j] = Object.keys(style).length ? style : null;
      }
    }
    if (styles.some((row) => row?.some(Boolean))) element.cellStyles = styles;
    else delete element.cellStyles;
  }

  /** Aligns the cells being written in or chosen. Returns false when no cell is concerned. */
  function cellAlign(prop, value) {
    const cells = alignedCells();
    if (!cells) return false;
    const { element } = cells;
    // A table centres its cells vertically by default: "top" must be written out.
    const v = prop === "valign" && value === undefined ? "top" : value;
    if (state.editing) {
      setCellStyle(element, cells, prop, v);
      const node = state.editing.target.parentElement;
      if (prop === "align") node.style.textAlign = v;
      else node.style.justifyContent = { top: "flex-start", middle: "center", bottom: "flex-end" }[v];
      draw();
      return true;
    }
    remember();
    setCellStyle(element, cells, prop, v);
    changed();
    return true;
  }

  // ---------- groups ----------

  /** The ids with every element of their groups. */
  function expand(ids) {
    const groups = new Set(ids.map((id) => byId(id)?.group).filter(Boolean));
    if (!groups.size) return ids;
    return [...new Set([...ids, ...elements().filter((e) => e.id && groups.has(e.group)).map((e) => e.id)])];
  }

  /** True when the selection is exactly one group. */
  function isGroup() {
    const list = selected();
    return list.length > 1 && Boolean(list[0].group) && list.every((e) => e.group === list[0].group) && expand([list[0].id]).length === list.length;
  }

  function freshGroup(used = new Set(elements().map((e) => e.group).filter(Boolean))) {
    let n = 1;
    while (used.has(`group${n}`)) n++;
    used.add(`group${n}`);
    return `group${n}`;
  }

  /** The selected elements become one group (Ctrl+Alt+G), which a click selects whole. */
  function group() {
    if (state.selection.length < 2 || isGroup()) return false;
    remember();
    const id = freshGroup();
    for (const element of selected()) element.group = id;
    changed();
    return true;
  }

  /** The groups of the selected elements are undone (Ctrl+Alt+Shift+G). */
  function ungroup() {
    const list = selected().filter((e) => e.group);
    if (!list.length) return false;
    remember();
    for (const element of list) delete element.group;
    changed();
    return true;
  }

  // ---------- cropping an image ----------

  /** The whole image of a cropped one, in stage pixels. */
  function fullImage(element) {
    const { l = 0, t = 0, r = 0, b = 0 } = element.crop ?? {};
    const w = element.w / (1 - l - r);
    const h = element.h / (1 - t - b);
    return { x: element.x - l * w, y: element.y - t * h, w, h };
  }

  /**
   * Crop mode (double-click on an image, or the right-click menu): the whole image shows
   * faded, its handles cut it and a drag inside slides it under the frame. Enter, Esc or a click
   * outside ends it.
   */
  function startCrop(element) {
    if (element?.type !== "image") return false;
    const node = nodeOf(element.id);
    const img = node?.tagName === "IMG" ? node : node?.querySelector("img");
    const before = record();
    const box = bounds(element);
    Object.assign(element, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) });
    // An image not cropped yet is first fitted to its box as it shows.
    if (!element.crop && img?.naturalWidth) {
      const ratio = img.naturalWidth / img.naturalHeight;
      const wide = ratio > element.w / element.h;
      if (element.fit === "cover") {
        const cut = wide ? (1 - element.w / (element.h * ratio)) / 2 : (1 - element.h / (element.w / ratio)) / 2;
        if (cut > 0.001) element.crop = wide ? { l: cut, r: cut } : { t: cut, b: cut };
      } else if (wide) {
        const h = element.w / ratio;
        Object.assign(element, { y: Math.round(element.y + (element.h - h) / 2), h: Math.round(h) });
      } else {
        const w = element.h * ratio;
        Object.assign(element, { x: Math.round(element.x + (element.w - w) / 2), w: Math.round(w) });
      }
      delete element.fit;
    }
    state.crop = { id: element.id, before, full: fullImage(element), src: img?.currentSrc || img?.src };
    state.selection = [element.id];
    redrawElement(element);
    draw();
    return true;
  }

  /** Ends the crop mode, saving the crop when it changed. */
  function endCrop() {
    const crop = state.crop;
    if (!crop) return;
    state.crop = null;
    if (JSON.stringify(JSON.parse(crop.before).scene) === JSON.stringify(scene())) return draw();
    remember(crop.before);
    changed();
  }

  /** The whole image again, in the place it had under the crop. */
  function resetCrop() {
    const [element] = selected();
    if (element?.type !== "image" || !element.crop) return false;
    if (state.crop) state.crop = null;
    remember();
    const full = fullImage(element);
    Object.assign(element, { x: Math.round(full.x), y: Math.round(full.y), w: Math.round(full.w), h: Math.round(full.h) });
    delete element.crop;
    changed();
    return true;
  }

  /** Writes the box of the cropped image and its crop from the whole image `full`. */
  function setCrop(element, box, full) {
    const round = (v) => Math.max(0, Math.round(v * 10000) / 10000);
    const crop = { l: round((box.x - full.x) / full.w), t: round((box.y - full.y) / full.h), r: round((full.x + full.w - box.x - box.w) / full.w), b: round((full.y + full.h - box.y - box.h) / full.h) };
    for (const key of Object.keys(crop)) if (!crop[key]) delete crop[key];
    Object.assign(element, { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) });
    if (Object.keys(crop).length) element.crop = crop;
    else delete element.crop;
    redrawElement(element);
    draw();
  }

  /** Pointer down in crop mode: a crop handle, a drag inside, or a click outside that ends it. */
  function cropDown(event, p) {
    const element = byId(state.crop.id);
    if (!element) return (state.crop = null), false;
    const handle = event.target.dataset.crop;
    if (event.button === 0 && handle) {
      event.preventDefault();
      layer.setPointerCapture(event.pointerId);
      state.drag = { kind: "crop", handle, box: { x: element.x, y: element.y, w: element.w, h: element.h } };
      return true;
    }
    const b = bounds(element);
    if (event.button === 0 && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      event.preventDefault();
      layer.setPointerCapture(event.pointerId);
      state.drag = { kind: "cropPan", start: p, full: { ...state.crop.full } };
      return true;
    }
    endCrop();
    return false;
  }

  /** A crop handle moves a side of the frame, within the whole image. */
  function cropTo(p) {
    const element = byId(state.crop.id);
    const full = state.crop.full;
    const b = state.drag.box;
    const h = state.drag.handle;
    let left = b.x;
    let top = b.y;
    let right = b.x + b.w;
    let bottom = b.y + b.h;
    if (h.includes("w")) left = Math.max(full.x, Math.min(p.x, right - MIN_SIZE));
    if (h.includes("e")) right = Math.min(full.x + full.w, Math.max(p.x, left + MIN_SIZE));
    if (h.includes("n")) top = Math.max(full.y, Math.min(p.y, bottom - MIN_SIZE));
    if (h.includes("s")) bottom = Math.min(full.y + full.h, Math.max(p.y, top + MIN_SIZE));
    setCrop(element, { x: left, y: top, w: right - left, h: bottom - top }, full);
  }

  /** A drag inside slides the image under the frame, which stays covered. */
  function cropPan(p) {
    const element = byId(state.crop.id);
    const start = state.drag.full;
    const full = { ...start };
    full.x = Math.min(element.x, Math.max(element.x + element.w - full.w, start.x + p.x - state.drag.start.x));
    full.y = Math.min(element.y, Math.max(element.y + element.h - full.h, start.y + p.y - state.drag.start.y));
    state.crop.full = full;
    setCrop(element, { x: element.x, y: element.y, w: element.w, h: element.h }, full);
  }

  /** The whole image faded behind, and the handles of the frame. */
  function drawCrop(element, add) {
    const full = state.crop.full;
    const ghost = add("ed-crop-full", full);
    if (state.crop.src) ghost.style.backgroundImage = `url("${state.crop.src}")`;
    const b = { x: element.x, y: element.y, w: element.w, h: element.h };
    add("ed-box", b);
    for (const handle of HANDLES) {
      const x = b.x + (handle.includes("w") ? 0 : handle.includes("e") ? b.w : b.w / 2);
      const y = b.y + (handle.includes("n") ? 0 : handle.includes("s") ? b.h : b.h / 2);
      add(`ed-handle crop ${handle}`, { x, y, w: 0, h: 0 }).dataset.crop = handle;
    }
  }

  /** Right-click items of a selected image. */
  function imageItems() {
    const list = selected();
    if (list.length !== 1 || list[0].type !== "image") return [];
    return [
      { label: "ed.crop", run: () => startCrop(list[0]) },
      { label: "ed.cropReset", run: resetCrop, disabled: !list[0].crop },
    ];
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
    if (state.crop && !(state.selection.length === 1 && state.selection[0] === state.crop.id)) endCrop();
    // The chosen cells belong to the table selected alone, and stay inside it.
    if (state.cells && !(state.selection.length === 1 && state.selection[0] === state.cells.id && byId(state.cells.id))) state.cells = null;
    if (state.cells) {
      const element = byId(state.cells.id);
      const last = { r: (element.rows?.length ?? 1) - 1, c: (element.cols?.length ?? 1) - 1 };
      for (const k of ["r0", "r1"]) state.cells[k] = Math.max(0, Math.min(state.cells[k], last.r));
      for (const k of ["c0", "c1"]) state.cells[k] = Math.max(0, Math.min(state.cells[k], last.c));
    }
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
    if (hover && !state.drag) add("ed-hover", union(expand([hover.id]).map(byId).filter(Boolean).map(bounds)));
    const list = selected();
    for (const element of list) {
      const b = bounds(element);
      const box = { ...b, x: b.x + offset.dx, y: b.y + offset.dy };
      if (!isLine(element)) add("ed-box", box);
    }
    if (state.crop && list.length === 1 && list[0].id === state.crop.id) drawCrop(list[0], add);
    else if (list.length === 1 && !(state.drag?.kind === "move")) {
      const [element] = list;
      if (isLine(element)) {
        for (const [handle, x, y] of [["p1", element.x1, element.y1], ["p2", element.x2, element.y2]]) {
          const node = add("ed-handle round", { x, y, w: 0, h: 0 });
          node.dataset.handle = handle;
        }
        add("ed-line-box", bounds(element));
      } else {
        const b = bounds(element);
        if (element.type === "table" && !state.editing) drawTable(element, add);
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
    // The pasted elements form groups of their own.
    const groups = new Map();
    const used = new Set(elements().map((e) => e.group).filter(Boolean));
    const added = clip.items.map((item) => {
      const element = structuredClone(item);
      if (element.group) {
        if (!groups.has(element.group)) groups.set(element.group, freshGroup(used));
        element.group = groups.get(element.group);
      }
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
      if (state.crop && !active) endCrop();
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
    insertTable,
    startCrop: () => selected().length === 1 && startCrop(selected()[0]),
    resetCrop,
    /** The slides were read again: the selection belonged to the previous slide. */
    rebuild() {
      clearTimeout(saveTimer);
      saveTimer = null;
      state.selection = [];
      state.hover = null;
    },
    /** True while an element is being changed or saved: the slides are not read again yet. */
    busy: () => Boolean(state.editing || state.drag || state.crop || saveTimer || saving),
    /**
     * These files changed on disk: an unsaved change of the same file is dropped, so that it
     * does not overwrite the new content, and so are its undo steps.
     */
    release(changed) {
      const files = (index) => [entries[index]?.src, entries[index]?.overlay];
      if (files(position().index).some(changed)) {
        endEdit();
        endCrop();
        state.drag = null;
      }
      if (saveTimer && files(pending).some(changed)) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      for (const entry of entries) if ([entry.src, entry.overlay].some(changed)) history.delete(entry.src);
    },
    /** Element keys. Returns true when the key is consumed. */
    handleKey(event) {
      if (!state.on) return false;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const has = state.selection.length > 0;
      if (state.crop) {
        if (event.key === "Escape" || event.key === "Enter") return endCrop(), true;
        if (!ctrl) return false;
      }
      if (state.cells && !ctrl && cellKey(event)) return true;
      if (ctrl && event.altKey && event.code === "KeyG") return event.shiftKey ? ungroup() : group();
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
      // A table selected alone: Tab picks its first cell.
      if (tableTarget() && event.key === "Tab" && !ctrl && !event.shiftKey && !state.cells) {
        return (state.cells = { id: state.selection[0], r0: 0, c0: 0, r1: 0, c1: 0 }), draw(), true;
      }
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
        ...tableItems(),
        { label: "ed.cut", shortcut: "Ctrl+x", run: () => copy(true), disabled: !has },
        { label: "ed.copy", shortcut: "Ctrl+c", run: () => copy(), disabled: !has },
        { label: "ed.paste", shortcut: "Ctrl+v", run: paste, disabled: readClipboard()?.kind !== "elements" },
        { label: "ed.duplicateEl", shortcut: "Ctrl+d", run: duplicate, disabled: !has },
        { label: "ed.deleteEl", shortcut: "Delete", run: removeSelected, disabled: !has },
        "-",
        { label: "ed.group", shortcut: "Ctrl+Alt+g", run: group, disabled: state.selection.length < 2 || isGroup() },
        { label: "ed.ungroup", shortcut: "Ctrl+Alt+Shift+g", run: ungroup, disabled: !selected().some((e) => e.group) },
        ...imageItems(),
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


function rectOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** `#rrggbb` of a CSS colour as the browser writes it (`rgb(…)`), or null. */
export function hex(value) {
  if (/^#[0-9a-f]{6}$/i.test(value ?? "")) return value.toLowerCase();
  const parts = String(value ?? "").match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return parts ? `#${parts.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}` : null;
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
  // A span whose only content is another span becomes one span with both styles.
  for (const span of [...source.querySelectorAll("span")].reverse()) {
    const [only] = span.childNodes;
    if (span.childNodes.length !== 1 || only.nodeName !== "SPAN") continue;
    const inner = only.classList;
    // The inner style wins: a colour, size or font class of the outer one is replaced.
    for (const prefix of ["c-", "f-"]) if ([...inner].some((name) => name.startsWith(prefix))) [...span.classList].filter((name) => name.startsWith(prefix)).forEach((name) => span.classList.remove(name));
    if (inner.contains("cc")) span.classList.remove("cc");
    if ([...inner].some((name) => name.startsWith("c-"))) span.style.color = "";
    span.classList.add(...inner);
    if (only.style.fontSize) span.style.fontSize = only.style.fontSize;
    if (only.style.color) span.style.color = only.style.color;
    if (only.style.fontWeight) span.style.fontWeight = only.style.fontWeight;
    if (only.style.fontStyle) span.style.fontStyle = only.style.fontStyle;
    span.replaceChildren(...only.childNodes);
  }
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
      // Words sized (`fs`) or set in a font of the theme (`f-display`) by the toolbar.
      const size = tag === "span" && child.classList.contains("fs") && Math.round(parseFloat(child.style.fontSize));
      const font = tag === "span" && [...child.classList].find((name) => name === "f-display" || name === "f-serif");
      const custom = tag === "span" && !colour && child.classList.contains("cc") && hex(child.style.color);
      // Words taken out of the bold or italic of their box (the browser writes `font-weight: normal`).
      const light = tag === "span" && (child.classList.contains("nb") || ["normal", "400"].includes(child.style.fontWeight));
      const upright = tag === "span" && (child.classList.contains("ni") || child.style.fontStyle === "normal");
      if (tag === "br") out += "<br>";
      else if (tag === "div" || tag === "p" || tag === "li") out += (out && !out.endsWith("<br>") ? "<br>" : "") + inner;
      else if (INLINE[tag]) out += inner ? `<${INLINE[tag]}>${inner}</${INLINE[tag]}>` : "";
      else if (colour || custom || size > 0 || font || light || upright) {
        const classes = [colour, custom && "cc", size > 0 && "fs", font, light && "nb", upright && "ni"].filter(Boolean).join(" ");
        const style = [custom && `color: ${custom}`, size > 0 && `font-size: ${size}px`].filter(Boolean).join("; ");
        out += inner ? `<span class="${classes}"${style ? ` style="${style}"` : ""}>${inner}</span>` : "";
      }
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
