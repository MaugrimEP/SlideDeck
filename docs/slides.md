# Writing slides

[← Back to the README](../README.md)

<img src="images/demo-src.gif" alt="A slide explaining the SRC pooling framework, step by step" width="100%">

## Which tool for what

Look here before writing something new. Everything listed is already in the engine.

| To show | Use |
| --- | --- |
| A citation | BibTeX in `references.bib`, with `cite()`, `citet()` or `footcite()` ([Citations](#citations)) |
| The list of references | `references()` on the last slide |
| A formula | KaTeX, with `tex()` in code or `$…$` in a scene |
| A symbol explained on hover | `v()` and `vt()` from `deck/tooltip.js` ([Hoverable symbols](#hoverable-symbols)) |
| An animation | a GSAP timeline, with `pause(tl)` where the speaker stops |
| A diagram, a graph, arrows | SVG, with `canvas()`, `svg()` and `arrow()` |
| A title, bullets, a box | `title()`, `cover()`, `bullets()`, `box()` |
| A table | a `table` element in a [scene](#a-slide-described-as-data) |
| A slide to retouch by hand | a scene, made in the [editor](editor.md) |
| Colours and fonts | the tokens of the theme, never a fixed value |

Data charts, highlighted code and video have no shared tool yet.

### What goes in the shared library

Code starts in the `helpers.js` of its presentation, and moves to `deck/` when it passes all
four tests.

1. A second presentation needs it, or it is generic and hard to write again.
2. It holds nothing about the subject of a talk. The content stays in the presentation, which
   passes it as an argument.
3. It can be explained in one sentence and takes few parameters.
4. It uses the theme tokens, so that it works with every template.

Building blocks used by most talks go in `deck/components.js`, and an optional feature gets its
own file, as `deck/tooltip.js` does. Add a line to the table above in both cases. Older talks
use the shared code too, so a change there must keep them working.

## A presentation

```text
presentations/<year>/<name>/
├── index.html      page, theme and fonts, then startDeck()
├── slides.json     order of the slides and footer
├── pages/          one slide per file, in code (.js) or described as data (.json)
├── assets/         images and data
├── meta.json       tags, date, venue, description (home page)
└── notes.json      speaker notes and hidden slides
```

`python3 tools/new.py presentations/2026/my_talk --title "My talk" [--theme madrid]` creates
one from a template, as does **New presentation** on the home page.

`slides.json` gives the order of the slides. An entry is a path, or an object for a named
export, a factory called with arguments or a footer context. The editor rewrites this file when
slides are added or moved.

```json
{
  "footer": ["Ada Lovelace", "My talk", "17/12/2026"],
  "slides": [
    "pages/cover.js",
    { "src": "pages/plan.js", "export": "recap", "args": [1] },
    { "src": "pages/mpnn.js", "context": { "src": "helpers.js", "export": "where", "args": [1] } },
    "pages/objective.json"
  ]
}
```

## A slide in code

A slide is a function that builds its content **in its final state**, then describes how it
appears with a [GSAP](https://gsap.com) timeline, in which `pause(tl)` marks where the speaker
stops.

```js
import { gsap } from "gsap";
import { pause } from "deck/deck.js";
import { div, title } from "deck/components.js";

export default function cover(root) {            // root: an empty 1920×1080 stage
  const heading = title(root, "Pooling on graphs", 430);
  const rule = div(root, "abs", { x: 760, y: 540, w: 400, h: 3, style: { background: "var(--blue)" } });

  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(heading, { opacity: 0, y: 24, duration: 0.9 });
  pause(tl);                                      // the speaker stops here
  tl.from(rule, { scaleX: 0, duration: 0.8, ease: "power3.inOut" });
  pause(tl);
  return tl;
}
```

The state depends only on the timeline's time, which is why going back, direct links
(`#/slide/step`) and captures are exact. Shared building blocks (SVG, labels, KaTeX, arrows,
title pages, bullets, boxes) are in [`deck/components.js`](../deck/components.js), and colours
come from the theme. The full rules (design, motion) are in [`AGENTS.md`](../AGENTS.md).

## A slide described as data

A scene (`pages/*.json`) is a list of elements in stage pixels, each appearing at a step with
an entrance effect. It is the format of the [editor](editor.md), and an agent can write it
too. See [`deck/scene.js`](../deck/scene.js) for every property.

```json
{
  "elements": [
    { "id": "t1", "type": "text", "role": "title", "html": "Objective" },
    { "id": "x1", "type": "text", "x": 160, "y": 240, "w": 1600, "h": 120, "size": 40,
      "html": "A <b>bold</b> word and a formula $e^{i\\pi} + 1 = 0$" },
    { "id": "r1", "type": "rect", "x": 160, "y": 420, "w": 480, "h": 280, "radius": 18,
      "fill": "blue-fill", "stroke": "blue", "html": "A box", "step": 2, "enter": "pop" },
    { "id": "a1", "type": "arrow", "x1": 680, "y1": 560, "x2": 940, "y2": 560, "step": 2 }
  ]
}
```

Use a scene for text, shapes and formulas you will want to retouch by hand, and code as soon as
something is computed (a graph, a matrix, objects that transform).

## Templates

Thirteen templates restyle the same building blocks (`title`, `cover`, `bullets`, `box` and the
footer), each previewed live in the **New presentation** dialog. Paper (default), Madrid (the
Beamer theme), Metropolis, Moloch (Typst Tomorrow Light), Swiss, Midnight, Aurora, Editorial,
Neo-brutalist, Blueprint, Chalkboard, Nord and Forest (research meetings). A template is a stylesheet in
[`deck/themes/`](../deck/themes) that redefines the colour and font tokens of
[`deck/theme.css`](../deck/theme.css).

## Hoverable symbols

A symbol can show the space it lives in and a short description when the pointer is over it.
Link the stylesheet in `index.html`, after the theme.

```html
<link rel="stylesheet" href="/deck/tooltip.css" />
```

Then give the dictionary of the talk in its `helpers.js`, and import `v` and `vt` from there in
the slides.

```js
import { defineVariables } from "deck/tooltip.js";
export { v, vt } from "deck/tooltip.js";

defineVariables({
  h: { sym: "h_v", dim: "\\mathbb{R}^{d}", desc: "Hidden state of node v" },
});
```

```js
label(root, `The state ${v("h")} is updated`, 960, 300);   // in a text
tex(`${vt("h_v", "h")} = \\sigma(W x_v)`);                  // inside a formula
```

A click on a symbol keeps its tooltip open, and several can stay open side by side. A second
click on the symbol closes its own, while a click elsewhere or another slide closes them all. A
second argument changes the defaults.

```js
defineVariables(VARS, {
  pin: true,       // false: the tooltip only shows on hover
  opacity: 0.92,   // background, from 0 (transparent) to 1 (opaque), the text stays opaque
});
```

An entry can give `math` in place of `sym` and `dim` when "symbol ∈ space" does not fit. Any
other element becomes hoverable with a `data-v="h"` attribute.

## Citations

Every presentation reads the nearest `references.bib` above its folder, usually
`presentations/references.bib`, shared by all your talks. The style is author-year.

```js
import { cite, citet, footcite, references } from "deck/components.js";

label(root, `Message passing ${cite("kipf2017")}`, 960, 900, 28);   // [Kipf & Welling, 2017]
bullets(root, [`${citet("grattarola2024")} compare pooling methods`]); // Grattarola et al. (2024)
cite("kipf2017", "grattarola2024", { page: "p. 3" });                // several works, a page
footcite(root, "grattarola2024");  // the source of the slide, above the footer

export default function bibliography(root) {      // last slide, every work cited
  const { heading, items } = references(root);    // shrinks to fit, { start, count } to split
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(heading, { opacity: 0, y: -16, duration: 0.7 });
  tl.from(items, { opacity: 0, y: 16, duration: 0.6, stagger: 0.05 }, "<0.2");
  return tl;
}
```

Call `cite()` inside the slide function (the bibliography is loaded when the deck starts) and
write the key in full, so that `references()` and the home page find it. An unknown key shows
as a red **[?key]** and is reported by `tools/capture.py` and `tools/bib.py`.

References are added from the `b` window or the *Bibliography* view of the home page, by
pasting a DOI, an arXiv identifier or BibTeX (see [Presenting](presenting.md#bibliography-b)).
The file stays plain BibTeX, so it can be edited by hand or reused in LaTeX.
