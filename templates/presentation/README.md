# {{title}}

Goal, audience and target length: to be completed.

```bash
python3 tools/serve.py {{path}}
.venv/bin/python tools/capture.py {{path}}
```

- `pages/` holds one slide per file (code in `.js`, or data in `.json`), and `slides.json` sets
  the order and the footer.
- The look comes from the `{{theme}}` theme (`deck/themes/{{theme}}.css`, linked in `index.html`).
  Swap that link to change it.
