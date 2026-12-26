/**
 * Home page of tools/serve.py: every presentation, with search, tags, stars, archives
 * and talk details. Thumbnails are the presentations themselves (iframe `?thumb`), or the
 * still copy one of them left last time, while it is up to date (deck/thumb.js).
 */
import { createHomeBib } from "./home-bib.js";
import { addStrings, lang, t, translatePage } from "./i18n.js";
import { createOptions } from "./options.js";
import { actionFor, loadStyle, saveSettings, settings, uiTheme } from "./ui.js";
import { setupWelcome } from "./welcome.js";

const VIEWS = [
  ["all", '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M12 16v3M8 19h8"/>'],
  ["upcoming", '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'],
  ["starred", '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6Z"/>'],
  ["archived", '<rect x="4" y="5" width="16" height="4" rx="1"/><path d="M5 9v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>'],
];
const LAYOUT_KEY = "deck-home-layout";
const AUTHOR_KEY = "deck-home-author";
/** Templates of a new presentation: one stylesheet each in deck/themes/ (labels: `theme.<id>`). */
const THEMES = ["paper", "madrid", "metropolis", "moloch", "swiss", "midnight", "aurora", "editorial", "brutalist", "blueprint", "chalkboard", "nord", "forest"];
const icon = (paths, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}">${paths}</svg>`;
const STAR = '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6Z"/>';
const FOLDER = '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.2h7.4a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>';
const CHEVRON = '<path d="m9 6 6 6-6 6"/>';
const DOTS = '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>';
const PLUS = '<path d="M12 6v12M6 12h12"/>';
const CHECK = '<path d="m6 12.5 4 4 8-9"/>';
const OPEN_KEY = "deck-home-open";
const BOOK = '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M5 17a3 3 0 0 1 3-3h10M9 8h5"/>';

addStrings({
  en: {
    "home.new": "New presentation",
    "home.settings": "Options (shortcuts, pen, language)",
    "home.search": "Search a presentation, a tag…",
    "home.sort": "Sort",
    "home.sortModified": "Recently modified",
    "home.sortTitle": "Title",
    "home.sortYear": "Year",
    "home.layout": "Layout",
    "home.grid": "Grid",
    "home.list": "List",
    "home.fieldTitle": "Title",
    "home.titlePlaceholder": "Pooling on graphs",
    "home.folder": "Name on disk",
    "home.folderPlaceholder": "pooling_on_graphs",
    "home.cancel": "Cancel",
    "home.create": "Create and open",
    "home.author": "Author",
    "home.template": "Template",
    "theme.paper": "Paper",
    "theme.paper.desc": "Light paper figure in EB Garamond, the default look.",
    "theme.madrid": "Madrid (Beamer)",
    "theme.madrid.desc": "The Beamer theme from Overleaf, with its blue bands and rounded blocks.",
    "theme.metropolis": "Metropolis",
    "theme.metropolis.desc": "Modern Beamer style, dark title bar and orange progress line.",
    "theme.moloch": "Moloch (Typst)",
    "theme.moloch.desc": "Clean Tomorrow Light palette, blue header bar, white cards and foot progress line.",
    "theme.swiss": "Swiss",
    "theme.swiss.desc": "Bold grotesque type, strict grid and a single red accent.",
    "theme.midnight": "Midnight",
    "theme.midnight.desc": "Dark mode with colour glows and glass cards.",
    "theme.aurora": "Aurora",
    "theme.aurora.desc": "Pastel gradients and frosted-glass cards.",
    "theme.editorial": "Editorial",
    "theme.editorial.desc": "Magazine layout, masthead rules and serif headlines.",
    "theme.brutalist": "Neo-brutalist",
    "theme.brutalist.desc": "Thick outlines, hard shadows and bright flat colours.",
    "theme.blueprint": "Blueprint",
    "theme.blueprint.desc": "Grid paper, drawing frame and a title block as footer.",
    "theme.chalkboard": "Chalkboard",
    "theme.chalkboard.desc": "Slate board in a wooden frame, chalk handwriting.",
    "theme.nord": "Nord",
    "theme.nord.desc": "Calm arctic palette, floating title bar and progress line.",
    "theme.forest": "Forest",
    "theme.forest.desc": "Research meetings, green title over a grey rule, agenda buttons and a green band.",
    "home.details": "Details",
    "home.description": "Description",
    "home.descriptionPlaceholder": "Audience, goal, length…",
    "home.date": "Date of the talk",
    "home.venue": "Venue or event",
    "home.venuePlaceholder": "ML seminar, Paris",
    "home.save": "Save",
    "home.all": "All",
    "home.upcoming": "Upcoming",
    "home.starred": "Starred",
    "home.archived": "Archived",
    "home.tags": "Tags",
    "home.noTags": "Add tags from a card.",
    "home.noMatch": "No presentation matches “{query}”.",
    "home.noArchived": "No archived presentation.",
    "home.noStarred": "Click a presentation's star to find it here.",
    "home.empty": "No presentation yet: create one with “New presentation”.",
    "home.preview": "Preview",
    "home.star": "Star",
    "home.more": "More actions",
    "home.modified": "modified {when}",
    "home.feedback": "feedback",
    "home.archivedBadge": "archived",
    "home.removeTag": "Remove",
    "home.newTag": "new tag",
    "home.open": "Open",
    "home.openTab": "Open in a new tab",
    "home.edit": "Edit details…",
    "home.duplicate": "Duplicate",
    "home.copyCommand": "Copy the capture command",
    "home.archive": "Archive",
    "home.unarchive": "Unarchive",
    "home.archivedToast": "Presentation archived",
    "home.unarchivedToast": "Presentation unarchived",
    "home.delete": "Delete…",
    "home.deleteTitle": "Delete this presentation?",
    "home.deleteWarning": "Its whole folder (slides, images, notes, feedback) will be removed from the disk. This cannot be undone.",
    "home.deleteConfirm": "Delete permanently",
    "home.deleted": "Presentation deleted: {path}",
    "home.duplicated": "Copy created: {path}",
    "home.copied": "Command copied",
    "home.saved": "Details saved",
    "home.today": "today",
    "home.tomorrow": "tomorrow",
    "home.inDays": "in {n} d",
    "home.past": "past",
    "home.justNow": "just now",
    "home.minutesAgo": "{n} min ago",
    "home.hoursAgo": "{n} h ago",
    "home.daysAgo": "{n} d ago",
    "home.onDate": "on {date}",
    "home.folders": "Folders",
    "home.newFolder": "New folder",
    "home.newSubfolder": "New subfolder…",
    "home.renameFolder": "Rename…",
    "home.moveTo": "Move to…",
    "home.deleteFolder": "Delete the folder…",
    "home.unfiled": "Unfiled",
    "home.noFolders": "Create a folder with +, then drag presentations onto it.",
    "home.folderName": "Folder name",
    "home.folderIn": "Inside {folder}",
    "home.folderTop": "At the top level",
    "home.folderCreate": "Create",
    "home.folderRenameTitle": "Rename the folder",
    "home.folderSlash": "A name cannot contain “/”: create a subfolder instead.",
    "home.folderDeleteTitle": "Delete the folder “{name}”?",
    "home.folderDeleteBody": "Its content ({n} presentations, {m} subfolders) moves to {parent}. No file is deleted from the disk.",
    "home.folderDeleteConfirm": "Delete the folder",
    "home.folderDeleted": "Folder deleted",
    "home.folderCreated": "Folder created",
    "home.moved": "“{title}” moved to {folder}",
    "home.movedMany": "{n} presentations moved to {folder}",
    "home.folderMoved": "Folder moved to {folder}",
    "home.undo": "Undo",
    "home.undone": "Move undone",
    "home.selectedOne": "1 selected",
    "home.selectedMany": "{n} selected",
    "home.selectAll": "Select all",
    "home.clearSelection": "Clear the selection",
    "home.select": "Select",
    "home.pickFolder": "Find a folder…",
    "home.createNamed": "New folder “{name}”",
    "home.current": "current",
    "home.createIn": "It will be filed in {folder}.",
    "home.countPres": "{n} presentations",
    "home.countOne": "1 presentation",
    "home.noMatchTags": "No presentation here has all these tags.",
    "home.emptyFolder": "This folder is empty. Drag presentations onto it, or use “Move to…” in their menu.",
    "home.clearTags": "Clear the tags",
    "home.removeFilter": "Remove this filter",
    "home.noTagsHere": "No tag here.",
  },
  fr: {
    "home.new": "Nouvelle présentation",
    "home.settings": "Options (raccourcis, stylo, langue)",
    "home.search": "Rechercher une présentation, un tag…",
    "home.sort": "Trier",
    "home.sortModified": "Modifiées récemment",
    "home.sortTitle": "Titre",
    "home.sortYear": "Année",
    "home.layout": "Affichage",
    "home.grid": "Grille",
    "home.list": "Liste",
    "home.fieldTitle": "Titre",
    "home.titlePlaceholder": "Pooling sur graphes",
    "home.folder": "Nom sur le disque",
    "home.folderPlaceholder": "pooling_sur_graphes",
    "home.cancel": "Annuler",
    "home.create": "Créer et ouvrir",
    "home.author": "Auteur",
    "home.template": "Modèle",
    "theme.paper": "Papier",
    "theme.paper.desc": "Figure d'article claire en EB Garamond, le style par défaut.",
    "theme.madrid": "Madrid (Beamer)",
    "theme.madrid.desc": "Le thème Beamer d'Overleaf, avec ses bandeaux bleus et ses blocs arrondis.",
    "theme.metropolis": "Metropolis",
    "theme.metropolis.desc": "Beamer moderne, barre de titre sombre et ligne de progression orange.",
    "theme.moloch": "Moloch (Typst)",
    "theme.moloch.desc": "Palette Tomorrow claire, bandeau bleu, cartes blanches et barre de progression en pied.",
    "theme.swiss": "Suisse",
    "theme.swiss.desc": "Grotesque grasse, grille stricte et un seul accent rouge.",
    "theme.midnight": "Minuit",
    "theme.midnight.desc": "Mode sombre avec halos colorés et cartes en verre.",
    "theme.aurora": "Aurore",
    "theme.aurora.desc": "Dégradés pastel et cartes en verre dépoli.",
    "theme.editorial": "Éditorial",
    "theme.editorial.desc": "Mise en page magazine, filets et titres à empattements.",
    "theme.brutalist": "Néo-brutaliste",
    "theme.brutalist.desc": "Contours épais, ombres franches et couleurs vives.",
    "theme.blueprint": "Plan technique",
    "theme.blueprint.desc": "Papier quadrillé, cadre de dessin et cartouche en pied de page.",
    "theme.chalkboard": "Tableau noir",
    "theme.chalkboard.desc": "Ardoise verte dans un cadre en bois, écriture à la craie.",
    "theme.nord": "Nord",
    "theme.nord.desc": "Palette arctique, barre de titre flottante et ligne de progression.",
    "theme.forest": "Forest",
    "theme.forest.desc": "Réunions de recherche, titre vert sur un filet gris, ordre du jour en boutons et bandeau vert.",
    "home.details": "Informations",
    "home.description": "Description",
    "home.descriptionPlaceholder": "Public, objectif, durée…",
    "home.date": "Date de la présentation",
    "home.venue": "Lieu ou évènement",
    "home.venuePlaceholder": "Séminaire ML, Paris",
    "home.save": "Enregistrer",
    "home.all": "Toutes",
    "home.upcoming": "À venir",
    "home.starred": "Favoris",
    "home.archived": "Archivées",
    "home.tags": "Tags",
    "home.noTags": "Ajoutez des tags depuis une carte.",
    "home.noMatch": "Aucune présentation ne correspond à « {query} ».",
    "home.noArchived": "Aucune présentation archivée.",
    "home.noStarred": "Cliquez sur l'étoile d'une présentation pour la retrouver ici.",
    "home.empty": "Aucune présentation : créez-en une avec « Nouvelle présentation ».",
    "home.preview": "Aperçu",
    "home.star": "Favori",
    "home.more": "Plus d'actions",
    "home.modified": "modifiée {when}",
    "home.feedback": "retours",
    "home.archivedBadge": "archivée",
    "home.removeTag": "Retirer",
    "home.newTag": "nouveau tag",
    "home.open": "Ouvrir",
    "home.openTab": "Ouvrir dans un nouvel onglet",
    "home.edit": "Modifier les informations…",
    "home.duplicate": "Dupliquer",
    "home.copyCommand": "Copier la commande de capture",
    "home.archive": "Archiver",
    "home.unarchive": "Désarchiver",
    "home.archivedToast": "Présentation archivée",
    "home.unarchivedToast": "Présentation désarchivée",
    "home.delete": "Supprimer…",
    "home.deleteTitle": "Supprimer cette présentation ?",
    "home.deleteWarning": "Tout son dossier (slides, images, notes, retours) sera effacé du disque. Cette action est irréversible.",
    "home.deleteConfirm": "Supprimer définitivement",
    "home.deleted": "Présentation supprimée : {path}",
    "home.duplicated": "Copie créée : {path}",
    "home.copied": "Commande copiée",
    "home.saved": "Informations enregistrées",
    "home.today": "aujourd'hui",
    "home.tomorrow": "demain",
    "home.inDays": "dans {n} j",
    "home.past": "passée",
    "home.justNow": "à l'instant",
    "home.minutesAgo": "il y a {n} min",
    "home.hoursAgo": "il y a {n} h",
    "home.daysAgo": "il y a {n} j",
    "home.onDate": "le {date}",
    "home.folders": "Dossiers",
    "home.newFolder": "Nouveau dossier",
    "home.newSubfolder": "Nouveau sous-dossier…",
    "home.renameFolder": "Renommer…",
    "home.moveTo": "Déplacer vers…",
    "home.deleteFolder": "Supprimer le dossier…",
    "home.unfiled": "Non classées",
    "home.noFolders": "Créez un dossier avec +, puis glissez-y des présentations.",
    "home.folderName": "Nom du dossier",
    "home.folderIn": "Dans {folder}",
    "home.folderTop": "À la racine",
    "home.folderCreate": "Créer",
    "home.folderRenameTitle": "Renommer le dossier",
    "home.folderSlash": "Un nom ne peut pas contenir « / », créez plutôt un sous-dossier.",
    "home.folderDeleteTitle": "Supprimer le dossier « {name} » ?",
    "home.folderDeleteBody": "Son contenu ({n} présentations, {m} sous-dossiers) ira dans {parent}. Aucun fichier n'est effacé du disque.",
    "home.folderDeleteConfirm": "Supprimer le dossier",
    "home.folderDeleted": "Dossier supprimé",
    "home.folderCreated": "Dossier créé",
    "home.moved": "« {title} » déplacée vers {folder}",
    "home.movedMany": "{n} présentations déplacées vers {folder}",
    "home.folderMoved": "Dossier déplacé vers {folder}",
    "home.undo": "Annuler",
    "home.undone": "Déplacement annulé",
    "home.selectedOne": "1 sélectionnée",
    "home.selectedMany": "{n} sélectionnées",
    "home.selectAll": "Tout sélectionner",
    "home.clearSelection": "Désélectionner",
    "home.select": "Sélectionner",
    "home.pickFolder": "Chercher un dossier…",
    "home.createNamed": "Nouveau dossier « {name} »",
    "home.current": "actuel",
    "home.createIn": "Elle sera rangée dans {folder}.",
    "home.countPres": "{n} présentations",
    "home.countOne": "1 présentation",
    "home.noMatchTags": "Aucune présentation ici n'a tous ces tags.",
    "home.emptyFolder": "Ce dossier est vide. Glissez-y des présentations, ou utilisez « Déplacer vers… » dans leur menu.",
    "home.clearTags": "Retirer les tags",
    "home.removeFilter": "Retirer ce filtre",
    "home.noTagsHere": "Aucun tag ici.",
  },
});
translatePage();
const locale = () => (lang() === "fr" ? "fr-FR" : "en-GB");

/**
 * `folder`: the library folder being browsed ("" for the unfiled presentations), or null in a
 * view (All, Upcoming…). `tags`: the tags a presentation must all have. `selected`: paths of
 * the selected cards. `open`: folders unfolded in the side bar.
 */
const state = { items: [], folders: [], view: "all", folder: null, tags: [], query: "", sort: "modified", layout: "grid", menu: null, selected: new Set(), anchor: null, open: new Set() };
try {
  state.layout = localStorage.getItem(LAYOUT_KEY) || "grid";
  state.open = new Set(JSON.parse(localStorage.getItem(OPEN_KEY)) ?? []);
} catch {}

const $ = (selector) => document.querySelector(selector);
const cards = new Map();
const thumbs = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) target.style.setProperty("--scale", contentRect.width / 1920);
});

// ---------- data ----------

/** Reloads the list, but redraws nothing if it did not change (back on the tab). */
async function load() {
  const changes = setLibrary.changes;
  const text = await (await fetch("/__folders", { cache: "no-store" })).text();
  // A change made while the list was on its way is newer: this answer is dropped.
  if (text === load.last || changes !== setLibrary.changes) return;
  load.last = text;
  setLibrary(JSON.parse(text));
}

/** Presentations and folders, as the server returns them after a change (or a reload). */
function setLibrary({ items, folders }) {
  setLibrary.changes += 1;
  state.items = items;
  state.folders = folders;
  const paths = new Set(items.map((item) => item.path));
  for (const path of state.selected) if (!paths.has(path)) state.selected.delete(path);
  if (state.folder && !folders.includes(state.folder)) state.folder = parentOf(state.folder);
  render();
}

async function post(action, body) {
  const response = await fetch(`/__library/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || response.statusText);
  return data;
}

async function update(path, change) {
  try {
    const entry = await post("update", { path, ...change });
    setLibrary.changes += 1;
    state.items = state.items.map((item) => (item.path === path ? entry : item));
    render();
    return entry;
  } catch (error) {
    toast(error.message, true);
  }
}

// ---------- rendering ----------

setLibrary.changes = 0;

// ---------- folders ----------

const parentOf = (folder) => folder.split("/").slice(0, -1).join("/");
const nameOf = (folder) => folder.split("/").at(-1);
const within = (folder, ancestor) => folder === ancestor || folder.startsWith(`${ancestor}/`);
const hasChildren = (folder) => state.folders.some((f) => f !== folder && parentOf(f) === folder);
/** Direct subfolders, those that hold subfolders first (they carry a twisty), each group by name. */
const childrenOf = (folder) =>
  state.folders
    .filter((f) => parentOf(f) === folder && f !== "")
    .map((f) => [f, hasChildren(f)])
    .sort(([a, x], [b, y]) => y - x || nameOf(a).localeCompare(nameOf(b), lang()))
    .map(([f]) => f);
/** Readable name of a folder: "Teaching › M1", or "Unfiled" for the top level. */
const folderLabel = (folder) => (folder ? folder.split("/").join(" › ") : t("home.unfiled"));
const quoted = (folder) => (lang() === "fr" ? `« ${folderLabel(folder)} »` : `“${folderLabel(folder)}”`);

function saveOpen() {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...state.open]));
  } catch {}
}

/** Unfolds the folder's parents in the side bar, so that it can be seen. */
function reveal(folder) {
  for (let f = parentOf(folder); f; f = parentOf(f)) state.open.add(f);
  saveOpen();
}

/** Browses a folder ("" for the unfiled presentations). */
function goFolder(folder) {
  state.view = "all";
  state.folder = folder;
  if (folder) reveal(folder);
  render();
  scrollTo(0, 0);
}

// ---------- rendering ----------

/** Inside a folder, a search or a tag looks into its subfolders too: browsing shows one level. */
const recursive = () => Boolean(state.query || state.tags.length);

/** Presentations of the current view or folder, before tags and search. */
function scope() {
  return state.items.filter((item) => {
    if (state.view === "archived" ? !item.archived : item.archived) return false;
    if (state.folder !== null) {
      return state.folder && recursive() ? within(item.folder, state.folder) : item.folder === state.folder;
    }
    if (state.view === "starred" && !item.starred) return false;
    if (state.view === "upcoming" && !(item.date && item.date >= today())) return false;
    return true;
  });
}

const hasTags = (item, tags) => tags.every((tag) => item.tags.includes(tag));

function visible() {
  const query = state.query.toLowerCase();
  const list = scope().filter((item) => {
    if (!hasTags(item, state.tags)) return false;
    const text = `${item.title} ${item.name} ${item.year} ${item.tags.join(" ")} ${item.description} ${item.venue} ${item.folder}`.toLowerCase();
    return !query || query.split(/\s+/).every((word) => text.includes(word));
  });
  const by = {
    modified: (a, b) => b.modified - a.modified,
    title: (a, b) => a.title.localeCompare(b.title, lang()),
    year: (a, b) => b.year.localeCompare(a.year) || a.title.localeCompare(b.title, lang()),
  }[state.sort];
  // "Upcoming": closest talk first.
  if (state.view === "upcoming" && state.folder === null) return list.sort((a, b) => a.date.localeCompare(b.date));
  return list.sort((a, b) => b.starred - a.starred || by(a, b));
}

/** Active presentations in a folder and its subfolders. */
function countIn(folder) {
  return state.items.filter((item) => !item.archived && within(item.folder, folder)).length;
}

function renderTree() {
  const row = (folder, depth) => {
    const children = childrenOf(folder);
    const open = state.open.has(folder);
    const on = state.folder === folder && state.view !== "bib";
    return `<div class="hm-frow ${on ? "on" : ""}" style="--depth: ${depth}" data-drop="${escape(folder)}" data-drag-folder="${escape(folder)}" draggable="true">
        ${children.length ? `<button class="hm-twisty ${open ? "open" : ""}" data-toggle="${escape(folder)}" aria-label="${escape(folder)}">${icon(CHEVRON, 14)}</button>` : '<span class="hm-twisty"></span>'}
        <button class="hm-fname" data-folder="${escape(folder)}" title="${escape(folderLabel(folder))}">${icon(FOLDER, 17)}<span>${escape(nameOf(folder))}</span></button>
        <small>${countIn(folder) || ""}</small>
        <button class="hm-fmore" data-folder-menu="${escape(folder)}" title="${t("home.more")}">${icon(DOTS, 16)}</button>
      </div>${open ? children.map((child) => row(child, depth + 1)).join("") : ""}`;
  };
  const unfiled = state.items.filter((item) => !item.archived && !item.folder).length;
  const top = childrenOf("");
  $(".hm-tree").innerHTML =
    top.map((folder) => row(folder, 0)).join("") +
    (top.length ? "" : `<p class="hm-none">${t("home.noFolders")}</p>`) +
    `<div class="hm-frow hm-unfiled ${state.folder === "" && state.view !== "bib" ? "on" : ""}" style="--depth: 0" data-drop="" ${unfiled || !top.length ? "" : "data-only-drag"}>
        <span class="hm-twisty"></span>
        <button class="hm-fname" data-folder="">${icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 13h4l1.5 2h5l1.5-2h4"/>', 17)}<span>${t("home.unfiled")}</span></button>
        <small>${unfiled || ""}</small>
      </div>`;
}

function renderTags() {
  // Tags of the current place, with the number of presentations each one would leave.
  const base = scope();
  const tags = new Map();
  for (const item of base) {
    if (!hasTags(item, state.tags)) continue;
    for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  }
  for (const tag of state.tags) tags.set(tag, tags.get(tag) ?? 0);
  const any = state.items.some((item) => item.tags.length);
  $(".hm-tags").innerHTML =
    [...tags.entries()]
      .sort(([a], [b]) => a.localeCompare(b, lang()))
      .map(([tag, n]) => `<button data-tag="${escape(tag)}" class="${state.tags.includes(tag) ? "on" : ""}"><i style="background: ${tagColor(tag)}"></i><span>${escape(tag)}</span><small>${n}</small></button>`)
      .join("") || `<p class="hm-none">${any ? t("home.noTagsHere") : t("home.noTags")}</p>`;
}

function renderTitle() {
  const crumbs =
    state.folder === null
      ? `<span>${t(`home.${state.view}`)}</span>`
      : state.folder === ""
        ? `<span data-drop="">${t("home.unfiled")}</span>`
        : state.folder
            .split("/")
            .map((name, i, all) => {
              const path = all.slice(0, i + 1).join("/");
              return i === all.length - 1
                ? `<span data-drop="${escape(path)}">${escape(name)}</span>`
                : `<button class="hm-crumb" data-folder="${escape(path)}" data-drop="${escape(path)}">${escape(name)}</button><span class="hm-sep">${icon(CHEVRON, 16)}</span>`;
            })
            .join("");
  const icon0 = state.folder ? `<span class="hm-title-icon">${icon(FOLDER, 22)}</span>` : "";
  const tags = state.tags
    .map((tag) => `<span class="hm-chip hm-filter" style="--tag: ${tagColor(tag)}"><button data-tag="${escape(tag)}" title="${t("home.removeFilter")}">${escape(tag)}<b>×</b></button></span>`)
    .join("");
  $(".hm-title").innerHTML = `${icon0}<span class="hm-crumbs">${crumbs}</span>${tags ? `<span class="hm-filters">${tags}</span>` : ""}`;
}

/** Subfolders of the folder being browsed, as tiles that open and take drops. */
function renderFolderTiles() {
  const node = $(".hm-folders");
  const show = Boolean(state.folder !== null && state.folder && !recursive());
  node.hidden = !show;
  if (!show) return (node.innerHTML = "");
  const tiles = childrenOf(state.folder).map((folder) => {
    const n = countIn(folder);
    return `<button class="hm-ftile" data-folder="${escape(folder)}" data-drop="${escape(folder)}" data-drag-folder="${escape(folder)}" draggable="true">
        ${icon(FOLDER, 26)}<span><strong>${escape(nameOf(folder))}</strong><small>${n === 1 ? t("home.countOne") : t("home.countPres", { n })}</small></span></button>`;
  });
  tiles.push(`<button class="hm-ftile hm-ftile-new" data-action="new-folder">${icon(PLUS, 22)}<span>${t("home.newFolder")}</span></button>`);
  node.innerHTML = tiles.join("");
}

function render() {
  const active = state.items.filter((item) => !item.archived);
  const counts = { upcoming: active.filter((i) => i.date && i.date >= today()).length, all: active.length, starred: active.filter((i) => i.starred).length, archived: state.items.length - active.length };
  $(".hm-views").innerHTML =
    VIEWS.map(
      ([id, paths]) => `<button data-view="${id}" class="${state.view === id && state.folder === null ? "on" : ""}">${icon(paths)}<span>${t(`home.${id}`)}</span><small>${counts[id]}</small></button>`,
    ).join("") +
    `<hr /><button data-view="bib" class="${state.view === "bib" ? "on" : ""}">${icon(BOOK)}<span>${t("bib.title")}</span>${bib.missing() ? `<i class="hm-alert" title="${t("bib.filter.missing")}"></i>` : ""}<small>${bib.count()}</small></button>`;
  renderTree();

  // Bibliography view: the cards and their tools give way to the references.
  const inBib = state.view === "bib";
  for (const node of [$(".hm-cards"), $(".hm-sort"), $(".hm-bar .hm-segment"), $(".hm-folders")]) node.hidden = inBib;
  $(".hm-bib").hidden = !inBib;
  $(".hm-search input").placeholder = inBib ? t("bib.search") : t("home.search");
  if (inBib) {
    $(".hm-empty").hidden = true;
    $(".hm-selbar").hidden = true;
    $(".hm-title").textContent = t("bib.title");
    renderTags();
    return bib.render(state.query);
  }

  renderTags();
  renderTitle();
  renderFolderTiles();
  const list = visible();
  const container = $(".hm-cards");
  container.className = `hm-cards ${state.layout}`;
  container.classList.toggle("selecting", state.selected.size > 0);
  document.querySelectorAll("[data-layout]").forEach((b) => b.classList.toggle("on", b.dataset.layout === state.layout));
  const shown = new Set(list.map((item) => item.path));
  for (const [path, card] of cards) card.hidden = !shown.has(path);
  // Cards never move in the DOM (moving an iframe reloads it):
  // the display order goes through the CSS `order` property.
  list.forEach((item, rank) => {
    const card = cardFor(item);
    fill(card, item);
    card.style.order = rank;
    if (card.parentNode !== container) container.appendChild(card);
  });
  const empty = $(".hm-empty");
  const tiles = state.folder && !recursive() && childrenOf(state.folder).length;
  empty.hidden = list.length > 0 || Boolean(tiles);
  // With tags on, the message offers to clear them, the usual reason for an empty page.
  const clear = state.tags.length ? ` <button class="hm-link" data-action="clear-tags">${t("home.clearTags")}</button>` : "";
  empty.innerHTML = state.query
    ? escape(t("home.noMatch", { query: state.query })) + clear
    : state.tags.length
      ? t("home.noMatchTags") + clear
      : state.folder !== null && state.folder
        ? t("home.emptyFolder")
        : state.view === "archived"
          ? t("home.noArchived")
          : state.view === "starred"
            ? t("home.noStarred")
            : t("home.empty");
  renderSelection();
}

function renderSelection() {
  const bar = $(".hm-selbar");
  const n = state.selected.size;
  bar.hidden = n === 0;
  for (const [path, card] of cards) card.classList.toggle("selected", state.selected.has(path));
  if (!n) return;
  bar.querySelector(".hm-selcount").textContent = n === 1 ? t("home.selectedOne") : t("home.selectedMany", { n });
}

/** Thumbnail address: the still copy if it is up to date, the presentation itself otherwise. */
const thumbUrl = (item) => (item.snapshot ? `/${item.path}/__thumb` : `/${item.path}/?thumb&v=${item.modified}#/1/99`);

/** One card per presentation, created once: its thumbnail (iframe) is never reloaded. */
function cardFor(item) {
  if (cards.has(item.path)) return cards.get(item.path);
  const card = document.createElement("article");
  card.className = "hm-card";
  card.dataset.path = item.path;
  card.draggable = true;
  card.innerHTML = `
    <a class="hm-thumb" href="/${item.path}/?edit" tabindex="-1" draggable="false">
      <iframe src="${thumbUrl(item)}" loading="lazy" tabindex="-1" title="${t("home.preview")}"></iframe>
    </a>
    <button class="hm-select" data-action="select" title="${t("home.select")}">${icon(CHECK, 16)}</button>
    <div class="hm-info">
      <div class="hm-head">
        <a class="hm-name" href="/${item.path}/?edit" draggable="false"></a>
        <button class="hm-icon hm-star" data-action="star" title="${t("home.star")}">${icon(STAR)}</button>
        <button class="hm-icon" data-action="menu" title="${t("home.more")}">${icon(DOTS)}</button>
      </div>
      <div class="hm-when"></div>
      <p class="hm-desc"></p>
      <div class="hm-meta"></div>
      <div class="hm-chips"></div>
    </div>`;
  thumbs.observe(card.querySelector(".hm-thumb"));
  cards.set(item.path, card);
  return card;
}

function fill(card, item) {
  // The thumbnail is reloaded only if the presentation changed since.
  if (card.dataset.modified && Number(card.dataset.modified) !== item.modified) {
    card.querySelector("iframe").src = thumbUrl(item);
  }
  card.dataset.modified = item.modified;
  card.classList.toggle("archived", item.archived);
  card.querySelector(".hm-name").textContent = item.title;
  card.querySelector(".hm-star").classList.toggle("on", item.starred);
  const meta = [item.year, `<code>${escape(item.name)}</code>`, t("home.modified", { when: ago(item.modified) })];
  // Where it is filed, when that is not the folder being browsed.
  if (item.folder && item.folder !== state.folder) {
    meta.unshift(`<button class="hm-where" data-folder="${escape(item.folder)}" title="${escape(folderLabel(item.folder))}">${icon(FOLDER, 14)}${escape(nameOf(item.folder))}</button>`);
  }
  if (item.feedback) meta.push(`<span class="hm-badge">${t("home.feedback")}</span>`);
  if (item.archived) meta.push(`<span class="hm-badge">${t("home.archivedBadge")}</span>`);
  card.querySelector(".hm-meta").innerHTML = meta.join('<span class="hm-dot">·</span>');
  const when = card.querySelector(".hm-when");
  when.hidden = !item.date && !item.venue;
  when.innerHTML = [
    item.date ? `<span class="hm-when-item">${icon('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', 15)}${longDate(item.date)}${soon(item.date)}</span>` : "",
    item.venue ? `<span class="hm-when-item">${icon('<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11Z"/><circle cx="12" cy="10" r="2.2"/>', 15)}${escape(item.venue)}</span>` : "",
  ].join("");
  const desc = card.querySelector(".hm-desc");
  desc.hidden = !item.description;
  desc.textContent = item.description;
  const chips = card.querySelector(".hm-chips");
  if (chips.querySelector("input")) return;
  chips.innerHTML =
    item.tags.map((tag) => `<span class="hm-chip" style="--tag: ${tagColor(tag)}"><button data-tag="${escape(tag)}">${escape(tag)}</button><button data-untag="${escape(tag)}" title="${t("home.removeTag")}">×</button></span>`).join("") +
    `<button class="hm-addtag" data-action="tag">${icon('<path d="M12 6v12M6 12h12"/>', 14)}tag</button>`;
}

// ---------- tags ----------

function editTag(card) {
  const item = state.items.find((i) => i.path === card.dataset.path);
  const chips = card.querySelector(".hm-chips");
  const all = [...new Set(state.items.flatMap((i) => i.tags))].filter((t) => !item.tags.includes(t));
  chips.querySelector(".hm-addtag").outerHTML = `<input class="hm-taginput" list="hm-taglist" placeholder="${t("home.newTag")}" maxlength="40" /><datalist id="hm-taglist">${all.map((t) => `<option value="${escape(t)}">`).join("")}</datalist>`;
  const input = chips.querySelector("input");
  input.focus();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const value = input.value.trim();
    input.remove();
    if (save && value && !item.tags.includes(value)) await update(item.path, { tags: [...item.tags, value] });
    else render();
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
    event.stopPropagation();
  });
  input.addEventListener("blur", () => finish(true));
}

// ---------- context menu ----------

function openMenu(button, item) {
  const menu = $(".hm-menu");
  state.menu = item.path;
  menu.innerHTML = `
    <button data-menu="open">${icon('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')}${t("home.open")}</button>
    <button data-menu="tab">${icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16"/>')}${t("home.openTab")}</button>
    <button data-menu="move">${icon(FOLDER)}${t("home.moveTo")}</button>
    <button data-menu="edit">${icon('<path d="m4 20 4-1 11-11-3-3L5 16l-1 4Z"/>')}${t("home.edit")}</button>
    <button data-menu="duplicate">${icon('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>')}${t("home.duplicate")}</button>
    <button data-menu="command">${icon('<path d="m5 8 4 4-4 4M12 16h7"/>')}${t("home.copyCommand")}</button>
    <hr />
    <button data-menu="archive">${icon(VIEWS[3][1])}${item.archived ? t("home.unarchive") : t("home.archive")}</button>
    <button data-menu="delete" class="hm-menu-danger">${icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>')}${t("home.delete")}</button>`;
  place(menu, button);
}

/** Places a floating menu under its button if it fits, above otherwise, inside the window. */
function place(menu, button) {
  const box = button.getBoundingClientRect();
  const margin = 12;
  menu.hidden = false;
  menu.style.maxHeight = `${innerHeight - 2 * margin}px`;
  const { offsetWidth: width, offsetHeight: height } = menu;
  // Below the button if it fits, otherwise above it, and always inside the window.
  const below = box.bottom + 6;
  const top = below + height <= innerHeight - margin ? below : Math.max(margin, box.top - 6 - height);
  Object.assign(menu.style, { top: `${top}px`, left: `${Math.max(margin, Math.min(innerWidth - width - margin, box.right - width))}px` });
}

// The menu is fixed in the window: it closes when the page scrolls instead of floating away.
addEventListener("scroll", () => state.menu && closeMenu(), { capture: true, passive: true });

function closeMenu() {
  $(".hm-menu").hidden = true;
  state.menu = null;
}

function openFolderMenu(button, folder) {
  const menu = $(".hm-menu");
  state.menu = `folder:${folder}`;
  menu.innerHTML = `
    <button data-fmenu="new">${icon(PLUS)}${t("home.newSubfolder")}</button>
    <button data-fmenu="rename">${icon('<path d="m4 20 4-1 11-11-3-3L5 16l-1 4Z"/>')}${t("home.renameFolder")}</button>
    <button data-fmenu="move">${icon(FOLDER)}${t("home.moveTo")}</button>
    <hr />
    <button data-fmenu="delete" class="hm-menu-danger">${icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>')}${t("home.deleteFolder")}</button>`;
  place(menu, button);
  menu.dataset.folder = folder;
}

function folderMenuAction(action) {
  const folder = $(".hm-menu").dataset.folder;
  const anchor = document.querySelector(`.hm-frow[data-drag-folder="${CSS.escape(folder)}"] .hm-fmore`);
  closeMenu();
  if (action === "new") openFolderDialog({ parent: folder });
  else if (action === "rename") openFolderDialog({ rename: folder });
  else if (action === "delete") askDeleteFolder(folder);
  else if (action === "move") openPicker(anchor, { folder });
}

// ---------- moving ----------

/** Moves presentations into a folder, with an undo in the toast. */
async function movePaths(paths, folder) {
  const before = new Map(paths.map((path) => [path, state.items.find((i) => i.path === path)?.folder ?? ""]));
  const moving = paths.filter((path) => before.get(path) !== folder);
  if (!moving.length) return;
  try {
    setLibrary(await post("move", { paths: moving, folder }));
  } catch (error) {
    return toast(error.message, true);
  }
  state.selected.clear();
  renderSelection();
  flashFolder(folder);
  const first = state.items.find((i) => i.path === moving[0]);
  const text = moving.length === 1 ? t("home.moved", { title: first?.title ?? "", folder: quoted(folder) }) : t("home.movedMany", { n: moving.length, folder: quoted(folder) });
  toast(text, false, async () => {
    // Back to where each one was.
    const groups = new Map();
    for (const path of moving) groups.set(before.get(path), [...(groups.get(before.get(path)) ?? []), path]);
    try {
      let library;
      for (const [origin, group] of groups) library = await post("move", { paths: group, folder: origin });
      setLibrary(library);
      toast(t("home.undone"));
    } catch (error) {
      toast(error.message, true);
    }
  });
}

/**
 * Renames a folder on the server and follows it when it is the one being browsed (or holds
 * it). The browsed folder must change before the new library comes in, which would otherwise
 * send the page back to the parent of a folder it no longer finds.
 */
async function renameFolder(folder, to) {
  const library = await post("folder-rename", { folder, to });
  if (state.folder !== null && within(state.folder, folder)) state.folder = to + state.folder.slice(folder.length);
  setLibrary(library);
}

/** Moves a folder (with its content) inside another one ("" for the top level). */
async function moveFolder(folder, into) {
  const to = into ? `${into}/${nameOf(folder)}` : nameOf(folder);
  if (to === folder || within(into, folder)) return;
  const wasOpen = state.open.has(folder);
  try {
    await renameFolder(folder, to);
  } catch (error) {
    return toast(error.message, true);
  }
  if (wasOpen) state.open.add(to);
  if (into) state.open.add(into);
  reveal(to);
  render();
  flashFolder(to);
  toast(t("home.folderMoved", { folder: quoted(into) }), false, async () => {
    try {
      await renameFolder(to, folder);
      render();
      toast(t("home.undone"));
    } catch (error) {
      toast(error.message, true);
    }
  });
}

/** Briefly highlights a folder of the side bar, where something just went. */
function flashFolder(folder) {
  if (folder) reveal(folder);
  renderTree();
  const row = document.querySelector(`.hm-frow[data-drop="${CSS.escape(folder)}"]`);
  if (!row) return;
  row.classList.remove("flash");
  void row.offsetWidth;
  row.classList.add("flash");
  row.scrollIntoView({ block: "nearest" });
}

// ---------- folder picker ("Move to…") ----------

/**
 * Searchable list of folders under `anchor`. `paths`: presentations to move, or `folder`: a
 * folder to move (its own branch cannot be picked). Typing a name that does not exist offers
 * to create it, with "/" for a subfolder.
 */
function openPicker(anchor, { paths = null, folder = null }) {
  closeMenu();
  const picker = $(".hm-picker");
  const current = paths ? new Set(paths.map((path) => state.items.find((i) => i.path === path)?.folder ?? "")) : new Set([parentOf(folder)]);
  const blocked = (f) => folder !== null && within(f, folder);
  picker.innerHTML = `<input type="search" placeholder="${t("home.pickFolder")}" spellcheck="false" /><div class="hm-picklist"></div>`;
  const input = picker.querySelector("input");
  const list = picker.querySelector(".hm-picklist");
  let rows = [];
  let active = 0;

  const draw = () => {
    const query = input.value.trim();
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = ["", ...state.folders].filter((f) => !blocked(f) && words.every((w) => folderLabel(f).toLowerCase().includes(w)));
    rows = matches.map((f) => ({ folder: f }));
    const name = query.replace(/\s*\/\s*/g, "/").replace(/^\/+|\/+$/g, "");
    if (name && !state.folders.includes(name) && !blocked(name)) rows.push({ folder: name, create: true });
    active = Math.min(active, Math.max(rows.length - 1, 0));
    list.innerHTML = rows
      .map(({ folder: f, create }, i) => {
        const depth = query || !f ? 0 : f.split("/").length - 1;
        const label = create ? t("home.createNamed", { name: escape(folderLabel(f)) }) : escape(query ? folderLabel(f) : f ? nameOf(f) : t("home.unfiled"));
        const here = current.size === 1 && current.has(f) && !create ? `<small>${t("home.current")}</small>` : "";
        return `<button data-pick="${i}" class="${i === active ? "active" : ""} ${create ? "create" : ""}" style="--depth: ${depth}">${icon(create ? PLUS : FOLDER, 16)}<span>${label}</span>${here}</button>`;
      })
      .join("");
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  };

  const choose = async (i) => {
    const row = rows[i];
    if (!row) return;
    closePicker();
    if (row.create) {
      try {
        setLibrary(await post("folder-new", { folder: row.folder }));
      } catch (error) {
        return toast(error.message, true);
      }
    }
    if (paths) movePaths(paths, row.folder);
    else moveFolder(folder, row.folder);
  };

  input.addEventListener("input", () => ((active = 0), draw()));
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") active = Math.min(active + 1, rows.length - 1);
    else if (event.key === "ArrowUp") active = Math.max(active - 1, 0);
    else if (event.key === "Enter") return event.preventDefault(), choose(active);
    else if (event.key === "Escape") return event.stopPropagation(), closePicker();
    else return;
    event.preventDefault();
    draw();
  });
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-pick]");
    if (button) choose(Number(button.dataset.pick));
  });
  draw();
  if (anchor) place(picker, anchor);
  else {
    picker.hidden = false;
    Object.assign(picker.style, { top: "20vh", left: `${(innerWidth - picker.offsetWidth) / 2}px` });
  }
  input.focus();
}

function closePicker() {
  $(".hm-picker").hidden = true;
}

// ---------- folder dialogs ----------

const folderForm = $(".hm-folderdlg .hm-dialog");

/** New folder inside `parent` ("" for the top level), or renaming of the folder `rename`. */
function openFolderDialog({ parent = "", rename = null }) {
  folderForm.dataset.parent = rename !== null ? parentOf(rename) : parent;
  folderForm.dataset.rename = rename ?? "";
  folderForm.querySelector("h2").textContent = rename !== null ? t("home.folderRenameTitle") : t("home.newFolder");
  folderForm.querySelector("[type=submit]").textContent = rename !== null ? t("home.save") : t("home.folderCreate");
  const where = folderForm.dataset.parent;
  folderForm.querySelector(".hm-path").textContent = where ? t("home.folderIn", { folder: quoted(where) }) : t("home.folderTop");
  folderForm.name.value = rename !== null ? nameOf(rename) : "";
  folderForm.querySelector(".hm-error").textContent = "";
  $(".hm-folderdlg").hidden = false;
  folderForm.name.select();
}

folderForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = folderForm.name.value.trim();
  if (name.includes("/")) return (folderForm.querySelector(".hm-error").textContent = t("home.folderSlash"));
  const { parent, rename } = folderForm.dataset;
  const folder = parent ? `${parent}/${name}` : name;
  try {
    if (rename) {
      const wasOpen = state.open.has(rename);
      await renameFolder(rename, folder);
      if (wasOpen) state.open.add(folder);
    } else {
      setLibrary(await post("folder-new", { folder }));
      toast(t("home.folderCreated"));
    }
  } catch (error) {
    return (folderForm.querySelector(".hm-error").textContent = error.message);
  }
  closeModals();
  if (parent) state.open.add(parent);
  saveOpen();
  render();
  flashFolder(folder);
});

const folderDeleteForm = $(".hm-folderdelete .hm-dialog");

/** An empty folder goes at once, otherwise a dialog says where its content goes. */
function askDeleteFolder(folder) {
  const n = state.items.filter((item) => within(item.folder, folder)).length;
  const m = state.folders.filter((f) => f !== folder && within(f, folder)).length;
  if (!n && !m) return deleteFolder(folder);
  folderDeleteForm.dataset.folder = folder;
  folderDeleteForm.querySelector("h2").textContent = t("home.folderDeleteTitle", { name: nameOf(folder) });
  folderDeleteForm.querySelector(".hm-folderdelete-body").textContent = t("home.folderDeleteBody", { n, m, parent: quoted(parentOf(folder)) });
  folderDeleteForm.querySelector(".hm-error").textContent = "";
  $(".hm-folderdelete").hidden = false;
  folderDeleteForm.querySelector("[data-action='cancel']").focus();
}

async function deleteFolder(folder) {
  try {
    setLibrary(await post("folder-delete", { folder }));
  } catch (error) {
    folderDeleteForm.querySelector(".hm-error").textContent = error.message;
    return toast(error.message, true);
  }
  closeModals();
  toast(t("home.folderDeleted"));
}

folderDeleteForm.addEventListener("submit", (event) => {
  event.preventDefault();
  deleteFolder(folderDeleteForm.dataset.folder);
});

// ---------- selection ----------

function toggleSelect(path, range = false) {
  const order = visible().map((item) => item.path);
  if (range && state.anchor && order.includes(state.anchor)) {
    const [a, b] = [order.indexOf(state.anchor), order.indexOf(path)].sort((x, y) => x - y);
    for (const p of order.slice(a, b + 1)) state.selected.add(p);
  } else if (state.selected.has(path)) state.selected.delete(path);
  else state.selected.add(path);
  state.anchor = path;
  $(".hm-cards").classList.toggle("selecting", state.selected.size > 0);
  renderSelection();
}

function clearSelection() {
  state.selected.clear();
  state.anchor = null;
  $(".hm-cards").classList.remove("selecting");
  renderSelection();
}

// ---------- drag and drop ----------

/** What is being dragged: { paths } (presentations) or { folder }. */
let drag = null;
let dragTimer = null;

function startDrag(event, data, label) {
  drag = data;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", label);
  const ghost = $(".hm-ghost");
  ghost.innerHTML = `${icon(data.folder !== undefined ? FOLDER : '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M12 16v3M8 19h8"/>', 16)}<span>${escape(label)}</span>`;
  event.dataTransfer.setDragImage(ghost, 14, 14);
  // After the browser took its picture of the dragged element.
  requestAnimationFrame(() => document.body.classList.add("hm-dragging"));
}

function endDrag() {
  drag = null;
  clearTimeout(dragTimer);
  document.body.classList.remove("hm-dragging");
  document.querySelectorAll(".drop-on, .dragged").forEach((node) => node.classList.remove("drop-on", "dragged"));
}

/** Whether the dragged thing may go into this folder. */
function accepts(folder) {
  if (!drag || folder === undefined) return false;
  if (drag.folder !== undefined) return !within(folder, drag.folder) && parentOf(drag.folder) !== folder;
  return drag.paths.some((path) => state.items.find((i) => i.path === path)?.folder !== folder);
}

document.addEventListener("dragstart", (event) => {
  const card = event.target.closest?.(".hm-card");
  const row = event.target.closest?.("[data-drag-folder]");
  if (card) {
    const path = card.dataset.path;
    const paths = state.selected.has(path) ? [...state.selected] : [path];
    const item = state.items.find((i) => i.path === path);
    startDrag(event, { paths }, paths.length === 1 ? item.title : t("home.countPres", { n: paths.length }));
    for (const p of paths) cards.get(p)?.classList.add("dragged");
  } else if (row) {
    startDrag(event, { folder: row.dataset.dragFolder }, nameOf(row.dataset.dragFolder));
    row.classList.add("dragged");
  }
});

document.addEventListener("dragend", endDrag);

document.addEventListener("dragover", (event) => {
  const target = event.target.closest?.("[data-drop]");
  document.querySelectorAll(".drop-on").forEach((node) => node !== target && node.classList.remove("drop-on"));
  if (!target || !accepts(target.dataset.drop)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  if (target.classList.contains("drop-on")) return;
  target.classList.add("drop-on");
  // Hovering a closed folder of the side bar opens it, to reach its subfolders.
  clearTimeout(dragTimer);
  const folder = target.dataset.drop;
  if (target.matches(".hm-frow") && folder && !state.open.has(folder) && childrenOf(folder).length) {
    dragTimer = setTimeout(() => {
      state.open.add(folder);
      saveOpen();
      renderTree();
    }, 650);
  }
});

document.addEventListener("drop", (event) => {
  const target = event.target.closest?.("[data-drop]");
  if (!target || !drag || !accepts(target.dataset.drop)) return;
  event.preventDefault();
  const data = drag;
  endDrag();
  if (data.folder !== undefined) moveFolder(data.folder, target.dataset.drop);
  else movePaths(data.paths, target.dataset.drop);
});

async function menuAction(action) {
  const item = state.items.find((i) => i.path === state.menu);
  closeMenu();
  if (!item) return;
  if (action === "open") location.assign(`/${item.path}/?edit`);
  else if (action === "move") openPicker(cards.get(item.path)?.querySelector("[data-action='menu']"), { paths: [item.path] });
  else if (action === "edit") openEdit(item);
  else if (action === "delete") openDelete(item);
  else if (action === "tab") open(`/${item.path}/`, "_blank");
  else if (action === "archive") {
    await update(item.path, { archived: !item.archived });
    toast(item.archived ? t("home.unarchivedToast") : t("home.archivedToast"));
  } else if (action === "duplicate") {
    try {
      const { path } = await post("duplicate", { path: item.path });
      await load();
      toast(t("home.duplicated", { path }));
      bib.load();
    } catch (error) {
      toast(error.message, true);
    }
  } else if (action === "command") {
    const command = `.venv/bin/python tools/capture.py ${item.path}`;
    try {
      await navigator.clipboard.writeText(command);
      toast(t("home.copied"));
    } catch {
      toast(command);
    }
  }
}

// ---------- new presentation and details ----------

const form = $(".hm-create .hm-dialog");
const editForm = $(".hm-edit .hm-dialog");
const closeModals = () => document.querySelectorAll(".hm-modal").forEach((m) => (m.hidden = true));

function openEdit(item) {
  editForm.dataset.path = item.path;
  editForm.title.value = item.title;
  editForm.description.value = item.description;
  editForm.date.value = item.date;
  editForm.venue.value = item.venue;
  editForm.querySelector(".hm-error").textContent = "";
  $(".hm-edit").hidden = false;
  editForm.title.focus();
}

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const change = { title: editForm.title.value, description: editForm.description.value, date: editForm.date.value, venue: editForm.venue.value };
  try {
    const entry = await post("update", { path: editForm.dataset.path, ...change });
    state.items = state.items.map((item) => (item.path === entry.path ? entry : item));
    closeModals();
    render();
    toast(t("home.saved"));
  } catch (error) {
    editForm.querySelector(".hm-error").textContent = error.message;
  }
});

const deleteForm = $(".hm-delete .hm-dialog");

function openDelete(item) {
  deleteForm.dataset.path = item.path;
  deleteForm.querySelector(".hm-delete-name").innerHTML = `<strong>${escape(item.title)}</strong><code>${escape(item.path)}</code>`;
  deleteForm.querySelector(".hm-error").textContent = "";
  $(".hm-delete").hidden = false;
  // Focus on "Cancel": pressing Enter by reflex must not delete anything.
  deleteForm.querySelector("[data-action='cancel']").focus();
}

deleteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const { path } = await post("delete", { path: deleteForm.dataset.path });
    cards.get(path)?.remove();
    cards.delete(path);
    state.items = state.items.filter((item) => item.path !== path);
    closeModals();
    render();
    toast(t("home.deleted", { path }));
    bib.load();
  } catch (error) {
    deleteForm.querySelector(".hm-error").textContent = error.message;
  }
});

let nameEdited = false;

/** Template cards, built once: each preview is the template itself (iframe on /__template/). */
function renderThemes() {
  const box = form.querySelector(".hm-themes");
  if (!box.children.length) {
    box.innerHTML = THEMES.map(
      (id) => `<button type="button" class="hm-theme" data-theme="${id}" role="radio">
        <span class="hm-thumb"><iframe src="/__template/${id}/index.html?thumb#/3/99" loading="lazy" tabindex="-1" title="${t(`theme.${id}`)}"></iframe></span>
        <strong>${t(`theme.${id}`)}</strong><small>${t(`theme.${id}.desc`)}</small>
      </button>`,
    ).join("");
    box.querySelectorAll(".hm-thumb").forEach((thumb) => thumbs.observe(thumb));
  }
  pickTheme(form.theme.value);
}

function pickTheme(id) {
  form.theme.value = id;
  form.querySelectorAll(".hm-theme").forEach((card) => {
    card.classList.toggle("on", card.dataset.theme === id);
    card.setAttribute("aria-checked", card.dataset.theme === id);
  });
}

// Hovering a template shows its title page, leaving it goes back to the content slide.
form.addEventListener("mouseover", (event) => previewSlide(event, 1));
form.addEventListener("mouseout", (event) => previewSlide(event, 3));
function previewSlide(event, slide) {
  const card = event.target.closest(".hm-theme");
  if (!card || card.contains(event.relatedTarget)) return;
  try {
    card.querySelector("iframe").contentWindow.location.hash = `#/${slide}/99`;
  } catch {}
}

function openModal() {
  form.reset();
  nameEdited = false;
  form.year.value = new Date().getFullYear();
  try {
    form.author.value = localStorage.getItem(AUTHOR_KEY) ?? "";
  } catch {}
  renderThemes();
  form.querySelector(".hm-error").textContent = "";
  previewPath();
  $(".hm-create").hidden = false;
  form.title.focus();
}

const slug = (text) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48);

function previewPath() {
  const shelf = state.folder ? ` ${escape(t("home.createIn", { folder: quoted(state.folder) }))}` : "";
  form.querySelector(".hm-path").innerHTML = `<code>presentations/${escape(form.year.value || "…")}/${escape(form.name.value || "…")}</code>${shelf}`;
}

form.addEventListener("input", (event) => {
  if (event.target === form.name) nameEdited = true;
  if (event.target === form.title && !nameEdited) form.name.value = slug(form.title.value);
  previewPath();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const { path } = await post("new", { title: form.title.value, name: form.name.value, year: form.year.value, author: form.author.value, theme: form.theme.value, folder: state.folder ?? "" });
    try {
      localStorage.setItem(AUTHOR_KEY, form.author.value.trim());
    } catch {}
    location.assign(`/${path}/?edit`);
  } catch (error) {
    form.querySelector(".hm-error").textContent = error.message;
  }
});

// ---------- events ----------

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button, a");
  if (!event.target.closest(".hm-menu") && !target?.matches("[data-action='menu'], [data-folder-menu]")) closeMenu();
  if (!event.target.closest(".hm-picker")) closePicker();
  if (event.target.classList.contains("hm-modal")) closeModals();
  const card = event.target.closest(".hm-card");
  // While cards are selected, a click on a card adds or removes it (Shift: a range).
  if (card && (state.selected.size || event.shiftKey) && !target?.closest(".hm-head button, .hm-chips, .hm-where")) {
    event.preventDefault();
    return toggleSelect(card.dataset.path, event.shiftKey);
  }
  if (!target) return;
  const item = card && state.items.find((i) => i.path === card.dataset.path);
  const { view, tag, untag, layout, action, menu, fmenu, toggle, folderMenu } = target.dataset;
  if (view) {
    state.view = view;
    state.folder = null;
    render();
    // Citations may have changed since the last visit (slides edited, presentation deleted).
    if (view === "bib") bib.load();
  } else if (target.dataset.folder !== undefined) goFolder(target.dataset.folder);
  else if (toggle !== undefined) {
    state.open.has(toggle) ? state.open.delete(toggle) : state.open.add(toggle);
    saveOpen();
    renderTree();
  } else if (folderMenu !== undefined) state.menu === `folder:${folderMenu}` ? closeMenu() : openFolderMenu(target, folderMenu);
  else if (fmenu) folderMenuAction(fmenu);
  else if (tag !== undefined) {
    if (state.view === "bib") state.view = "all";
    // A tag of a card adds the filter, one of the side bar or of the title switches it.
    state.tags = state.tags.includes(tag) ? (card ? state.tags : state.tags.filter((t) => t !== tag)) : [...state.tags, tag];
    render();
  }
  else if (untag !== undefined) update(item.path, { tags: item.tags.filter((t) => t !== untag) });
  else if (layout) {
    state.layout = layout;
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {}
    render();
  } else if (menu) menuAction(menu);
  else if (action === "star") update(item.path, { starred: !item.starred });
  else if (action === "menu") state.menu === item.path ? closeMenu() : openMenu(target, item);
  else if (action === "tag") editTag(card);
  else if (action === "select") toggleSelect(item.path, event.shiftKey);
  else if (action === "select-all") {
    for (const i of visible()) state.selected.add(i.path);
    renderSelection();
  } else if (action === "select-clear") clearSelection();
  else if (action === "select-move") openPicker(target, { paths: [...state.selected] });
  else if (action === "clear-tags") (state.tags = []), render();
  else if (action === "new-folder") openFolderDialog({ parent: state.folder ?? "" });
  else if (action === "toast-undo") toastUndo();
  else if (action === "new") openModal();
  else if (target.dataset.theme) pickTheme(target.dataset.theme);
  else if (action === "cancel") closeModals();
  else if (action === "help") welcome.open();
  else if (action === "settings") options.toggle(true);
  else if (action === "theme") {
    settings.ui = uiTheme() === "dark" ? "light" : "dark";
    saveSettings();
  }
});

$(".hm-search input").addEventListener("input", (event) => {
  state.query = event.target.value.trim();
  render();
});

$(".hm-sort").addEventListener("change", (event) => {
  state.sort = event.target.value;
  render();
});

document.addEventListener("keydown", (event) => {
  if (options.handleKey(event)) return event.preventDefault();
  const typing = event.target.closest?.("input, textarea, select");
  if (!typing && actionFor(event) === "options" && !document.querySelector(".hm-modal:not([hidden])")) {
    event.preventDefault();
    return options.toggle(true);
  }
  if (event.key === "Escape") {
    if (!document.querySelector(".hm-modal:not([hidden])") && $(".hm-menu").hidden && $(".hm-picker").hidden) clearSelection();
    closeMenu();
    closePicker();
    closeModals();
    if (document.activeElement === $(".hm-search input")) document.activeElement.blur();
  } else if (event.key === "?" && !event.target.closest("input, textarea") && document.querySelector(".hm-modal:not([hidden])") === null) {
    welcome.open();
  } else if (event.key === "/" && !event.target.closest("input")) {
    event.preventDefault();
    $(".hm-search input").focus();
  }
});

addEventListener("focus", () => (load(), bib.load()));

// Bibliography view (sidebar): presentations/references.bib.
const bib = createHomeBib({ section: $(".hm-bib"), toast, onChange: () => render() });

// Options window (gear button or `o`): the presentation's options, without Export.
loadStyle("options.css");
const options = createOptions({ tabs: ["look", "keys", "pen"], home: false });

// Welcome window and guided tour (first visit, "?" button or key).
const welcome = setupWelcome({
  reset() {
    closeMenu();
    closeModals();
    Object.assign(state, { view: "all", folder: null, tags: [], query: "" });
    clearSelection();
    $(".hm-search input").value = "";
    render();
    scrollTo(0, 0);
  },
  firstCard: () => [...cards.values()].filter((card) => !card.hidden && card.isConnected).sort((a, b) => a.style.order - b.style.order)[0],
  openMenu: (card) => openMenu(card.querySelector("[data-action='menu']"), state.items.find((item) => item.path === card.dataset.path)),
  closeMenu,
});

// ---------- helpers ----------

/** Message at the bottom of the page, with an "Undo" button when `undo` is given. */
function toast(text, warn = false, undo = null) {
  const node = $(".hm-toast");
  node.innerHTML = `<span>${escape(text)}</span>${undo ? `<button data-action="toast-undo">${t("home.undo")}</button>` : ""}`;
  node.classList.toggle("warn", warn);
  node.hidden = false;
  toast.undo = undo;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ((node.hidden = true), (toast.undo = null)), undo ? 6000 : 2600);
}

function toastUndo() {
  const undo = toast.undo;
  toast.undo = null;
  $(".hm-toast").hidden = true;
  undo?.();
}

function tagColor(tag) {
  let hash = 0;
  for (const c of tag) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 62% 52%)`;
}

const today = () => new Date().toLocaleDateString("sv-SE");

function longDate(iso) {
  return new Date(`${iso}T12:00`).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}

/** Badge "in 5 d", "today" or "past". */
function soon(iso) {
  const days = Math.round((new Date(`${iso}T12:00`) - new Date(`${today()}T12:00`)) / 864e5);
  if (days === 0) return `<span class="hm-soon today">${t("home.today")}</span>`;
  if (days < 0) return `<span class="hm-soon past">${t("home.past")}</span>`;
  return `<span class="hm-soon">${days === 1 ? t("home.tomorrow") : t("home.inDays", { n: days })}</span>`;
}

function ago(seconds) {
  const minutes = (Date.now() / 1000 - seconds) / 60;
  if (minutes < 1) return t("home.justNow");
  if (minutes < 60) return t("home.minutesAgo", { n: Math.round(minutes) });
  if (minutes < 60 * 24) return t("home.hoursAgo", { n: Math.round(minutes / 60) });
  if (minutes < 60 * 24 * 7) return t("home.daysAgo", { n: Math.round(minutes / 1440) });
  return t("home.onDate", { date: new Date(seconds * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }) });
}

function escape(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

load();
bib.load();
