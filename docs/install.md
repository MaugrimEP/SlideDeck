# Installation and launcher

[← Back to the README](../README.md)

## Install

```bash
git clone <this repository> && cd SlideDeck
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m playwright install chromium   # captures and GIF export only

python3 tools/serve.py                            # → http://localhost:8000/
```

The server shows the home page, updates the open slides when a file changes and saves what the
editor, the notes and the feedback write. `python3 tools/serve.py presentations/2026/my_talk`
opens a presentation directly.

> An internet connection is needed while presenting from the server, since GSAP, KaTeX and
> the EB Garamond font come from a CDN. The HTML export embeds them and works offline.

## Launch from anywhere (Linux)

`tools/slidedeck` starts the server with the `.venv` and opens the browser. Install it once
from the repository.

```bash
tools/slidedeck --install
```

This links the command into `~/.local/bin/slidedeck` and adds **SlideDeck** to the
applications menu. If `~/.local/bin` is not in your `PATH`, the command prints the line to add
to `~/.bashrc` or `~/.zshrc`. Then, from any folder:

```bash
slidedeck                                  # home page, Ctrl+C stops the server
slidedeck presentations/2026/my_talk       # a presentation, path from the current folder
slidedeck --port 8001 --no-open            # other port, no browser
slidedeck --tray                           # no terminal, an icon in the top bar
```

Launching it again while the server runs just opens the page. The link points to the
repository, so moving the repository means running `--install` again.

## Top bar icon

The applications menu entry uses `--tray`. The server then runs in the background, and an
icon in the top bar offers **Open SlideDeck**, **Server log** and **Stop the server**. The log
is written to `~/.local/state/slidedeck/server.log`. The icon uses the system's GTK bindings,
present on Ubuntu desktops and otherwise installed with

```bash
sudo apt install python3-gi gir1.2-ayatanaappindicator3-0.1
```

On GNOME, the *AppIndicator* extension shows the icon (enabled by default on Ubuntu). On XFCE,
the panel's *Status Tray* or *Indicator* plugin does.

## Updates

The server **restarts by itself** when its own code changes (an edit or a `git pull` in
`tools/`), and the open slides reload once it is back. New code that does not import (a syntax
error) is reported in the terminal and the running version stays up.
