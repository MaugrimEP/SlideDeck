<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo.svg" alt="SlideDeck" width="440">
  </picture>
</p>

<p align="center">
  <b>Animated presentations, drawn in a visual editor or written in code.</b><br>
  No build step · step-by-step animations · LaTeX formulas · made to work with an AI agent
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/images/demo-topk.gif" alt="An animated slide: node scores are sorted and the top-k nodes are kept" width="800">
</p>

SlideDeck is a small toolkit for talks and courses where **ideas are built step by step**,
with graphs that contract, matrices that fill in and formulas that appear at the right moment.
Slides are plain HTML, SVG and JavaScript animated with [GSAP](https://gsap.com), with
formulas rendered by [KaTeX](https://katex.org). There are two ways to make them, and both
live side by side in the same presentation.

- **Draw them in the editor**, as in Google Slides, with text, formulas, shapes, images and
  tables that appear step by step.
- **Write them in code**, yourself or with an AI agent, when a figure has to be computed or
  transformed. The editor can still draw over these slides.

<img src="docs/images/editor.png" alt="The editor: film strip on the left, toolbar above, a selected ellipse and its format panel on the right" width="100%">

## Highlights

- 🎨 **Visual editor** with a film strip, undo, guides, a format panel and per-element animation.
- 🎞️ **Exact steps.** Going back, direct links (`#/slide/step`) and captures are frame-exact.
- 🗂️ **Home page** for all your presentations, with live thumbnails, tags, stars and talk dates.
- 🎤 **Presenter view** with notes, next step and timer, plus a **pen** and a **laser pointer**.
- 📚 **Shared bibliography** fed by a DOI or an arXiv identifier, cited with `cite("key")`.
- 📦 **Export** to a single offline HTML file, a vector PDF or animated GIFs.
- 🤖 **Agent-friendly.** An agent writes slides, captures every step to check its work and
  reads the feedback you draw on the slides.
- 🌍 Twelve templates, an interface in English or French, light or dark.

## Quick start

```bash
git clone <this repository> && cd SlideDeck
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m playwright install chromium   # captures and GIF export only

python3 tools/serve.py                            # → http://localhost:8000/
```

Open the printed address. A welcome window and a guided tour present the tool, and the
example in `examples/getting_started/` shows both kinds of slides. Click **New presentation**
to start your own, then press `i` to edit it. On Linux, `tools/slidedeck --install` adds a
`slidedeck` command and an application menu entry ([details](docs/install.md)).

<table>
  <tr>
    <td width="50%"><img src="docs/images/home.png" alt="Home page with presentations, tags and the Upcoming view"></td>
    <td width="50%"><img src="docs/images/presenter.png" alt="Presenter view: current slide, next step, notes, timer and clock"></td>
  </tr>
  <tr>
    <td align="center">Home page</td>
    <td align="center">Presenter view (<code>s</code>)</td>
  </tr>
</table>

## A slide in code

Each slide is a file in `pages/`, and `slides.json` gives their order. A slide in code builds
its content in its final state, then describes how it appears, where `pause(tl)` marks each
stop of the speaker.

```js
export default function cover(root) {            // root: an empty 1920×1080 stage
  const heading = title(root, "Pooling on graphs", 430);
  const rule = div(root, "abs", { x: 760, y: 540, w: 400, h: 3, style: { background: "var(--blue)" } });

  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(heading, { opacity: 0, y: 24, duration: 0.9 });
  pause(tl);
  tl.from(rule, { scaleX: 0, duration: 0.8, ease: "power3.inOut" });
  pause(tl);
  return tl;
}
```

## Documentation

| | |
| --- | --- |
| [The visual editor](docs/editor.md) | slides, elements, text and formulas, format panel, keys |
| [Writing slides](docs/slides.md) | presentation folder, `slides.json`, slides in code and as data, templates, citations |
| [Presenting and export](docs/presenting.md) | home page, keyboard shortcuts, presenter view, overview, pen and laser, export, bibliography |
| [Working with an AI agent](docs/agents.md) | workflow, feedback mode, command-line tools |
| [Installation and launcher](docs/install.md) | install, `slidedeck` command, top bar icon |
| [`AGENTS.md`](AGENTS.md) | the rules agents follow (structure, design, motion) |

## Project layout

```text
deck/            the shared engine, editor and interface (JavaScript and CSS, no build)
deck/themes/     the twelve templates
tools/           local server, capture, feedback, GIF export, bibliography, new presentation
templates/       starting point for new presentations
examples/        a bundled example, shown on the home page
presentations/   your presentations and references.bib (ignored by Git, keep it in its own repository)
docs/            documentation and images
```

## Branches and tests

`main` is the stable branch, the one to clone. Development happens on `dev`, which also
carries a test suite (`tests/`, on `dev` only). It drives the app in Chromium and Firefox,
from the home page to the editor and the exports, and checks for instance that an exported
HTML file still plays offline. `dev` is merged into `main` only once these tests pass, with
`tests/release.sh` ([details](https://github.com/hugo-hamon/SlideDeck/blob/dev/tests/README.md)).

Commit messages must not contain a Claude session link. Run
`git config core.hooksPath .githooks` once per clone to reject them when committing.

## Roadmap

- **MCQ / quiz slides**, a slide type for multiple-choice questions.
- **Shared component library**, to promote the building blocks written for courses to
  `deck/components.js`, with a gallery.

## Credits

Built on [GSAP](https://gsap.com), [KaTeX](https://katex.org),
[EB Garamond](https://fonts.google.com/specimen/EB+Garamond) and
[Playwright](https://playwright.dev) (captures and GIF export).

## License

SlideDeck is released under the [MIT license](LICENSE). GSAP, KaTeX and EB Garamond, loaded
from a CDN, keep their own licenses.
