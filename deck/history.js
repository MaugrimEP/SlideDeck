/**
 * History (`history` action, `t` key): a side panel with the tree of the presentation's states,
 * the Git commits and the copies the server makes between them (tools/history.py). A click on a
 * node shows that version over the stage, read-only, through the Git view (deck/git-view.js).
 */
import { lang, t } from "./i18n.js";
import { currentManifest, normalize } from "./manifest.js";

const WIDTH = 320;
const POLL_MS = 5000;
const ROW = 50;
const LANE = 16;
const PAD = 16;
/** Deeper branches share the last lane, so that the names keep their room. */
const LANES = 6;
const NOW = "now";
const FILES_SHOWN = 2;

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** `open(node)` shows a version (null: the current one). `onLayout()`: the stage must be fitted again. */
export function createHistory({ available, open, onLayout }) {
  const state = { on: false, nodes: [], selected: NOW, drawn: "", timer: null };
  const panel = document.createElement("aside");
  panel.className = "history-panel";
  panel.innerHTML = `
    <header><strong>${t("history.title")}</strong><button data-close title="${t("history.close")}">×</button></header>
    <p>${t("history.note")}</p>
    <div class="history-tree"></div>`;
  const tree = panel.querySelector(".history-tree");

  async function refresh() {
    let data = null;
    try {
      const response = await fetch(new URL("__history", location.href), { cache: "no-store" });
      if (response.ok) data = await response.json();
    } catch {}
    if (!state.on) return;
    const signature = JSON.stringify(data);
    if (signature === state.drawn) return;
    state.drawn = signature;
    const now = { id: NOW, kind: "now", time: Infinity, parents: data?.parent ? [data.parent] : [] };
    state.nodes = arrange([now, ...(data?.nodes ?? [])]);
    draw();
  }

  function draw() {
    const { nodes } = state;
    const at = new Map(nodes.map((node, row) => [node.id, { row, lane: node.lane }]));
    const x = (lane) => PAD + Math.min(lane, LANES - 1) * LANE;
    const y = (row) => row * ROW + ROW / 2;
    const lines = nodes.flatMap((node, row) =>
      node.edges.map(({ parent, lane }) => {
        const end = at.get(parent);
        const [x0, x1, x2] = [x(node.lane), x(lane), x(end.lane)];
        const [top, bottom] = [y(row), y(end.row)];
        const half = ROW / 2;
        // Leaves the node towards its lane, goes down, then joins the parent.
        const leave = x0 === x1 ? "" : `C${x0} ${top + half} ${x1} ${top + half} ${x1} ${top + ROW}`;
        const join = x1 === x2 ? `L${x2} ${bottom}` : `L${x1} ${Math.max(bottom - ROW, top)}C${x1} ${bottom - half} ${x2} ${bottom - half} ${x2} ${bottom}`;
        return `<path class="${node.kind}" d="M${x0} ${top}${leave}${join}"/>`;
      }),
    );
    const dots = nodes.map((node, row) => `<circle class="${node.kind}" data-node="${node.id}" cx="${x(node.lane)}" cy="${y(row)}" r="${node.kind === "save" ? 4.5 : 6.5}"/>`);
    const width = x(Math.max(0, ...nodes.map((node) => Math.max(node.lane, ...node.edges.map((edge) => edge.lane))))) + PAD;
    const rows = nodes.map((node) => {
      const [title, detail] = describe(node);
      return `<button class="history-node ${node.kind}" data-node="${node.id}" title="${escape((node.files ?? [node.title ?? title]).join("\n"))}"><b>${escape(title)}</b><small>${escape(detail)}</small></button>`;
    });
    tree.style.setProperty("--graph", `${width}px`);
    tree.innerHTML = `<svg width="${width}" height="${nodes.length * ROW}" aria-hidden="true">${lines.join("")}${dots.join("")}</svg><div>${rows.join("")}</div>`;
    paint();
  }

  function paint() {
    tree.querySelectorAll("[data-node]").forEach((node) => node.classList.toggle("on", node.dataset.node === state.selected));
  }

  function toggle(on = !state.on) {
    if (!available || on === state.on) return;
    state.on = on;
    panel.classList.toggle("on", on);
    clearInterval(state.timer);
    if (on) {
      refresh();
      state.timer = setInterval(refresh, POLL_MS);
    }
    onLayout();
  }

  if (available) {
    document.body.appendChild(panel);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("[data-close]")) return toggle(false);
      const id = event.target.closest("[data-node]")?.dataset.node;
      if (!id) return;
      // The arrows and the space bar keep moving through the slides.
      document.activeElement?.blur();
      const node = state.nodes.find((item) => item.id === id);
      open(id === NOW ? null : { id, label: t(`history.badge.${node.kind}`, { commit: id.slice(0, 7), time: moment(node.time) }) });
    });
  }

  return {
    toggle,
    active: () => state.on,
    /** Width taken on the right of the stage. */
    inset: () => (state.on ? WIDTH : 0),
    /** Version shown by the Git view, or null for the current files. */
    select(id) {
      state.selected = id ?? NOW;
      paint();
    },
  };
}

/** Title and second line of a node. A copy is named after the slides that changed in it. */
function describe(node) {
  if (node.kind === "now") return [t("history.now"), t("history.nowNote")];
  if (node.kind === "commit") return [node.title, `${t("history.commit")} ${node.id.slice(0, 7)} · ${moment(node.time)}`];
  const names = [...new Set((node.files ?? []).map(slideName))];
  const rest = names.length - FILES_SHOWN;
  const title = names.slice(0, FILES_SHOWN).join(", ") + (rest > 0 ? ` +${rest}` : "");
  return [title || t("history.save"), `${t("history.save")} · ${moment(node.time)}`];
}

/** "Slide 4 (plan)" for a file of slides.json, its bare name otherwise. */
function slideName(file) {
  const name = file.split("/").pop();
  const entries = (currentManifest()?.entries ?? []).map(normalize);
  const found = entries.flatMap(({ src, overlay }, i) => ([src, overlay].includes(file) ? [i + 1] : []));
  return found.length === 1 ? t("history.slide", { n: found[0], name: name.replace(/\.\w+$/, "") }) : name;
}

/** Time of day today, with the date before that. */
function moment(seconds) {
  const date = new Date(seconds * 1000);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(lang(), { ...(today ? {} : { day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit" });
}

/**
 * Order and lanes of the nodes, the most recent first and every node above its parents. Each
 * gets its `lane` and its `edges` (`{ parent, lane }`: the lane the line goes down in).
 */
function arrange(nodes) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map(nodes.map((node) => [node.id, 0]));
  const parentsOf = (node) => node.parents.filter((id) => byId.has(id));
  nodes.forEach((node) => parentsOf(node).forEach((id) => children.set(id, children.get(id) + 1)));
  const free = nodes.filter((node) => !children.get(node.id));
  const out = [];
  while (free.length) {
    const next = free.reduce((best, node) => (node.time > best.time ? node : best));
    free.splice(free.indexOf(next), 1);
    out.push(next);
    for (const id of parentsOf(next)) {
      children.set(id, children.get(id) - 1);
      if (!children.get(id)) free.push(byId.get(id));
    }
  }
  // `lanes[i]`: the node the line of lane i goes down to, or null when it is free.
  const lanes = [];
  const take = (id) => {
    const lane = lanes.includes(null) ? lanes.indexOf(null) : lanes.length;
    lanes[lane] = id;
    return lane;
  };
  for (const node of out) {
    node.lane = lanes.includes(node.id) ? lanes.indexOf(node.id) : take(node.id);
    lanes.forEach((id, lane) => id === node.id && (lanes[lane] = null));
    node.edges = parentsOf(node).map((parent, i) => {
      if (i) return { parent, lane: take(parent) };
      lanes[node.lane] = parent;
      return { parent, lane: node.lane };
    });
  }
  return out;
}
