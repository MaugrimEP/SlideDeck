/**
 * Edit mode (`e` key): circle things with a marker, drop notes and write a general note
 * per slide. Feedback is saved to `feedback.json` next to `index.html` (through
 * tools/serve.py), then read by tools/review.py.
 *
 * Each annotation, and the slide note, can be sent to the agent configured in agent.json
 * (tools/agent.py). The panel follows its output and lets the user reply. An item whose
 * agent is done leaves the slide and sinks to the "Done" group, until the user replies.
 */
import { keyLabel, t } from "./i18n.js";
import { exported, loadStyle, settings } from "./ui.js";

const NS = "http://www.w3.org/2000/svg";
const PANEL_WIDTH = 380;
const PANEL_MIN = 300;
const PANEL_MAX = 0.7; // fraction of the window width
const WIDTH_KEY = "deck-review-width";
const SAVE_DELAY = 300;
const MIN_STEP = 4;
const MAX_TARGETS = 6;
const TOOLS = { v: "select", p: "pen", r: "rect", n: "note", x: "erase" };
const MAX_QUOTE = 300;
const ACTIVE_KEY = "deck-review-active";
const AGENT_POLL = 1500;
const AGENT_LOG = 60;
const CHOICE_KEY = "deck-agent-choice";

export function createReview(stage, { names, goto, onLayout, onChange = () => {} }) {
  const url = new URL("__feedback", location.href);
  const localKey = `deck-feedback:${url.pathname}`;
  const state = { active: false, overlay: false, tool: "pen", index: 0, step: 0, steps: 1 };
  let data = empty();
  let history = [];
  let saveTimer = null;
  let writing = Promise.resolve();
  let live = null;
  const agentUrl = (action = "") => new URL(`__agents${action ? `/${action}` : ""}`, location.href);
  const agents = { available: false, list: [], default: "", jobs: new Map(), signature: "" };
  // Last agent, and model and effort per agent, picked under an item (kept in this browser).
  let choice = { agent: "", models: {}, efforts: {} };
  try {
    choice = { ...choice, ...JSON.parse(localStorage.getItem(CHOICE_KEY) || "{}") };
  } catch {}
  let opened = null;
  const drafts = {};
  let panelWidth = PANEL_WIDTH;
  try {
    panelWidth = Number(localStorage.getItem(WIDTH_KEY)) || PANEL_WIDTH;
  } catch {}

  loadStyle("review.css");

  const layer = svgNode("svg", { class: "review-layer", viewBox: "0 0 1920 1080" });
  stage.appendChild(layer);
  const panel = buildPanel();
  document.body.appendChild(panel);
  const grip = buildGrip();
  document.body.appendChild(grip);
  applyWidth(panelWidth);

  // ---------- data ----------

  function empty() {
    return { version: 1, slides: {} };
  }

  function entry(create = false) {
    const key = String(state.index + 1);
    if (!data.slides[key] && create) data.slides[key] = { name: names[state.index] || "", note: "", steps: {} };
    return data.slides[key];
  }

  function items(create = false) {
    const slide = entry(create);
    if (!slide) return [];
    const key = String(state.step + 1);
    if (!slide.steps[key] && create) slide.steps[key] = [];
    return slide.steps[key] ?? [];
  }

  function prune() {
    for (const [key, slide] of Object.entries(data.slides)) {
      for (const [step, list] of Object.entries(slide.steps)) if (!list.length) delete slide.steps[step];
      if (!Object.keys(slide.steps).length && !slide.note.trim()) delete data.slides[key];
    }
  }

  function snapshot() {
    history.push(JSON.stringify(data));
    if (history.length > 100) history.shift();
  }

  function undo() {
    if (!history.length) return;
    data = JSON.parse(history.pop());
    save();
    render();
  }

  function add(annotation) {
    snapshot();
    items(true).push(annotation);
    save();
    render();
    panel.querySelector(".rv-list li:last-child input")?.focus();
  }

  function remove(i) {
    snapshot();
    const [gone] = items().splice(i, 1);
    if (gone?.agent) post("forget", { id: gone.agent });
    save();
    render();
  }

  async function load() {
    // Exported page (file://, no server): only the browser's own feedback exists.
    const served = !exported() && location.protocol.startsWith("http");
    try {
      if (!served) throw new Error("no server");
      const response = await fetch(url, { cache: "no-store" });
      if (response.ok) {
        data = { ...empty(), ...(await response.json()) };
        return;
      }
    } catch {}
    try {
      const raw = localStorage.getItem(localKey);
      data = raw ? { ...empty(), ...JSON.parse(raw) } : empty();
    } catch {}
  }

  /** Reads feedback.json again (tools/review.py --clear), unless something is being written. */
  async function reload() {
    await writing;
    if (saveTimer !== null || panel.contains(document.activeElement)) return;
    const before = JSON.stringify(data);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return;
      const next = { ...empty(), ...(await response.json()) };
      if (JSON.stringify(data) !== before || JSON.stringify(next) === before) return;
      data = next;
    } catch {
      return;
    }
    history = [];
    onChange();
    render();
  }

  function serialize() {
    prune();
    return JSON.stringify({ ...data, updated: new Date().toISOString() }, null, 2);
  }

  function save() {
    onChange();
    clearTimeout(saveTimer);
    setStatus(t("review.saving"));
    saveTimer = setTimeout(() => (writing = flush()), SAVE_DELAY);
  }

  /** Writes to disk, and the browser keeps a copy only if the server refuses. */
  async function flush() {
    saveTimer = null;
    const body = serialize();
    try {
      if (exported() || !location.protocol.startsWith("http")) throw new Error("no server");
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (!response.ok) throw new Error(response.statusText);
      localStorage.removeItem(localKey);
      setStatus(t("review.saved"));
    } catch {
      try {
        localStorage.setItem(localKey, body);
      } catch {}
      setStatus(t("review.local"), true);
    }
  }

  addEventListener("pagehide", () => {
    if (saveTimer === null) return;
    clearTimeout(saveTimer);
    if (!exported() && location.protocol.startsWith("http")) navigator.sendBeacon(url, new Blob([serialize()], { type: "application/json" }));
    else flush();
  });

  // ---------- locating the targeted elements ----------

  function currentSlide() {
    return [...stage.querySelectorAll(".slide:not(.leaving)")].at(-1);
  }

  function toStage(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    const scale = rect.width / 1920;
    return [(clientX - rect.left) / scale, (clientY - rect.top) / scale];
  }

  function toClient(x, y) {
    const rect = stage.getBoundingClientRect();
    const scale = rect.width / 1920;
    return [rect.left + x * scale, rect.top + y * scale];
  }

  function stageBox(el) {
    const r = el.getBoundingClientRect();
    const [x, y] = toStage(r.left, r.top);
    const scale = stage.getBoundingClientRect().width / 1920;
    return { x, y, w: r.width / scale, h: r.height / scale };
  }

  function visible(el, slide) {
    for (let node = el; node && node !== slide; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.05) return false;
    }
    return true;
  }

  const insideFormula = (el) => Boolean(el.parentElement?.closest(".katex")) || Boolean(el.closest("defs"));

  /** Visible elements inside the circled area, keeping only the outermost ones. */
  function boxTargets(box) {
    const slide = currentSlide();
    if (!slide) return [];
    const zone = (box.w + 1) * (box.h + 1);
    const hits = [...slide.querySelectorAll("*")]
      .filter((el) => !insideFormula(el))
      .map((el) => [el, stageBox(el)])
      .filter(([el, b]) => {
        const area = (b.w + 1) * (b.h + 1);
        return (b.w || b.h) && area <= zone * 1.2 && overlap(b, box) >= 0.7 * area && visible(el, slide);
      });
    const chosen = new Set(hits.map(([el]) => el));
    if (!hits.length) return pointTargets(...toClient(box.x + box.w / 2, box.y + box.h / 2));
    return hits
      .filter(([el]) => {
        for (let node = el.parentElement; node && node !== slide; node = node.parentElement) if (chosen.has(node)) return false;
        return true;
      })
      .sort(([, a], [, b]) => b.w * b.h - a.w * a.h)
      .slice(0, MAX_TARGETS)
      .map(([el, b]) => describe(el, b));
  }

  /** Elements under the point, from the deepest to the widest. */
  function pointTargets(clientX, clientY) {
    const slide = currentSlide();
    if (!slide) return [];
    const seen = new Set();
    for (let el of document.elementsFromPoint(clientX, clientY)) {
      el = el.closest(".katex") ?? el;
      if (el === slide || !slide.contains(el) || insideFormula(el) || !visible(el, slide)) continue;
      const box = stageBox(el);
      if (box.w * box.h < 0.4 * 1920 * 1080) seen.add(el);
    }
    return [...seen].slice(0, 3).map((el) => describe(el, stageBox(el)));
  }

  // ---------- drawing ----------

  function render() {
    renderLayer();
    renderPanel();
  }

  function renderLayer() {
    layer.replaceChildren();
    layer.classList.toggle("on", state.active || state.overlay);
    layer.classList.toggle("editing", state.active);
    layer.dataset.tool = state.tool;
    if (!state.active && !state.overlay) return;
    const slide = entry();
    if (slide && state.active) {
      for (const [key, list] of Object.entries(slide.steps)) {
        if (Number(key) - 1 < state.step) list.forEach((a, i) => handled(a) || drawItem(a, `${key}.${i + 1}`, -1));
      }
    }
    items().forEach((a, i) => handled(a) || drawItem(a, String(i + 1), i));
  }

  function drawItem(annotation, text, index) {
    const group = svgNode("g", { class: index < 0 ? "rv-item faded" : "rv-item" }, layer);
    if (index >= 0) group.dataset.index = index;
    if (annotation.kind === "stroke") {
      const points = parsePoints(annotation.points);
      const d = pathData(points);
      svgNode("path", { d, class: "rv-hit" }, group);
      svgNode("path", { d, class: "rv-ink" }, group);
      marker(group, points[0], text, 17);
    } else marker(group, annotation.at, text, 24);
  }

  function marker(group, [x, y], text, r) {
    svgNode("circle", { cx: x, cy: y, r, class: "rv-badge" }, group);
    const label = svgNode("text", { x, y: y + 1, class: "rv-badge-text", style: `font-size: ${r * (text.length > 2 ? 0.8 : 1.15)}px` }, group);
    label.textContent = text;
  }

  layer.addEventListener("pointerdown", (event) => {
    if (!state.active || event.button !== 0) return;
    event.preventDefault();
    const point = toStage(event.clientX, event.clientY);
    if (state.tool === "pen") {
      layer.setPointerCapture(event.pointerId);
      live = { points: [point], path: svgNode("path", { class: "rv-ink", d: pathData([point]) }, layer) };
    } else if (state.tool === "rect") {
      // A rectangle is saved as a closed stroke: tools/review.py and the agents read it as one.
      layer.setPointerCapture(event.pointerId);
      live = { start: point, points: [point], path: svgNode("path", { class: "rv-ink", d: pathData([point]) }, layer) };
    } else if (state.tool === "note") {
      add({ kind: "note", at: point.map(Math.round), note: "", targets: pointTargets(event.clientX, event.clientY) });
    } else {
      const item = event.target.closest?.(".rv-item[data-index]");
      if (item) remove(Number(item.dataset.index));
    }
  });

  layer.addEventListener("pointermove", (event) => {
    if (!live) return;
    const point = toStage(event.clientX, event.clientY);
    if (live.start) {
      live.points = rectPoints(live.start, point);
      return live.path.setAttribute("d", pathData(live.points));
    }
    const last = live.points.at(-1);
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_STEP) return;
    live.points.push(point);
    live.path.setAttribute("d", pathData(live.points));
  });

  const endStroke = () => {
    if (!live) return;
    const points = live.points.map((p) => p.map(Math.round));
    live = null;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    if (points.length < 3 || Math.max(box.w, box.h) < 12) return renderLayer();
    add({ kind: "stroke", points: points.map((p) => p.join(",")).join(" "), box: [box.x, box.y, box.w, box.h], note: "", targets: boxTargets(box) });
  };
  layer.addEventListener("pointerup", endStroke);
  layer.addEventListener("pointercancel", endStroke);

  // The select tool lets the mouse through to the slide (the layer ignores it): text selected
  // there becomes an annotation framing it, which quotes the words for the agent.
  let lastQuote = "";
  addEventListener("pointerup", () => {
    if (!state.active || state.tool !== "select") return;
    const selection = getSelection();
    const quote = selection.toString().replace(/\s+/g, " ").trim();
    const slide = currentSlide();
    if (!quote || !selection.rangeCount || !slide?.contains(selection.anchorNode)) return;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const [x1, y1] = toStage(rect.left, rect.top).map((v) => Math.round(v) - 6);
    const [x2, y2] = toStage(rect.right, rect.bottom).map((v) => Math.round(v) + 6);
    const key = `${quote}@${x1},${y1}`;
    if (key === lastQuote) return;
    lastQuote = key;
    const box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    const points = rectPoints([x1, y1], [x2, y2]);
    add({ kind: "stroke", quote: quote.slice(0, MAX_QUOTE), points: points.map((p) => p.join(",")).join(" "), box: [box.x, box.y, box.w, box.h], note: "", targets: boxTargets(box) });
  });

  // ---------- panel ----------

  /** Clamps and applies the panel width (the stage shrinks to make room). */
  function applyWidth(width) {
    panelWidth = Math.round(Math.max(PANEL_MIN, Math.min(width, innerWidth * PANEL_MAX)));
    document.documentElement.style.setProperty("--review-panel-w", `${panelWidth}px`);
  }

  /** Handle on the left edge of the panel: drag to resize, double-click to reset. */
  function buildGrip() {
    const node = document.createElement("div");
    node.className = "review-grip";
    node.title = t("review.resize");
    let frame = 0;
    const relayout = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => state.active && onLayout());
    };
    const store = () => {
      try {
        localStorage.setItem(WIDTH_KEY, String(panelWidth));
      } catch {}
    };
    node.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      node.setPointerCapture(event.pointerId);
      const startX = event.clientX;
      const startWidth = panelWidth;
      document.body.classList.add("review-resizing");
      const move = (e) => {
        applyWidth(startWidth + startX - e.clientX);
        relayout();
      };
      const end = () => {
        node.removeEventListener("pointermove", move);
        node.removeEventListener("pointerup", end);
        node.removeEventListener("pointercancel", end);
        document.body.classList.remove("review-resizing");
        store();
      };
      node.addEventListener("pointermove", move);
      node.addEventListener("pointerup", end);
      node.addEventListener("pointercancel", end);
    });
    node.addEventListener("dblclick", () => {
      applyWidth(PANEL_WIDTH);
      store();
      relayout();
    });
    // A narrower window may leave the panel too wide.
    addEventListener("resize", () => applyWidth(panelWidth));
    return node;
  }

  function buildPanel() {
    const node = document.createElement("aside");
    node.className = "review-panel";
    // Hidden until review.css is loaded.
    node.style.display = "none";
    node.innerHTML = `
      <header><strong>${t("review.title")}</strong><span class="rv-where"></span></header>
      <div class="rv-name"></div>
      <div class="rv-tools">
        ${Object.entries(TOOLS).map(([key, tool]) => `<button data-tool="${tool}">${t(`review.${tool}`)} <kbd>${key.toUpperCase()}</kbd></button>`).join("")}
        <button data-action="undo">${t("review.undo")} <kbd>Ctrl Z</kbd></button>
      </div>
      <label for="rv-note">${t("review.slideNote")}</label>
      <textarea id="rv-note" class="rv-note" rows="4" placeholder="${t("review.slideNotePlaceholder")}"></textarea>
      <div class="rv-note-agent"></div>
      <label>${t("review.items")}</label>
      <ol class="rv-list"></ol>
      <p class="rv-empty">${t("review.empty")}</p>
      <label class="rv-done-label">${t("review.doneItems")}</label>
      <ol class="rv-list rv-done"></ol>
      <label class="rv-agents-label">${t("review.agents")}<button data-action="clear-done">${t("review.agent.clearDone")}</button></label>
      <div class="rv-agents"></div>
      <label>${t("review.index")}</label>
      <div class="rv-index"></div>
      <footer>
        <span class="rv-status"></span>
        <button data-action="close">${t("review.quit")} <kbd>${keyLabel(settings.shortcuts.edit[0] ?? "e")}</kbd></button>
      </footer>`;
    node.addEventListener("mousedown", (event) => {
      if (event.target.closest("button")) event.preventDefault();
    });
    node.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.tool) setTool(button.dataset.tool);
      else if (button.dataset.action === "undo") undo();
      else if (button.dataset.action === "close") toggle(false);
      else if (button.dataset.action === "clear-done") dismiss([...agents.jobs.values()].filter((j) => j.status === "done").map((j) => j.id));
      else if (button.dataset.forget) dismiss([button.dataset.forget]);
      else if (button.dataset.remove) remove(Number(button.dataset.remove));
      else if (button.dataset.send !== undefined) sendItem(button.dataset.send);
      else if (button.dataset.open) {
        opened = opened === button.dataset.open ? null : button.dataset.open;
        renderPanel();
      } else if (button.dataset.reply) replyTo(button.dataset.reply);
      else if (button.dataset.stop) post("stop", { id: button.dataset.stop }).then(pollAgents);
      else if (button.dataset.goto) {
        const [slide, step] = button.dataset.goto.split(".").map(Number);
        const job = button.dataset.job;
        if (job) opened = job;
        // The slide of an old job may have been deleted since.
        if (slide <= names.length) goto(slide - 1, step - 1);
        if (job) {
          renderPanel();
          panel.querySelector(`.rv-agent[data-job="${job}"]`)?.scrollIntoView({ block: "nearest" });
        }
      }
    });
    node.addEventListener("focusin", (event) => {
      if (event.target.matches("input, textarea")) snapshot();
    });
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.dataset.draft) return replyTo(event.target.dataset.draft);
      if (event.key === "Escape" || (event.key === "Enter" && event.target.matches("input"))) event.target.blur();
    });
    node.addEventListener("change", (event) => {
      if (event.target.dataset.pick) pick(event.target.dataset.pick, event.target.value);
    });
    node.addEventListener("input", (event) => {
      const target = event.target;
      if (target.dataset.draft) return void (drafts[target.dataset.draft] = target.value);
      if (target.matches(".rv-note")) entry(true).note = target.value;
      else if (target.dataset.item !== undefined) items()[Number(target.dataset.item)].note = target.value;
      else return;
      save();
      renderIndex();
      if (target.matches(".rv-note")) renderNoteAgent();
    });
    return node;
  }

  function renderPanel() {
    document.body.classList.toggle("reviewing", state.active);
    if (!state.active) return;
    panel.querySelector(".rv-where").textContent = t("review.where", { slide: state.index + 1, slides: names.length, step: state.step + 1, steps: state.steps });
    panel.querySelector(".rv-name").textContent = names[state.index] ? `${names[state.index]}()` : "";
    panel.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === state.tool));
    const note = panel.querySelector(".rv-note");
    if (document.activeElement !== note) note.value = entry()?.note ?? "";
    const focused = document.activeElement?.dataset?.draft ?? document.activeElement?.dataset?.item;
    const caret = document.activeElement?.selectionStart;
    const list = items().map((a, i) => [a, i]);
    const row = ([a, i]) => {
      const kind = a.quote ? t("review.selected") : a.kind === "stroke" ? t("review.circled") : t("review.note");
      return `<li><div class="rv-row"><span class="rv-num">${i + 1}</span><input data-item="${i}" value="${escape(a.note)}" placeholder="${t("review.problem", { kind })}" /><button data-remove="${i}" title="${t("review.delete")}">×</button></div>${sendRow(a, String(i))}${agentBlock(a.agent)}</li>`;
    };
    const open = list.filter(([a]) => !handled(a));
    const done = list.filter(([a]) => handled(a));
    panel.querySelector(".rv-list:not(.rv-done)").innerHTML = open.map(row).join("");
    panel.querySelector(".rv-done").innerHTML = done.map(row).join("");
    panel.querySelector(".rv-done").hidden = panel.querySelector(".rv-done-label").hidden = !done.length;
    panel.querySelector(".rv-empty").hidden = list.length > 0;
    renderNoteAgent();
    renderAgents();
    panel.querySelectorAll(".rv-log").forEach((log) => (log.scrollTop = log.scrollHeight));
    if (focused !== undefined) {
      const input = panel.querySelector(`[data-draft="${focused}"], [data-item="${focused}"]`);
      input?.focus();
      if (Number.isInteger(caret)) input?.setSelectionRange?.(caret, caret);
    }
    renderIndex();
  }

  // ---------- agents (tools/agent.py) ----------

  /** Send button and agent of the slide note, shown once the note has text. */
  function renderNoteAgent() {
    const slide = entry();
    const node = panel.querySelector(".rv-note-agent");
    const html = slide?.note?.trim() || slide?.agent ? `${sendRow(slide, "note")}${agentBlock(slide.agent)}` : "";
    if (node.innerHTML !== html) node.innerHTML = html;
  }

  const jobOf = (holder) => (holder?.agent ? agents.jobs.get(holder.agent) : undefined);
  /** The agent finished this item: it leaves the slide and sinks to the "Done" group. */
  const handled = (holder) => jobOf(holder)?.status === "done";

  /** Agent chosen in the selectors, with its model and effort ("" = the agent's default). */
  function picked() {
    const agent = agents.list.find((a) => a.id === choice.agent) ?? agents.list.find((a) => a.id === agents.default) ?? agents.list[0];
    if (!agent) return null;
    const model = agent.models.includes(choice.models[agent.id]) ? choice.models[agent.id] : "";
    const effort = agent.efforts.includes(choice.efforts[agent.id]) ? choice.efforts[agent.id] : "";
    return { agent, model, effort };
  }

  /** Agent, model and effort selectors with the Send button, under an item not sent yet. */
  function sendRow(holder, key) {
    const pick = picked();
    if (!agents.available || !pick || holder?.agent) return "";
    const options = (values, current, none, labels = {}) =>
      [`<option value="">${none}</option>`, ...values.map((v) => `<option value="${escape(v)}"${v === current ? " selected" : ""}>${escape(labels[v] ?? v)}</option>`)].join("");
    const agent = `<select data-pick="agent" title="${t("review.agent.which")}">${agents.list.map((a) => `<option value="${a.id}"${a.id === pick.agent.id ? " selected" : ""}>${escape(a.label)}</option>`).join("")}</select>`;
    const model = pick.agent.models.length ? `<select data-pick="model" title="${t("review.agent.model")}">${options(pick.agent.models, pick.model, t("review.agent.defaultModel"), pick.agent.modelLabels)}</select>` : "";
    const effort = pick.agent.efforts.length ? `<select data-pick="effort" title="${t("review.agent.effort")}">${options(pick.agent.efforts, pick.effort, t("review.agent.defaultEffort"))}</select>` : "";
    return `<div class="rv-row rv-send-row">${agent}${model}${effort}<button class="rv-send" data-send="${key}" title="${t("review.send")}">${t("review.sendShort")}</button></div>`;
  }

  function pick(kind, value) {
    const current = picked();
    if (kind === "agent") choice.agent = value;
    else if (current) choice[kind === "model" ? "models" : "efforts"][current.agent.id] = value;
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
    } catch {}
    // Every item offers the same choice, and another agent has other models.
    renderPanel();
  }

  /** "claude · opus · high", shown next to the status of a job. */
  function jobTag(job) {
    const label = agents.list.find((a) => a.id === job.agent)?.label ?? job.agent ?? "";
    return [label, job.modelLabel || job.model, job.effort].filter(Boolean).join(" · ");
  }

  function statusLabel(job) {
    return t(`review.agent.${job.status}`) ?? job.status;
  }

  function agentBlock(id) {
    const job = id && agents.jobs.get(id);
    if (!id) return "";
    if (!job) return `<div class="rv-agent"><span class="rv-pill">${t("review.agent.unknown")}</span></div>`;
    const isOpen = opened === id;
    const log = isOpen ? `<div class="rv-log">${logHtml(job)}</div>` : "";
    const running = job.status === "running";
    const reply = isOpen
      ? `<div class="rv-row rv-reply">${running ? `<button data-stop="${id}">${t("review.agent.stopIt")}</button>` : `<input data-draft="${id}" value="${escape(drafts[id] ?? "")}" placeholder="${t("review.agent.reply")}" /><button data-reply="${id}">${t("review.sendShort")}</button>`}</div>`
      : "";
    const dismiss = running ? "" : `<button class="rv-pill" data-forget="${id}" title="${t("review.agent.dismiss")}">${t("review.agent.dismissShort")}</button>`;
    return `<div class="rv-agent" data-job="${id}"><div class="rv-row"><button class="rv-pill ${job.status}" data-open="${id}">${statusLabel(job)} <span>${isOpen ? "▾" : "▸"}</span></button>${dismiss}<small class="rv-tag">${escape(jobTag(job))}</small></div>${log}${reply}</div>`;
  }

  function logHtml(job) {
    return job.log
      .slice(-AGENT_LOG)
      .map((e) => `<div class="rv-msg ${e.role}">${escape(e.text)}</div>`)
      .join("");
  }

  /** "slide.step" of the item a job was sent for, wherever it is now (null once it is gone). */
  function placeOf(id) {
    for (const [slide, s] of Object.entries(data.slides)) {
      if (s.agent === id) return `${slide}.1`;
      for (const [step, list] of Object.entries(s.steps)) if (list.some((a) => a.agent === id)) return `${slide}.${step}`;
    }
    return null;
  }

  /** Every job. The open conversation shows here when its item is not on the current step. */
  function renderAgents() {
    const order = { running: 0, failed: 1, stopped: 1, done: 2 };
    const jobs = [...agents.jobs.values()].sort((a, b) => order[a.status] - order[b.status] || b.updated - a.updated);
    const node = panel.querySelector(".rv-agents");
    const shown = panel.querySelector(`.rv-list .rv-agent[data-job="${opened}"], .rv-note-agent .rv-agent[data-job="${opened}"]`);
    node.hidden = panel.querySelector(".rv-agents-label").hidden = !jobs.length;
    node.innerHTML = jobs
      .map((j) => {
        const where = placeOf(j.id) ?? `${j.item.slide}.${j.item.kind === "slide" ? 1 : j.item.step}`;
        const chat = j.id === opened && !shown ? agentBlock(j.id) : "";
        const dismiss = j.status === "running" ? "" : `<button data-forget="${j.id}" title="${t("review.agent.dismiss")}">×</button>`;
        return `<div class="rv-row"><button class="rv-job ${j.status}" data-goto="${where}" data-job="${j.id}" title="${escape(j.item.comment ?? "")}"><span class="rv-dot"></span>S${where.replace(".", "·")}<em title="${escape(jobTag(j))}">${escape(j.item.comment ?? "")}</em></button>${dismiss}</div>${chat}`;
      })
      .join("");
    panel.querySelector("[data-action='clear-done']").hidden = !jobs.some((j) => j.status === "done");
  }

  /**
   * Dismisses finished jobs: each one disappears with the annotation or the slide note it
   * was sent for, which counts as handled.
   */
  async function dismiss(ids) {
    const gone = new Set(ids);
    snapshot();
    for (const slide of Object.values(data.slides)) {
      if (gone.has(slide.agent)) {
        slide.note = "";
        delete slide.agent;
      }
      for (const [step, list] of Object.entries(slide.steps)) slide.steps[step] = list.filter((a) => !gone.has(a.agent));
    }
    for (const id of gone) agents.jobs.delete(id);
    if (gone.has(opened)) opened = null;
    save();
    render();
    await Promise.all([...gone].map((id) => post("forget", { id }).catch(() => {})));
  }

  async function post(action, body) {
    const response = await fetch(agentUrl(action), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok || answer.error) throw new Error(answer.error || response.statusText);
    return answer;
  }

  /** Sends an annotation (its index) or the slide note ("note") to the agent. */
  async function sendItem(key) {
    const slide = entry(true);
    const holder = key === "note" ? slide : items()[Number(key)];
    if (!holder || holder.agent) return;
    const item = { slide: state.index + 1, step: state.step + 1, name: names[state.index] || "" };
    if (key === "note") Object.assign(item, { kind: "slide", comment: slide.note });
    else Object.assign(item, { kind: holder.kind, comment: holder.note, quote: holder.quote, box: holder.box, at: holder.at, targets: holder.targets });
    const pick = picked();
    try {
      const job = await post("send", { item, agent: pick?.agent.id, model: pick?.model, effort: pick?.effort });
      agents.jobs.set(job.id, job);
      holder.agent = job.id;
      opened = job.id;
      save();
      render();
    } catch (error) {
      setStatus(String(error.message), true);
    }
  }

  /** A reply resumes the agent: a done item comes back to the top. */
  async function replyTo(id) {
    const message = (drafts[id] ?? "").trim();
    if (!message) return;
    try {
      agents.jobs.set(id, await post("reply", { id, message }));
      delete drafts[id];
      opened = id;
      render();
      onChange();
    } catch (error) {
      setStatus(String(error.message), true);
    }
  }

  async function pollAgents() {
    if (exported() || !location.protocol.startsWith("http")) return;
    try {
      const response = await fetch(agentUrl(), { cache: "no-store" });
      if (!response.ok) return;
      const answer = await response.json();
      agents.available = answer.available;
      agents.list = answer.agents ?? [];
      agents.default = answer.default ?? "";
      agents.jobs = new Map(answer.jobs.map((j) => [j.id, j]));
    } catch {
      return;
    }
    // The models of an agent can arrive later (they are listed in the background).
    const offer = agents.list.map((a) => `${a.id}:${a.models.join("|")}`);
    const signature = [agents.available, ...offer, ...[...agents.jobs.values()].map((j) => `${j.id}:${j.status}`)].join();
    if (signature !== agents.signature) {
      // A status changed: items move between groups and leave or come back on the slide.
      agents.signature = signature;
      onChange();
      return render();
    }
    // Same statuses: only the open conversation grows, the inputs keep their focus.
    const job = opened && agents.jobs.get(opened);
    const log = job && panel.querySelector(`.rv-agent[data-job="${opened}"] .rv-log`);
    if (log) {
      const bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
      log.innerHTML = logHtml(job);
      if (bottom) log.scrollTop = log.scrollHeight;
    }
  }

  setInterval(() => {
    if (state.active) pollAgents();
  }, AGENT_POLL);

  function renderIndex() {
    const chips = Object.entries(data.slides)
      .filter(([key]) => countOf(key))
      .sort(([a], [b]) => a - b)
      .map(([key, s]) => {
        const steps = Object.keys(s.steps).filter((k) => s.steps[k].some((a) => !handled(a))).map(Number).sort((a, b) => a - b);
        const count = countOf(key);
        const here = Number(key) === state.index + 1 ? " here" : "";
        const title = t("review.count", { n: count });
        return `<button class="rv-chip${here}" data-goto="${key}.${steps[0] ?? 1}" title="${title}">Slide ${key}<small>${count}</small></button>`;
      });
    panel.querySelector(".rv-index").innerHTML = chips.join("") || `<span class="rv-none">${t("review.none")}</span>`;
  }

  /** Feedback items of a slide still waiting for a fix (an agent's done items do not count). */
  function countOf(key) {
    const slide = data.slides[key];
    if (!slide) return 0;
    const open = (list) => list.filter((a) => !handled(a)).length;
    return Object.values(slide.steps).reduce((sum, list) => sum + open(list), 0) + (slide.note?.trim() && !handled(slide) ? 1 : 0);
  }

  function setStatus(text, warn = false) {
    const node = panel.querySelector(".rv-status");
    node.textContent = text;
    node.classList.toggle("warn", warn);
  }

  function setTool(tool) {
    state.tool = tool;
    lastQuote = "";
    render();
  }

  async function toggle(on = !state.active) {
    state.active = on;
    try {
      on ? sessionStorage.setItem(ACTIVE_KEY, "1") : sessionStorage.removeItem(ACTIVE_KEY);
    } catch {}
    if (on && saveTimer === null) await load();
    if (on) await pollAgents();
    render();
    onLayout();
  }

  const ready = Promise.all([load(), pollAgents()]).then(() => {
    onChange();
    let resume = false;
    try {
      resume = sessionStorage.getItem(ACTIVE_KEY) === "1";
    } catch {}
    return resume ? toggle(true) : render();
  });

  return {
    /** Enters or leaves edit mode (configurable key, `e` by default). */
    toggle: (on) => toggle(on),
    active: () => state.active,
    reload,
    /** Width reserved for the panel, removed from the stage area. */
    inset: () => (state.active ? panelWidth : 0),
    update(index, step, steps) {
      Object.assign(state, { index, step, steps });
      live = null;
      render();
    },
    /** Comments of a slide, to be given back by `remap`. */
    stateOf: (index) => structuredClone(data.slides[String(index + 1)]),
    /**
     * The slides changed (visual editor): the comments of the slide now at `i` were under
     * `origin[i]` (-1 for a new slide). `restore` gives back those of a deleted slide.
     */
    remap(origin, restore = {}) {
      // Nothing to move: no feedback.json is written.
      if (!Object.keys(data.slides).length && !Object.values(restore).some(Boolean)) return;
      const slides = {};
      origin.forEach((from, i) => {
        const slide = from < 0 ? restore[i] : data.slides[String(from + 1)];
        if (slide) slides[String(i + 1)] = { ...slide, name: names[i] || "" };
      });
      data.slides = slides;
      // Its undo steps hold the old numbering.
      history = [];
      save();
      render();
    },
    /** Handles edit-mode keys and returns true when the key is consumed. */
    handleKey(event) {
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (state.active && key === "z") return undo(), true;
        return false;
      }
      if (event.altKey || !state.active) return false;
      if (key === "escape") return toggle(false), true;
      if (TOOLS[key]) return setTool(TOOLS[key]), true;
      return false;
    },
    api: {
      ready,
      /** Shows the annotations without the panel (tools/review.py captures). */
      overlay(on = true) {
        state.overlay = on;
        renderLayer();
      },
      data: () => data,
      /** Open annotations and note of a slide, for the badge of the editor's film strip. */
      count: (index) => countOf(String(index + 1)),
    },
  };
}

function svgNode(tag, attrs, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent?.appendChild(node);
  return node;
}

/** Strokes are stored as a compact string "x,y x,y …". */
function parsePoints(text) {
  return text.split(" ").map((pair) => pair.split(",").map(Number));
}

/** Corners of the rectangle spanned by two points, closed on the first one. */
function rectPoints([x1, y1], [x2, y2]) {
  return [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]];
}

function pathData(points) {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ") + (points.length === 1 ? " l0.1 0" : "");
}

function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w >= 0 && h >= 0 ? (w + 1) * (h + 1) : 0;
}

function escape(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

/** Short description of an element: tag, classes, text (LaTeX for formulas), box. */
function describe(el, box) {
  const result = { tag: el.tagName.toLowerCase() };
  const className = el.getAttribute("class");
  if (el.id) result.id = el.id;
  if (className) result.class = className;
  const text = readable(el);
  if (text) result.text = text;
  result.box = [box.x, box.y, box.w, box.h].map(Math.round);
  return result;
}

function readable(el) {
  const tex = (node) => node.querySelector("annotation[encoding='application/x-tex']")?.textContent ?? "";
  if (el.classList.contains("katex")) return `$${tex(el)}$`;
  const clone = el.cloneNode(true);
  clone.querySelectorAll(".katex").forEach((k) => k.replaceWith(`$${tex(k)}$`));
  return clone.textContent.replace(/\s+/g, " ").trim().slice(0, 80);
}
