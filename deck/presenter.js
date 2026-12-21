/**
 * Presenter view (`s` key): a second window with the current slide, the next one, the
 * (editable) notes, a timer and the clock. Both windows stay in sync in both directions
 * (navigation, laser pointer, pen strokes) through postMessage, which also works with an
 * exported page opened from disk. The splitters between the stage, the next step and the notes
 * can be dragged, and pulled to an edge they fold the pane on that side. Buttons in the bar
 * show or hide each pane, and the layout is remembered.
 */
import { t } from "./i18n.js";
import { freeze, miniStage } from "./mount.js";

const PING_MS = 1500;
const BAR = 76;
const FONT_KEY = "deck-presenter-font";
const LAYOUT_KEY = "deck-presenter-layout";
/**
 * Default layout: stage column share of the width, next-step share of the panel height, and
 * the panes shown. A share of 0 or 1 folds the pane on that side of the splitter.
 */
const LAYOUT = { split: 0.64, next: 0.42, show: { current: true, next: true, notes: true } };
const PANES = ["current", "next", "notes"];
const SPLIT_RANGE = [0.15, 0.85];
/** Pulled this close to an edge (share of the width or height), a splitter folds that side. */
const SPLIT_FOLD = 0.08;
const NEXT_FOLD = 0.08;
const MARGIN = 20;
/** Half the gap between the stage column and the panel, where the vertical splitter sits. */
const GUTTER = 10;
const isPresenter = () => new URLSearchParams(location.search).has("presenter");

export function createPresenter({ slides, numbers, names, notes, footer, apply, onLaser, pen, onLayout }) {
  const peers = new Set();
  const role = isPresenter() ? "presenter" : "audience";
  // Presenter windows whose drawings were already exchanged (an id per page load).
  const synced = new Set();
  const session = role === "presenter" ? `${Date.now()}-${Math.random()}` : "";
  let view = null;

  addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object" || !data.deck) return;
    if (data.deck === "hello" && role === "audience") {
      peers.add(event.source);
      event.source.postMessage({ deck: "state", ...apply.current() }, "*");
      // A new presenter window, or a reloaded audience window: exchange the drawings.
      if (!synced.has(data.session)) {
        synced.add(data.session);
        event.source.postMessage({ deck: "pen", op: "sync", drawings: pen.snapshot(), reply: true }, "*");
      }
    } else if (data.deck === "goto" || data.deck === "state") apply.to(data.index, data.step, data.animate);
    else if (data.deck === "laser") onLaser(data.x, data.y, data.visible, data.trail, data.look);
    else if (data.deck === "pen") pen.remote(data);
    else if (data.deck === "reload") {
      // On the other window's slide: the position in the address may be out of date.
      history.replaceState(null, "", `#/${data.index + 1}/${data.step + 1}`);
      location.reload();
    }
    else if (data.deck === "hidden") {
      notes.setHiddenKeys(data.keys);
      view?.redraw();
    }
  });

  function post(message) {
    if (role === "presenter") {
      try {
        window.opener?.postMessage(message, "*");
      } catch {}
      return;
    }
    for (const peer of peers) {
      try {
        if (peer.closed) peers.delete(peer);
        else peer.postMessage(message, "*");
      } catch {
        peers.delete(peer);
      }
    }
  }

  if (role === "presenter") {
    view = buildView({ slides, numbers, names, notes, footer, onLayout });
    // Regular announcement: the audience window may have been reloaded in the meantime.
    const hello = () => window.opener && !window.opener.closed && post({ deck: "hello", session });
    hello();
    setInterval(hello, PING_MS);
  }

  return {
    role,
    /** Opens the presenter window from the audience window. */
    open() {
      if (role === "presenter") return;
      const url = new URL(location.href);
      url.searchParams.set("presenter", "");
      const win = window.open(url, "deck-presenter", "popup,width=1440,height=900");
      if (win) peers.add(win);
      else alert(t("presenter.blocked"));
    },
    /** Local navigation: the other window follows. */
    notify(index, step, animate, count) {
      post({ deck: role === "presenter" ? "goto" : "state", index, step, animate });
      view?.update(index, step, count);
    },
    /** Updates the interface without notifying the other window (received navigation). */
    refresh: (index, step, count) => view?.update(index, step, count),
    laser: (x, y, visible, trail, look) => post({ deck: "laser", x, y, visible, trail, look }),
    /** The slides changed on disk (visual editor): the other window loads them again. */
    reloadPeers: (index, step) => post({ deck: "reload", index, step }),
    /** Hidden slides changed in the overview: the other window skips them too. */
    hidden(keys) {
      post({ deck: "hidden", keys });
      view?.redraw();
    },
    /** The slides were updated in place in this window: its preview follows. */
    redraw: () => view?.redraw(),
    /** Local pen change (stroke, undo, clear): the other window draws it too. */
    pen: (message) => post({ deck: "pen", ...message }),
    /** Stage area in the window (null: the whole window). */
    area: () => (view ? view.area() : null),
  };
}

/** Presenter window interface, around the main stage. */
function buildView({ slides, numbers, names, notes, footer, onLayout }) {
  document.body.classList.add("presenter");
  document.documentElement.style.setProperty("--backdrop", "#15181e");
  document.title = `${t("presenter.title")} · ${document.title}`;
  const panel = document.createElement("aside");
  panel.className = "pr-panel";
  panel.style.display = "none"; // until options.css is loaded
  panel.innerHTML = `
    <section class="pr-next"><h3>${t("presenter.next")} <span class="pr-next-label"></span></h3><div class="pr-thumb"></div><p class="pr-end" hidden>${t("presenter.end")}</p></section>
    <div class="pr-split pr-split-h" title="${t("presenter.resize")}"></div>
    <section class="pr-notes">
      <h3>${t("presenter.notes")} <span class="pr-status"></span>
        <span class="pr-tools"><button data-font="-1" title="${t("presenter.smaller")}">A−</button><button data-font="1" title="${t("presenter.larger")}">A+</button></span></h3>
      <textarea spellcheck="true" placeholder="${t("presenter.notesPlaceholder")}"></textarea>
    </section>`;
  const bar = document.createElement("footer");
  bar.className = "pr-bar";
  bar.style.display = "none";
  bar.innerHTML = `
    <div class="pr-where"><b class="pr-slide"></b><span class="pr-step"></span><span class="pr-name"></span></div>
    <div class="pr-progress"><div></div></div>
    <div class="pr-views" role="group" title="${t("presenter.panes")}">${PANES.map((pane) => `<button data-pane="${pane}">${t(`presenter.${pane}`)}</button>`).join("")}</div>
    <div class="pr-timer"><button data-timer="toggle" title="${t("presenter.startPause")}">▶</button><span class="pr-elapsed">0:00</span><button data-timer="reset" title="${t("presenter.reset")}">↺</button></div>
    <div class="pr-clock"></div>`;
  const divider = document.createElement("div");
  divider.className = "pr-split pr-split-v";
  divider.title = t("presenter.resize");
  divider.style.display = "none";
  document.body.append(panel, divider, bar);

  const thumb = miniStage(panel.querySelector(".pr-thumb"));
  const textarea = panel.querySelector("textarea");
  const status = panel.querySelector(".pr-status");
  const state = { index: 0, step: 0, started: null, elapsed: 0, running: false };
  let font = 26;
  try {
    font = Number(localStorage.getItem(FONT_KEY)) || 26;
  } catch {}
  textarea.style.fontSize = `${font}px`;

  textarea.addEventListener("input", () => notes.set(state.index, textarea.value, (text) => (status.textContent = text)));
  textarea.addEventListener("keydown", (event) => event.key === "Escape" && textarea.blur());
  notes.onLoad(() => document.activeElement !== textarea && (textarea.value = notes.get(state.index)));

  panel.addEventListener("click", (event) => {
    const step = Number(event.target.closest("[data-font]")?.dataset.font);
    if (!step) return;
    font = Math.min(48, Math.max(16, font + 2 * step));
    textarea.style.fontSize = `${font}px`;
    try {
      localStorage.setItem(FONT_KEY, font);
    } catch {}
  });

  // Resizable layout: the vertical splitter shares the width between the stage and the panel,
  // the horizontal one shares the panel between the next step and the notes. Pulled to an edge,
  // a splitter folds the pane on that side (the stage, the panel, or a section to its heading).
  const layout = structuredClone(LAYOUT);
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY)) ?? {};
    Object.assign(layout, saved, { show: { ...LAYOUT.show, ...saved.show } });
  } catch {}
  if (!PANES.some((pane) => layout.show[pane])) layout.show = { ...LAYOUT.show };
  const next = panel.querySelector(".pr-next");
  const notesBox = panel.querySelector(".pr-notes");
  const splitH = panel.querySelector(".pr-split-h");
  const thumbBox = panel.querySelector(".pr-thumb");
  const endBox = panel.querySelector(".pr-end");
  const views = bar.querySelector(".pr-views");
  const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
  const folded = (value) => value === 0 || value === 1;

  /** Horizontal geometry: where the splitter sits, and which columns are visible. */
  function columns() {
    const { current } = layout.show;
    const panelOn = layout.show.next || layout.show.notes;
    const both = current && panelOn;
    const [left, right] = [MARGIN, innerWidth - MARGIN];
    // A single column spreads between the margins: the splitter sits just outside them.
    let x = current ? right + GUTTER : left - GUTTER;
    if (both) x = layout.split === 0 ? left : layout.split === 1 ? right : layout.split * innerWidth;
    return { both, x, stage: current && (!both || layout.split > 0), panel: panelOn && (!both || layout.split < 1) };
  }
  const headingHeight = (section) => section.querySelector("h3").offsetHeight + 8;
  /** Largest next-step share: the preview cannot grow wider than the panel. */
  const nextMax = () => (headingHeight(next) + (panel.clientWidth * 9) / 16) / (panel.clientHeight || 1);

  function applyLayout() {
    if (!folded(layout.split)) layout.split = clamp(layout.split, ...SPLIT_RANGE);
    if (!folded(layout.next)) layout.next = clamp(layout.next, NEXT_FOLD, 1 - NEXT_FOLD);
    const col = columns();
    document.body.classList.toggle("pr-no-stage", !col.stage);
    panel.hidden = !col.panel;
    panel.style.left = `${col.x + GUTTER}px`;
    divider.hidden = !col.both;
    divider.style.left = `${col.x - GUTTER}px`;

    // Panel: the next step and the notes, each one shown, hidden or folded to its heading.
    const { next: showNext, notes: showNotes } = layout.show;
    const both = showNext && showNotes;
    next.hidden = !showNext;
    notesBox.hidden = !showNotes;
    splitH.hidden = !both;
    next.classList.toggle("collapsed", both && layout.next === 0);
    notesBox.classList.toggle("collapsed", both && layout.next === 1);
    // The next step fills what the notes leave, unless it has its own share of the height.
    const fill = !showNotes || (both && layout.next === 1);
    const full = panel.clientHeight || 1;
    const heading = headingHeight(next);
    let height = fill ? full - (showNotes ? splitH.offsetHeight + headingHeight(notesBox) : 0) : heading;
    if (both && !folded(layout.next)) height = Math.min(layout.next, nextMax()) * full;
    Object.assign(next.style, { flex: fill ? "1 1 0" : "none", height: fill ? "" : `${height}px` });
    // The preview keeps its 16:9 ratio inside the height it is given, never wider than the panel.
    const width = Math.min(panel.clientWidth, (Math.max(0, height - heading) * 16) / 9);
    for (const box of [thumbBox, endBox]) Object.assign(box.style, { width: `${width}px`, height: `${(width * 9) / 16}px` });

    // The last visible pane cannot be hidden.
    const count = PANES.filter((pane) => layout.show[pane]).length;
    for (const button of views.children) {
      const on = layout.show[button.dataset.pane];
      button.setAttribute("aria-pressed", on);
      button.disabled = on && count === 1;
    }
    onLayout?.();
  }
  const saveLayout = () => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {}
  };

  views.addEventListener("click", (event) => {
    const pane = event.target.closest("[data-pane]")?.dataset.pane;
    if (!pane) return;
    const on = !layout.show[pane];
    layout.show[pane] = on;
    // A pane shown again opens up, even if it was folded before being hidden.
    if (on && pane === "current" && layout.split === 0) layout.split = LAYOUT.split;
    if (on && pane !== "current" && layout.split === 1) layout.split = LAYOUT.split;
    if (on && pane === "next" && layout.next === 0) layout.next = LAYOUT.next;
    if (on && pane === "notes" && layout.next === 1) layout.next = LAYOUT.next;
    applyLayout();
    saveLayout();
  });

  function draggable(handle, onMove) {
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("dragging");
      document.body.classList.add("pr-resizing");
    });
    handle.addEventListener("pointermove", (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      onMove(event);
      applyLayout();
    });
    const end = () => {
      handle.classList.remove("dragging");
      document.body.classList.remove("pr-resizing");
      saveLayout();
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }
  draggable(divider, (event) => {
    const share = event.clientX / innerWidth;
    layout.split = share < SPLIT_FOLD ? 0 : share > 1 - SPLIT_FOLD ? 1 : share;
  });
  draggable(splitH, (event) => {
    const share = (event.clientY - panel.getBoundingClientRect().top) / panel.clientHeight;
    // Beyond the panel width the preview cannot grow, so the share stops there until the notes fold.
    layout.next = share < NEXT_FOLD ? 0 : share > 1 - NEXT_FOLD ? 1 : Math.min(share, nextMax());
  });
  // Double click: back to the default sizes, keeping the panes shown.
  for (const handle of [divider, splitH])
    handle.addEventListener("dblclick", () => {
      Object.assign(layout, { split: LAYOUT.split, next: LAYOUT.next });
      applyLayout();
      saveLayout();
    });
  new ResizeObserver(applyLayout).observe(panel);
  // No first call here: the observer runs once on its own, after the deck has defined its fit().
  addEventListener("resize", applyLayout);

  // Timer: starts at the first step forward, or with the button.
  const elapsed = () => state.elapsed + (state.running ? Date.now() - state.started : 0);
  const format = (ms) => {
    const s = Math.floor(ms / 1000);
    const [h, m, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  };
  function setRunning(on) {
    if (on === state.running) return;
    if (on) state.started = Date.now();
    else state.elapsed = elapsed();
    state.running = on;
    bar.querySelector("[data-timer='toggle']").textContent = on ? "❚❚" : "▶";
  }
  bar.addEventListener("click", (event) => {
    const action = event.target.closest("[data-timer]")?.dataset.timer;
    if (action === "toggle") setRunning(!state.running);
    if (action === "reset") {
      state.elapsed = 0;
      state.started = Date.now();
    }
  });
  const tick = () => {
    bar.querySelector(".pr-elapsed").textContent = format(elapsed());
    bar.querySelector(".pr-clock").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  };
  tick();
  setInterval(tick, 500);

  let first = true;
  return {
    // The stage sits at the top of its column, so a narrow column leaves room below it.
    // Alone, it is centred in the window above the bar.
    area() {
      const col = columns();
      const w = Math.max(80, Math.round(col.x - GUTTER - MARGIN));
      const h = innerHeight - BAR - 30;
      return { x: MARGIN, y: MARGIN, w, h: col.panel ? Math.min(h, (w * 9) / 16) : h };
    },
    /** Redraws the next-step preview (hidden slides changed). */
    redraw() {
      if (state.count) this.update(state.index, state.step, state.count);
    },
    update(index, step, count) {
      if (!first && (index > state.index || step > state.step) && !state.running && state.elapsed === 0) setRunning(true);
      first = false;
      Object.assign(state, { index, step, count });
      bar.querySelector(".pr-slide").textContent = `${numbers[index]} / ${numbers.at(-1)}`;
      bar.querySelector(".pr-step").textContent = t("presenter.step", { step: step + 1, steps: count });
      bar.querySelector(".pr-name").textContent = names[index] ? `${names[index]}()` : "";
      bar.querySelector(".pr-progress div").style.width = `${((index + (step + 1) / count) / slides.length) * 100}%`;
      if (document.activeElement !== textarea) textarea.value = notes.get(index);
      status.textContent = "";

      // Next: the next step of the same slide, or the first step of the next visible slide.
      let [ni, ns] = step + 1 < count ? [index, step + 1] : [index + 1, 0];
      while (ni !== index && ni < slides.length && notes.isHidden(ni)) ni++;
      const end = ni >= slides.length;
      panel.querySelector(".pr-end").hidden = !end;
      panel.querySelector(".pr-thumb").hidden = end;
      panel.querySelector(".pr-next-label").textContent = end ? "" : ni === index ? t("presenter.nextStep", { step: ns + 1 }) : t("presenter.nextSlide", { slide: numbers[ni] });
      if (!end) freeze(slides[ni], thumb, ns, footer ? { items: footer, number: numbers[ni] } : null);
    },
  };
}
