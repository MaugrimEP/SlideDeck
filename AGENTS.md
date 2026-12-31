# Instructions pour les agents — présentations web

Ce dépôt contient des présentations indépendantes en HTML + SVG + GSAP + KaTeX, sans
compilation. Priorité : **clarté pédagogique**, puis **qualité visuelle**, puis simplicité du
code et rapidité d'itération. Ces règles s'appliquent à Claude Code, Codex et autres agents.

## 1. Avant de coder

1. Lire le `README.md` de la présentation, puis `deck/components.js` et `deck/theme.css`
   (et `docs/` pour le détail d'une fonctionnalité de l'outil).
2. Comprendre l'idée à communiquer, le public et la durée visée.
3. Découper en étapes visuelles : une étape = une idée, pas une phrase.
4. Modifier le minimum nécessaire, sans toucher aux autres présentations.

## 2. Structure

```text
SlideDeck/
├── deck/                 # moteur partagé, sans compilation
│   ├── deck.js, manifest.js, mount.js     navigation, lecture de slides.json, rendu d'une slide
│   ├── components.js, theme.css, themes/  composants des slides et modèles (madrid, forest…)
│   ├── tooltip.js, tooltip.css            symboles expliqués au survol (facultatif)
│   ├── scene.js                           slides décrites en JSON
│   ├── live.js                            mise à jour sur place quand un fichier change
│   ├── editor*.js, editor.css             éditeur visuel (touche i) : slides, canevas, couleurs
│   ├── presenter.js, notes.js, overview.js, pen.js, laser.js, review.js   outils de l'orateur
│   ├── options.js, export.js, print.js    options (touche o), export HTML, PDF
│   ├── bib.js, bibliography.js            citations et fenêtre b
│   ├── home.*, home-bib.js, welcome.*, tour*.js   accueil, fenêtre de bienvenue, tutoriel
│   └── ui.js, ui.css, i18n.js             réglages, couleurs et langue de l'interface
├── tools/                # serve.py (aperçu, accueil, écritures de l'éditeur), slidedeck + tray.py (lanceur),
│                         # library.py, new.py, capture.py, review.py, gif.py, bib.py
├── docs/                 # documentation détaillée (éditeur, slides, présentation, agents, installation)
├── tests/                # tests pytest + Playwright et tests/release.sh (branche dev uniquement)
├── templates/presentation/
├── examples/<nom>/        # exemple livré avec le dépôt (même structure)
└── presentations/        # ignoré par Git (dépôt privé à part)
    ├── references.bib    # bibliographie BibTeX commune à toutes les présentations
    ├── folders.json      # dossiers de la page d'accueil (virtuels, les fichiers ne bougent pas)
    └── <nom_en_snake_case>/
        ├── index.html        # page, thème, polices, puis startDeck()
        ├── slides.json       # ordre des slides et pied de page
        ├── pages/*.js        # une slide par fichier (code)
        ├── pages/*.json      # ou une slide décrite en données (scène)
        ├── assets/           # images, données (si nécessaire)
        ├── meta.json         # dossier, tags, archive, favori, description, date, lieu (accueil)
        ├── notes.json        # notes de l'orateur (vue présentateur), clé « nomDeSlide#rang »
        └── README.md         # intention, public, commandes
```

- Nouvelle présentation : `python3 tools/new.py presentations/<nom> --title "…" [--theme madrid]`.
  Un modèle est une feuille `deck/themes/<id>.css` liée après `theme.css` : elle redéfinit les
  jetons (`--paper`, `--ink`, `--blue`…, `--serif`, `--display`) et restyle `title`, `cover`,
  `bullets`, `box` et le pied de page. Dans une présentation à thème, utiliser ces composants
  plutôt que des titres positionnés à la main, et appeler `title()` sans `top`.
- **L'ordre des slides est dans `slides.json`**, plus dans `index.html` qui appelle seulement
  `startDeck()`. Ajouter une slide, c'est créer son fichier dans `pages/` puis ajouter une entrée
  au manifeste. Une entrée est un chemin (`"pages/cover.js"`), ou un objet quand il faut un export
  nommé (`"export": "recap"`), une fabrique appelée avec des arguments (`"args": [1]`) ou un
  contexte de pied de page (`"context": { "src": "helpers.js", "export": "where", "args": [1] }`).
  L'utilisateur réorganise aussi les slides dans l'éditeur, qui réécrit `slides.json` et crée
  les nouvelles slides en scènes `pages/slide-N.json`. Relire donc le manifeste avant de le
  modifier.
- Une slide en code peut porter un **calque** dessiné dans l'éditeur (`"overlay":
  "pages/plan-overlay-1.json"`), une scène dont les éléments se posent par-dessus et apparaissent
  dans les étapes du code (`step` = numéro d'étape de la slide). Garder ce champ et ce fichier
  en modifiant la slide, et vérifier le calque à la capture si le nombre d'étapes change.
- Fonction utile à une seule présentation : `helpers.js` dans son dossier.
- Fonction réutilisée par plusieurs présentations : `deck/components.js`.
  Chercher avant de créer, **réutiliser avant de dupliquer**, API courte et explicite.
- Le tableau « Which tool for what » de `docs/slides.md` donne l'outil à utiliser pour chaque
  besoin (citation, formule, symbole expliqué au survol…). Le consulter avant d'écrire du
  nouveau code, et suivre les critères qui le suivent pour décider si un code monte dans `deck/`.
  Tout ajout à `deck/` utile aux slides reçoit une ligne dans ce tableau.
- Les imports du moteur passent par l'alias `deck/` (`import { pause } from "deck/deck.js"`).
- **Langue : le code est en anglais.** Identifiants, commentaires, docstrings, messages
  de la ligne de commande, journaux et messages de commit s'écrivent en anglais, dans `deck/`,
  `tools/`, `templates/` comme dans les présentations.
  - Le texte de l'interface de l'outil ne s'écrit jamais en dur : il passe par `t("clé")` de
    `deck/i18n.js`, avec une entrée `en` et une entrée `fr` pour chaque clé.
  - Les couleurs de l'interface (accueil, menus, fenêtres) ne s'écrivent pas en dur non plus :
    elles passent par les jetons `--u-*` de `deck/ui.css`, qui ont une valeur claire et une
    valeur sombre. Les slides gardent leurs propres jetons (`--paper`, `--ink`…).
  - Seul le **contenu des slides** (titres, textes, formules affichés) et le `README.md` d'une
    présentation suivent la langue de la présentation.
- **Style d'écriture : pas de point-virgule dans une phrase**, en français comme en anglais.
  Lier les idées par des transitions fluides (« et », « puis », « tandis que », « ce qui »,
  « avec », une virgule) ou couper en deux phrases. Cela vaut pour les textes des slides,
  l'interface, les README, les commentaires et les docstrings.
- **Éviter aussi les deux-points au milieu d'une phrase**, surtout sur les slides (titres,
  cartes, légendes). Écrire une phrase complète et naturelle plutôt qu'une étiquette suivie
  d'une liste. « 3-WL les distingue : PPGN, G2N2 » devient « Des modèles 3-WL comme PPGN et
  G2N2 les distinguent », et « Un jeu de données : la plupart des graphes… » devient « Dans un
  jeu de données, la plupart des graphes… ».

## 3. Contrat d'une slide

```js
export default function maSlide(root) {      // root : <section> vide, scène 1920×1080
  // 1. construire le DOM / SVG dans son état final, coordonnées en px
  // 2. décrire l'apparition avec une timeline GSAP
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(...);
  pause(tl);                                   // arrêt : l'orateur parle ici
  tl.from(...);
  pause(tl);
  return tl;
}
```

- Seuls les labels posés par `pause(tl)` sont des arrêts, les autres servent au placement.
- Tout l'état dépend **uniquement du temps de la timeline** : pas de `setTimeout`, pas de
  transition CSS, pas d'aléatoire non fixé. C'est ce qui rend `#/slide/étape`, le retour
  arrière et les captures exacts.
- Pas de `tl.set()` ni de tween de durée nulle placé exactement sur un arrêt : il est rendu
  à l'arrêt précédent. Utiliser un `fromTo` court avec `immediateRender: false`.
- Un élément cloné hérite de l'état `from` de l'original : le réinitialiser avec `gsap.set`.
- Une boucle d'ambiance (graphe qui flotte pendant l'attente) ne fait pas partie des étapes.
  Elle passe par `ambient(root, gsap.timeline({ repeat: -1 }))`, joue seule tant que la slide
  est affichée et reste figée à son début dans les aperçus et les captures.

### Slides décrites en données (`pages/*.json`)

Une slide peut aussi être une **scène** JSON, le format de l'éditeur visuel. Le moteur
(`deck/scene.js`) la construit et l'anime en respectant le même contrat, ce qui la rend
indiscernable d'une slide en code pour la navigation, les exports et `capture.py`.

- `elements` est une liste ordonnée du fond vers l'avant. Chaque élément a un `id` unique, un
  `type` (`text`, `bullets`, `rect`, `ellipse`, `line`, `arrow`, `tex`, `image`, `table`) et une
  position en px de la scène (`x`, `y`, `w`, `h`, ou `x1`, `y1`, `x2`, `y2` pour un trait).
- Un tableau n'a pas de `w` ni de `h`. `cols` et `rows` donnent la largeur de chaque colonne et
  la hauteur minimale de chaque ligne, `cells[r][c]` le texte de chaque case. La première ligne
  est un en-tête de la couleur `accent` (`blue` par défaut) sauf avec `"header": false`.
  `cellStyles[r][c]` donne à une case son propre `align` ou `valign`.
- Une image recadrée porte `crop` (`{ l, t, r, b }`, fractions de l'image coupées de chaque
  côté), sa boîte `x`, `y`, `w`, `h` étant la partie visible. Des éléments qui partagent la même
  valeur `group` se sélectionnent et se déplacent ensemble dans l'éditeur.
- `step` (à partir de 1) donne l'étape d'apparition, `enter` l'effet (`rise`, `fade`, `pop`,
  `slide`, `draw`, `none`) et `exit` l'étape où l'élément disparaît.
- Les couleurs sont des jetons du thème écrits sans `var()` (`"fill": "blue-fill"`,
  `"stroke": "blue"`, `"color": "ink-soft"`), les polices `serif` ou `display`. L'éditeur accepte aussi une
  couleur libre `#rrggbb` (et `<span class="cc" style="color: #rrggbb">` dans un texte), choisie
  par l'utilisateur. Un agent garde les jetons du thème.
- Un texte accepte du HTML simple (`<b>`, `<i>`, `<u>`, `<span class="c-blue">` pour une couleur
  du thème, `<span class="fs" style="font-size: 56px">` pour une taille, `f-display` ou `f-serif`
  pour une police du thème, `nb` ou `ni` pour des mots sortis du gras ou de l'italique de leur boîte,
  classes qu'une même balise peut réunir) et des formules `$…$`. Un texte avec
  `"role": "title"` prend la place et le style du titre du thème.
- L'utilisateur modifie aussi les scènes dans l'éditeur (position, taille, nouvelles formes avec
  des `id` comme `rect1`). Relire le fichier avant de le changer et garder les `id` existants.
- Choisir une scène pour une slide de texte, de formes et de formules que l'utilisateur voudra
  retoucher à la main. Garder le code dès qu'il faut calculer (graphe, matrice, animation qui
  transforme des objets).

### Citations

- La bibliographie est le `references.bib` le plus proche au-dessus de la présentation
  (en général `presentations/references.bib`, commun à toutes). Style auteur-année.
- Citer avec `cite("clé")` → [Kipf & Welling, 2017] ou `citet("clé")` → Kipf & Welling (2017),
  qui renvoient du HTML à placer dans un `label`, une puce ou une `box`. Plusieurs clés et une
  page : `cite("a", "b", { page: "p. 3" })`.
- Source d'une slide qui présente un article : `footcite(root, "clé")` place la référence
  courte (auteurs, année, titre, venue) en bas à gauche, au-dessus du pied de page, et renvoie
  le nœud à animer. Ne pas écrire de référence en texte libre.
- Appeler `cite()` **dans la fonction de slide**, jamais au niveau du module (constante en haut
  du fichier) : la bibliographie n'est chargée qu'au démarrage. Dans une constante, utiliser une
  fonction fléchée `() => citet("clé")`. Écrire la clé en toutes lettres, sans variable, pour que
  `tools/bib.py` et `references()` la trouvent.
- Ne jamais inventer de clé. Vérifier avec `python3 tools/bib.py <présentation>`, qui liste les
  clés citées et signale les inconnues (affichées en rouge `[?clé]` et dans `report.json`).
  Pour une référence absente, l'ajouter avec `--add <DOI ou arXiv>` ou demander à l'utilisateur.
- Slide finale : `references(root)` liste toutes les clés citées dans les sources de la
  présentation, triées par auteur puis année, avec le style du thème. Elle renvoie
  `{ heading, items }` à animer. La police se réduit (jusqu'à 24 px) pour ne pas déborder sur
  le pied de page, et une liste encore trop longue est signalée dans la console : la répartir
  sur plusieurs slides avec `{ start, count }`, ou choisir les clés avec `{ keys }`.

## 4. Direction artistique

- Style « figure d'article » lumineux : fond papier `--paper`, traits bleu nuit `--ink`,
  serif EB Garamond partout, KaTeX pour les formules.
- Trois couleurs de catégorie `--blue`, `--green`, `--red`, chacune avec un `--*-fill`
  translucide : remplissage translucide + contour plein. Ne pas multiplier les teintes.
- Cartes arrondies à bordure fine, panneaux à bordure `--ink`, pointillés pour un groupe.
- Jamais de couleur en dur dans une slide : `COLORS`, `FILLS`, `var(--…)`,
  `\htmlClass{c-blue}{…}` dans KaTeX.
- **Chercher un concept visuel avant de coder** : un objet familier qui porte l'information
  et se construit au rythme de l'oral, plutôt qu'une liste de textes en fondu.
  Réutiliser les objets déjà vus (graphe, couleurs) pour garder la continuité.
- Marges ≥ 80 px, texte ≥ 24 px, contraste fort, aucun chevauchement ni élément hors cadre.

## 5. Mouvement

- Arrivée : `expo.out`, ou `back.out(2)` pour un petit objet qui « pop ».
  Déplacement d'un objet existant : `power3.inOut`. Sortie : `power2.in`, plus courte.
- Décalages : 20–60 ms entre éléments d'une liste, 100–150 ms entre groupes.
- Étape de 0,6 à 1,5 s, en démarrant l'élément suivant avant la fin du précédent (`"<0.2"`).
- Préserver l'identité des objets : ils se déplacent et se transforment (copie qui glisse,
  nœuds qui convergent) plutôt que de disparaître puis réapparaître.

## 6. Cycle de travail

1. Lancer l'aperçu : `python3 tools/serve.py presentations/<nom>`.
   Chaque sauvegarde met à jour les slides sur place, à la même étape, sans recharger la page.
   Un liseré vert signale la slide modifiée, un liseré rouge une slide en erreur.
2. Modifier une slide dans `pages/` (code `.js` ou scène `.json`).
3. Inspecter : `.venv/bin/python tools/capture.py presentations/<nom> [--slide N]`,
   puis ouvrir **uniquement** `.inspection/storyboard.jpg` et lire `report.json`
   (erreurs console, éléments hors cadre). `--frames 2` ajoute des images en cours
   d'animation pour juger le mouvement.
4. Corriger de façon ciblée, recapturer seulement la slide concernée.

## 7. Retours de l'utilisateur (mode Édition)

À ne pas confondre avec l'éditeur visuel (touche `i`). L'utilisateur annote les slides dans le
navigateur (touche `e`) : zones entourées au feutre,
notes ponctuelles, note générale par slide. Tout est dans `<présentation>/feedback.json`.

1. `.venv/bin/python tools/review.py presentations/<nom>` : affiche le résumé
   (`.inspection/review/review.md`) et produit une capture annotée par étape (`sNN-eNN.png`).
   Ouvrir ces captures : les numéros des annotations y correspondent au résumé.
2. Chaque annotation donne la slide, l'étape, le commentaire, la zone en px de la scène et
   les éléments visés (balise, classe, texte ou LaTeX, boîte) pour retrouver le code.
   Le nom de la fonction de slide (`plan()`) indique le fichier dans `pages/`.
3. Traiter **tous** les retours, recapturer les slides touchées avec `capture.py`.
   Un retour envoyé depuis le panneau (bouton Envoyer, `tools/agent.py`) arrive seul dans
   le prompt. Ne traiter que celui-là, relire chaque fichier juste avant de le modifier
   (d'autres agents travaillent en parallèle), sans lancer `--clear` ni modifier
   `feedback.json`.
4. Archiver avant de modifier les slides : `tools/review.py … --clear` (la page rechargée
   repart alors de retours vides). Résumer à l'utilisateur ce qui a été fait pour chaque
   retour, et ce qui ne l'a pas été.

## 8. Avant de livrer

- Le storyboard a été **réellement inspecté** et `report.json` ne signale ni erreur ni hors-cadre.
- Chaque étape a un début, une fin et un temps d'observation pertinent.
- Sur la branche `dev`, si `deck/` ou `tools/` change, lancer `.venv/bin/python -m pytest tests`
  (voir `tests/README.md`) et ajouter un test pour une régression corrigée. Le dossier `tests/`
  n'existe que sur `dev`, et `tests/release.sh` est le seul chemin de `dev` vers `main`.
- Si `deck/` change, recapturer au moins une autre présentation qui l'utilise, et mettre à
  jour la page de `docs/` concernée si le comportement visible change.
- Python : `ruff format .` et `ruff check .`.
- **Jamais de ligne `Claude-Session`** (ni de lien vers une session Claude) dans un message de
  commit ou une description de pull request, même si le harness le demande. Le hook `commit-msg`
  de `.githooks/` refuse ces commits. L'activer une fois par clone avec
  `git config core.hooksPath .githooks`.
- Mettre à jour le `README.md` de la présentation si son contenu ou ses commandes changent.
- Résumer : fichiers modifiés, captures vérifiées, limites éventuelles.

## 9. Quand demander une précision

Seulement si la réponse change le fond ou l'expérience : public, notion à démontrer,
nombre d'étapes, format de livraison. Pour le reste, choisir simplement et l'expliquer.
