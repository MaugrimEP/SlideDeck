import argparse
import base64
import binascii
import errno
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import parse_qs, quote, unquote, urlsplit
from urllib.request import urlopen

import agent
import bib
import gitstatus
import history
import library
import new

ROOT = Path(__file__).resolve().parent.parent
WATCHED = {".html", ".css", ".js", ".svg", ".json", ".png", ".jpg"}
POLL_SECONDS = 0.25
PING_SECONDS = 15
CODE_POLL_SECONDS = 1.0
FEEDBACK = "feedback.json"
MANIFEST = "slides.json"
NOTES = "notes.json"
VENV_PYTHON = ROOT / ".venv" / "bin" / "python"
JOBS: dict[str, dict[str, Any]] = {}
# Files written by the server itself (references.bib from the `b` window, slides.json and
# scenes from the editor): mtime after the write → mtime before it. The watcher keeps seeing
# the old date, so these saves do not update the page that made them.
SELF_WRITES: dict[Path, tuple[float, float]] = {}
# Relative import of a module, whose path gets the version of the module that imports it.
RELATIVE_IMPORT = re.compile(
    r"""(^[ \t]*(?:import|export|\})[^"'\n]*|\bimport\(\s*)(["'])(\.{1,2}/[^"'?\n]+\.js)\2""",
    re.MULTILINE,
)
# File of a presentation at a commit (deck/git-view.js): <presentation>/__at/<commit>/<file>.
COMMITTED = re.compile(r"(/.+/)__at/([0-9a-f]{40,64})/(.*)")
SCENE_PATH = re.compile(r"pages/[\w.-]+(?:/[\w.-]+)*\.json")


def watched_dates(folders: list[Path], files: tuple[Path, ...] = ()) -> dict[Path, float]:
    """Date of the last change of each watched file.

    Edit-mode feedback, notes, library details and hidden folders (.inspection…) are
    ignored: saving them must not update the page. `files` are watched too (the shared
    bibliography). A file the server wrote itself counts with its date before that write.
    """
    watched = [
        p
        for f in folders
        for p in f.rglob("*")
        if p.suffix in WATCHED
        and p.name not in (FEEDBACK, NOTES, library.META)
        and not any(part.startswith(".") for part in p.relative_to(f).parts)
    ]
    dates = {}
    for file in watched + list(files):
        try:
            date = file.stat().st_mtime
        except FileNotFoundError:  # deleted meanwhile, or no bibliography yet
            continue
        written, before = SELF_WRITES.get(file, (None, 0.0))
        dates[file] = before if date == written else date
    return dates


def address(file: Path) -> str:
    """Address of a watched file on the server (its name alone when it is outside the repository)."""
    inside = file.is_relative_to(ROOT)
    return quote(f"/{file.relative_to(ROOT).as_posix() if inside else file.name}")


def write_silently(target: Path, content: str | bytes | None) -> None:
    """Writes a file (deletes it with None) without updating the open pages."""
    date = target.stat().st_mtime if target.exists() else 0.0
    written, seen = SELF_WRITES.get(target, (None, date))
    before = seen if date == written else date
    if content is None:
        target.unlink(missing_ok=True)
        SELF_WRITES.pop(target, None)
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, bytes):
        target.write_bytes(content)
    else:
        target.write_text(content)
    SELF_WRITES[target] = (target.stat().st_mtime, before)


def check_manifest(data: Any) -> dict[str, Any]:
    """slides.json sent by the editor: a list of slides, each a path or an object with src."""
    if not isinstance(data, dict) or not isinstance(data.get("slides"), list):
        raise ValueError("slides.json needs a list of slides")
    for entry in data["slides"]:
        src = (
            entry
            if isinstance(entry, str)
            else entry.get("src")
            if isinstance(entry, dict)
            else None
        )
        if (
            not isinstance(src, str)
            or not src
            or src.startswith(("/", ".."))
            or ".." in src.split("/")
        ):
            raise ValueError(f"invalid slide: {entry!r}")
    if "footer" in data and not isinstance(data["footer"], list):
        raise ValueError("footer must be a list")
    return data


def dump_manifest(manifest: dict[str, Any]) -> str:
    """slides.json with one slide per line, easy to read and to diff."""
    lines = ["{"]
    if "footer" in manifest:
        lines.append(f'  "footer": {json.dumps(manifest["footer"], ensure_ascii=False)},')
    slides = [json.dumps(s, ensure_ascii=False) for s in manifest["slides"]]
    lines.append('  "slides": [')
    lines += [f"    {s}," for s in slides[:-1]] + ([f"    {slides[-1]}"] if slides else [])
    lines += ["  ]", "}"]
    return "\n".join(lines) + "\n"


def free_scene(project: Path, prefix: str) -> str:
    """First unused `pages/<prefix>-N.json` of a presentation."""
    prefix = re.sub(r"[^\w-]+", "-", prefix).strip("-") or "slide"
    n = 1
    while (project / "pages" / f"{prefix}-{n}.json").exists():
        n += 1
    return f"pages/{prefix}-{n}.json"


IMAGE_TYPES = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif"}
MAX_IMAGE = 25 * 1024 * 1024


def save_asset(project: Path, name: Any, data: Any) -> str:
    """Image sent by the editor (base64), saved under a free name in assets/."""
    stem, dot, ext = str(name or "image.png").rpartition(".")
    ext = f".{ext.lower()}" if dot else ".png"
    if ext not in IMAGE_TYPES:
        raise ValueError(f"not an image: {name!r}")
    content = base64.b64decode(str(data), validate=True)
    if not content or len(content) > MAX_IMAGE:
        raise ValueError("image empty or too large")
    stem = re.sub(r"[^\w-]+", "-", stem or "image").strip("-")[:60] or "image"
    target = project / "assets" / f"{stem}{ext}"
    n = 1
    while target.exists() and target.read_bytes() != content:
        n += 1
        target = project / "assets" / f"{stem}-{n}{ext}"
    if not target.exists():
        write_silently(target, content)
    return f"assets/{target.name}"


def scene_file(project: Path, src: Any) -> Path:
    """Path of a scene of the presentation: a .json file under pages/."""
    if not isinstance(src, str) or not SCENE_PATH.fullmatch(src) or ".." in src.split("/"):
        raise ValueError(f"invalid scene path: {src!r}")
    target = (project / src).resolve()
    if project not in target.parents:
        raise ValueError(f"invalid scene path: {src!r}")
    return target


def server_files() -> list[Path]:
    """Python files of tools/ loaded by this server (serve.py and the modules it imports)."""
    tools = ROOT / "tools"
    files = {
        Path(module.__file__).resolve()
        for module in list(sys.modules.values())
        if getattr(module, "__file__", None)
    }
    return sorted(f for f in files if f.parent == tools and f.suffix == ".py")


def code_version() -> str:
    """Short hash of the server's own code: it changes after an edit or a `git pull`."""
    digest = hashlib.sha1()
    for file in server_files():
        digest.update(file.name.encode())
        digest.update(file.read_bytes())
    return digest.hexdigest()[:12]


VERSION = ""  # set in main(), once every module is imported


def code_is_valid() -> bool:
    """The new code imports without error, so restarting will not kill the server."""
    check = subprocess.run(
        [sys.executable, "-c", "import serve"],
        cwd=ROOT / "tools",
        capture_output=True,
        text=True,
    )
    if check.returncode != 0:
        print(check.stderr.strip(), file=sys.stderr, flush=True)
    return check.returncode == 0


def restart_on_change(server: ThreadingHTTPServer) -> None:
    """Restarts the process with the same arguments when the server's code changes.

    Open pages are told through /__reload: the new server sends another version and the
    page reloads once it is back. Broken code (syntax error…) keeps the old server running.
    """
    rejected = VERSION
    while True:
        time.sleep(CODE_POLL_SECONDS)
        try:
            version = code_version()
        except OSError:  # a file being replaced
            continue
        if version in (VERSION, rejected):
            continue
        time.sleep(CODE_POLL_SECONDS)  # let an editor or git finish writing
        if code_version() != version:
            continue
        if not code_is_valid():
            print("New server code is broken, keeping the running version.", flush=True)
            rejected = version
            continue
        print("Server code changed, restarting…", flush=True)
        server.server_close()
        os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]])


def project_folder(url: str, suffix: str) -> Path | None:
    """<presentation>/<suffix> → presentation folder, if it really is one."""
    path = unquote(urlsplit(url).path)
    if not path.endswith(f"/{suffix}"):
        return None
    folder = (ROOT / path.removesuffix(suffix).lstrip("/")).resolve()
    if ROOT not in folder.parents or not (folder / "index.html").is_file():
        return None
    return folder


def feedback_file(url: str) -> Path | None:
    """<presentation>/__feedback → feedback.json and <presentation>/__notes → notes.json."""
    for suffix, name in (("__feedback", FEEDBACK), ("__notes", NOTES)):
        if folder := project_folder(url, suffix):
            return folder / name
    return None


def gif_python() -> str | None:
    """Interpreter able to run tools/gif.py (Playwright and Pillow installed)."""
    if not hasattr(gif_python, "cached"):
        candidates = [str(VENV_PYTHON)] if VENV_PYTHON.exists() else []
        candidates.append(sys.executable)
        gif_python.cached = next(  # type: ignore[attr-defined]
            (
                python
                for python in candidates
                if subprocess.run(
                    [python, "-c", "import playwright, PIL"], capture_output=True
                ).returncode
                == 0
            ),
            None,
        )
    return gif_python.cached  # type: ignore[attr-defined]


def run_gif_job(job: dict[str, Any], project: Path, options: dict[str, Any]) -> None:
    """Runs tools/gif.py in a temporary folder and follows its progress."""
    output = Path(tempfile.mkdtemp(prefix="deck-gif-"))
    job["dir"] = output
    slides = [int(n) for n in options.get("slides", [])]
    command = [
        str(gif_python()),
        str(ROOT / "tools" / "gif.py"),
        str(project.relative_to(ROOT)),
        "--fps", str(int(options.get("fps", 25))),
        "--width", str(int(options.get("width", 960))),
        "--hold", str(float(options.get("hold", 1.5))),
        "-o", str(output),
        "--progress",
    ]  # fmt: skip
    if slides:
        command += ["--slide", *map(str, slides)]
    if options.get("combined"):
        command.append("--combined")
    if not options.get("loop", True):
        command.append("--once")
    process = subprocess.Popen(
        command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )
    log: list[str] = []
    for line in process.stdout or []:
        if line.startswith("@progress "):
            _, fraction, message = line.rstrip().split(" ", 2)
            job.update(progress=float(fraction), message=message)
        else:
            log.append(line)
    if process.wait() != 0:
        job["error"] = "".join(log[-6:]) or "tools/gif.py failed"
        return
    gifs = sorted(output.glob("*.gif"))
    if not gifs:
        job["error"] = "aucune image produite"
        return
    if len(gifs) == 1:
        job["file"] = gifs[0]
    else:
        archive = output / f"{project.name}-gif.zip"
        with zipfile.ZipFile(archive, "w") as zipped:
            for gif in gifs:
                zipped.write(gif, gif.name)
        job["file"] = archive
    job.update(progress=1.0, message="Done", done=True)


def guarded_job(job: dict[str, Any], project: Path, options: dict[str, Any]) -> None:
    """An unexpected error is reported to the browser instead of leaving it waiting."""
    try:
        run_gif_job(job, project, options)
    except Exception as error:  # noqa: BLE001
        job["error"] = str(error)


def send_json(handler: SimpleHTTPRequestHandler, data: object, status: int = 200) -> None:
    body = json.dumps(data).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def send_bib(handler: SimpleHTTPRequestHandler, url: str) -> bool:
    """<presentation>/__bib → shared bibliography (entries, citations), if it is one."""
    if (project := project_folder(url, "__bib")) is None:
        return False
    send_json(handler, bib.payload(project))
    return True


# What the tools of the page ask for in a committed version, where nothing can be changed.
COMMITTED_ANSWERS: dict[str, Any] = {
    "__at": {"head": None},
    "__git": {"git": False, "files": {}},
    "__feedback": {},
    "__agents": {"available": False, "agents": [], "jobs": []},
}


def committed_bib(project: Path, commit: str) -> dict[str, Any]:
    """Bibliography of a committed version: its own citations, and its own entries.

    A `references.bib` outside the presentation's repository has no version at this commit, so
    the current one is used.
    """
    data = bib.payload(project)
    target = os.path.relpath(bib.bib_file(project), project.resolve())
    if (text := history.file_at(project, commit, target)) is not None:
        entries = bib.parse(text.decode("utf-8", "replace"))
        data["entries"] = [bib.entry_json(entry) for entry in entries]
    with tempfile.TemporaryDirectory() as folder:
        for name in history.names_at(project, commit):
            if name.endswith(".js") and ("/" not in name or name.startswith("pages/")):
                copy = Path(folder) / name
                copy.parent.mkdir(parents=True, exist_ok=True)
                copy.write_bytes(history.file_at(project, commit, name) or b"")
        data["cited"] = bib.cited_keys(Path(folder))
    return data


def send_feedback(handler: SimpleHTTPRequestHandler, target: Path) -> None:
    """Returns the saved feedback, or an empty object (no 404 in the console)."""
    body = target.read_bytes() if target.exists() else b"{}"
    handler.send_response(200)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


class DeckHandler(SimpleHTTPRequestHandler):
    """Serves the repository and pushes a /__reload event on every save."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path == "/__reload":
            self.stream_reload()
        elif path == "/__version":
            send_json(self, {"app": "slidedeck", "version": VERSION, "root": str(ROOT)})
        elif path == "/favicon.ico":
            self.path = "/deck/favicon.ico"
            super().do_GET()
        elif path in ("/", "/index.html"):
            self.path = "/deck/home.html"
            super().do_GET()
        elif path == "/__library":
            send_json(self, library.entries())
        elif path == "/__folders":
            send_json(self, library.library())
        elif path == "/__bib":
            send_json(self, bib.payload())
        elif path.startswith("/__template/"):
            self.template_get(path.removeprefix("/__template/"))
        elif (match := COMMITTED.fullmatch(unquote(path))) is not None:
            self.committed_get(*match.groups())
        elif (project := project_folder(self.path, "__at")) is not None:
            send_json(self, {"head": gitstatus.head(project)})
        elif (project := project_folder(self.path, "__history")) is not None:
            send_json(self, history.tree(project))
        elif (target := feedback_file(self.path)) is not None:
            send_feedback(self, target)
        elif send_bib(self, self.path):
            pass
        elif (project := project_folder(self.path, "__agents")) is not None:
            send_json(self, agent.jobs(project))
        elif (project := project_folder(self.path, "__git")) is not None:
            send_json(self, gitstatus.status(project))
        elif (project := project_folder(self.path, "__thumb")) is not None:
            self.thumb_get(project)
        elif "/__export/" in self.path:
            self.export_get()
        elif path.endswith(".js") and (version := self.module_version()):
            self.module_get(version)
        else:
            super().do_GET()

    def module_version(self) -> str:
        """`N` of a module asked as `slide.js?v=N` (deck/manifest.js), or an empty string."""
        version = parse_qs(urlsplit(self.path).query).get("v", [""])[0]
        return version if version.isdecimal() else ""

    def module_get(self, version: str) -> None:
        """A module read again after a change.

        A browser never loads the same module address twice, so the version is passed on to
        the relative imports: a slide gets the new `helpers.js` too.
        """
        try:
            source = Path(self.translate_path(self.path)).read_text(encoding="utf-8")
        except OSError:
            self.send_error(404)
            return
        body = RELATIVE_IMPORT.sub(rf"\g<1>\g<2>\g<3>?v={version}\g<2>", source).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def thumb_get(self, project: Path) -> None:
        """Still copy of a presentation's thumbnail (home page), stored by library.py."""
        body = library.snapshot_page(project)
        if body is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def committed_get(self, folder: str, commit: str, name: str) -> None:
        """A file of a presentation as it is in a commit, read-only (Git view)."""
        project = project_folder(quote(f"{folder}__at"), "__at")
        name = name or "index.html"
        if project is None or ".." in name.split("/"):
            self.send_error(404)
            return
        if name == "__bib":
            send_json(self, committed_bib(project, commit))
            return
        if name in COMMITTED_ANSWERS:
            send_json(self, COMMITTED_ANSWERS[name])
            return
        name = NOTES if name == "__notes" else name
        body = history.file_at(project, commit, name)
        if body is None and name == NOTES:
            body = b"{}"
        if body is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(name))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def template_get(self, rest: str) -> None:
        """Template preview of the home page: /__template/<theme>/<file>, placeholders filled."""
        theme, _, name = rest.partition("/")
        if name in ("__feedback", "__notes"):
            send_json(self, {})
            return
        if name == "__bib":
            send_json(self, {"file": "", "project": "", "entries": [], "cited": [], "usage": {}})
            return
        if name == "__git":
            send_json(self, {"git": False, "files": {}})
            return
        if name == "__at":
            send_json(self, {"head": None})
            return
        file = (new.TEMPLATE / (name or "index.html")).resolve()
        if theme not in new.themes() or new.TEMPLATE not in file.parents or not file.is_file():
            self.send_error(404)
            return
        values = new.values_for("", "Titre de la présentation", theme, "Ada Lovelace")
        body = new.fill(file.read_text(), values, file.suffix == ".json").encode()
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(str(file)))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def export_get(self) -> None:
        """GIF export from the options window: availability, progress, file."""
        query = parse_qs(urlsplit(self.path).query)
        job = JOBS.get(query.get("job", [""])[0])
        if project_folder(self.path, "__export/ping"):
            send_json(self, {"gif": gif_python() is not None})
        elif job is None:
            self.send_error(404)
        elif project_folder(self.path, "__export/status"):
            send_json(self, {k: job.get(k) for k in ("progress", "message", "done", "error")})
        elif project_folder(self.path, "__export/file") and job.get("file"):
            path: Path = job["file"]
            body = path.read_bytes()
            self.send_response(200)
            self.send_header(
                "Content-Type", "image/gif" if path.suffix == ".gif" else "application/zip"
            )
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Content-Disposition", f'attachment; filename="{path.name}"')
            self.end_headers()
            self.wfile.write(body)
            shutil.rmtree(job["dir"], ignore_errors=True)
            JOBS.pop(query["job"][0], None)
        else:
            self.send_error(404)

    def library_post(self, action: str) -> None:
        """Home page: details, creation, duplication, deletion, library folders and moves."""
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            if action == "update":
                send_json(self, library.update(data))
            elif action == "new":
                send_json(self, {"path": library.create(data)})
            elif action == "duplicate":
                send_json(self, {"path": library.duplicate(data)})
            elif action == "delete":
                send_json(self, {"path": library.delete(data)})
            elif action == "move":
                send_json(self, library.move(data))
            elif action == "folder-new":
                send_json(self, library.create_folder(data))
            elif action == "folder-rename":
                send_json(self, library.rename_folder(data))
            elif action == "folder-delete":
                send_json(self, library.delete_folder(data))
            else:
                self.send_error(404)
        except ValueError as error:
            send_json(self, {"error": str(error)}, 400)

    def bib_post(self, project: Path) -> None:
        """`b` window: adds BibTeX, DOIs or arXiv identifiers to the shared bibliography."""
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except ValueError:
            self.send_error(400)
            return
        target = bib.bib_file(project)
        # Date the watcher last saw: kept across several additions in a row.
        date = target.stat().st_mtime if target.exists() else 0.0
        written, seen = SELF_WRITES.get(target, (None, date))
        before = seen if date == written else date
        result = bib.add(target, str(data.get("input", "")))
        if result["added"]:
            SELF_WRITES[target] = (target.stat().st_mtime, before)
        send_json(self, {**result, **bib.payload(project)})

    def slides_post(self, project: Path, kind: str) -> None:
        """Visual editor: slides.json (`__slides`), a scene (`__scene`) or an image (`__asset`).

        slides.json and the scenes are written silently, since the page that changed them reads
        them again in place and tells the presenter window to reload. A scene sent without `src` is created under a free
        name (`pages/slide-N.json`), returned in the answer, and `data: null` deletes one. An
        image (`__asset`) is saved in assets/, the same file only once.
        """
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            if kind == "__slides":
                write_silently(project / MANIFEST, dump_manifest(check_manifest(data)))
                answer: dict[str, Any] = {}
            elif kind == "__asset":
                answer = {"src": save_asset(project, data.get("name"), data.get("data"))}
            else:
                scene = data.get("data")
                if scene is not None and not isinstance(scene, dict):
                    raise ValueError("a scene is a JSON object")
                src = data.get("src") or free_scene(project, str(data.get("prefix") or "slide"))
                content = (
                    None
                    if scene is None
                    else json.dumps(scene, indent=2, ensure_ascii=False) + "\n"
                )
                write_silently(scene_file(project, src), content)
                answer = {"src": src}
        except (ValueError, AttributeError, OSError, binascii.Error) as error:
            send_json(self, {"error": str(error)}, 400)
            return
        send_json(self, answer)

    def same_origin(self) -> bool:
        """Requests from another site (a web page posting to localhost) are refused."""
        origin = self.headers.get("Origin")
        return origin is None or urlsplit(origin).netloc == self.headers.get("Host")

    def agent_post(self, project: Path, action: str) -> None:
        """Edit mode: sends a feedback item to the configured agent, replies, stops (agent.py)."""
        actions = {
            "send": agent.send,
            "reply": agent.reply,
            "stop": agent.stop,
            "forget": agent.forget,
        }
        if action not in actions or not self.same_origin():
            self.send_error(403 if action in actions else 404)
            return
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            send_json(self, actions[action](project, data))
        except (ValueError, KeyError, OSError) as error:
            send_json(self, {"error": str(error)}, 400)

    def collection_bib_post(self, action: str) -> None:
        """Home page: add, edit or delete references of presentations/references.bib."""
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            target = bib.COLLECTION / bib.BIB
            if action == "add":
                result = bib.add(target, str(data.get("input", "")))
            elif action == "edit":
                result = bib.edit(
                    target, str(data["key"]), str(data["bibtex"]), bool(data.get("rename"))
                )
            elif action == "delete":
                result = bib.delete(target, str(data["key"]))
            else:
                self.send_error(404)
                return
            send_json(self, {**result, **bib.payload()})
        except (ValueError, KeyError, OSError) as error:
            send_json(self, {"error": str(error)}, 400)

    def do_POST(self) -> None:
        """Edit-mode feedback, notes, bibliography, slides and scenes, GIF export or the library."""
        path = urlsplit(self.path).path
        if path.startswith("/__library"):
            self.library_post(path.removeprefix("/__library").strip("/") or "update")
            return
        if path.startswith("/__bib/"):
            self.collection_bib_post(path.removeprefix("/__bib/"))
            return
        if (project := project_folder(self.path, "__bib")) is not None:
            self.bib_post(project)
            return
        for action in ("send", "reply", "stop", "forget"):
            if (project := project_folder(self.path, f"__agents/{action}")) is not None:
                self.agent_post(project, action)
                return
        for kind in ("__slides", "__scene", "__asset"):
            if (project := project_folder(self.path, kind)) is not None:
                self.slides_post(project, kind)
                return
        if (project := project_folder(self.path, "__thumb")) is not None:
            try:
                data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            except ValueError:
                data = {}
            self.send_response(204 if library.save_snapshot(project, data) else 400)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if (project := project_folder(self.path, "__export/gif")) is not None:
            if gif_python() is None:
                self.send_error(501, "Playwright not found: install the .venv (see README)")
                return
            options = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            name = uuid.uuid4().hex
            JOBS[name] = {"progress": 0.0, "message": "Starting the browser…", "done": False}
            threading.Thread(
                target=guarded_job, args=(JOBS[name], project, options), daemon=True
            ).start()
            send_json(self, {"job": name})
            return
        target = feedback_file(self.path)
        if target is None:
            self.send_error(404)
            return
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        except ValueError:
            self.send_error(400)
            return
        if data.get("slides") or data.get("notes") or data.get("hidden"):
            target.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
        else:
            target.unlink(missing_ok=True)
        self.send_response(204)
        self.end_headers()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def stream_reload(self) -> None:
        """Watches the listening page's presentation (from Referer) and the engine.

        Each event lists the addresses of the changed files, and deck/live.js decides whether
        they can be updated in place.
        """
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        page = urlsplit(self.headers.get("Referer", "")).path
        project = library.folder_of(unquote(page).rsplit("/", 1)[0]) if page else None
        self.folders = [ROOT / "deck"] + ([project] if project else [])
        files = (bib.bib_file(project),) if project else ()
        last = watched_dates(self.folders, files)
        quiet = 0.0
        try:
            # The page remembers it and reloads when a restarted server sends another one.
            self.wfile.write(f"data: version {VERSION}\n\n".encode())
            self.wfile.flush()
            while True:
                time.sleep(POLL_SECONDS)
                quiet += POLL_SECONDS
                now = watched_dates(self.folders, files)
                # A deleted file changes nothing by itself.
                changed = [f for f, date in now.items() if date > last.get(f, 0.0)]
                last = now
                if changed:
                    quiet = 0.0
                    urls = [address(f) for f in changed]
                    self.wfile.write(f"data: {json.dumps({'changed': urls})}\n\n".encode())
                elif quiet >= PING_SECONDS:
                    quiet = 0.0
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format: str, *args: object) -> None:
        quiet = (
            "/__reload",
            "/__export/status",
            "/__version",
            "/__agents",
            "/__git",
            "/__at",
            "/__history",
        )
        if not any(path in str(args[0]) for path in quiet):
            super().log_message(format, *args)


def resolve_project(path: Path) -> Path:
    """Presentation given from the current folder or from the repository root."""
    project = path.expanduser().resolve() if path.expanduser().exists() else (ROOT / path).resolve()
    if ROOT not in project.parents or not (project / "index.html").is_file():
        sys.exit(f"Not a presentation of {ROOT}: {path}")
    return project


def running_server(port: int) -> dict[str, Any] | None:
    """Details of the SlideDeck server already listening on this port, if it is one."""
    try:
        with urlopen(f"http://127.0.0.1:{port}/__version", timeout=2) as response:
            data = json.loads(response.read())
    except (URLError, OSError, ValueError):
        return None
    return data if isinstance(data, dict) and data.get("app") == "slidedeck" else None


def main() -> None:
    global VERSION
    parser = argparse.ArgumentParser(description="Local server with live reload and a home page.")
    parser.add_argument(
        "project",
        type=Path,
        nargs="?",
        help="presentation to open (optional, the home page otherwise)",
    )
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--open",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="open the page in the web browser",
    )
    args = parser.parse_args()
    project = resolve_project(args.project) if args.project else None
    home = f"http://localhost:{args.port}/"
    url = f"{home}{project.relative_to(ROOT).as_posix()}/" if project else home
    VERSION = code_version()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), DeckHandler)
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
        other = running_server(args.port)
        if other is None:
            sys.exit(f"Port {args.port} is already used by another program: try --port 8001")
        if other.get("root") != str(ROOT):
            sys.exit(f"Port {args.port} serves another SlideDeck ({other.get('root')})")
        print(f"SlideDeck is already running: {url}", flush=True)
        if args.open:
            webbrowser.open(url)
        return
    print(f"Home: {home}", flush=True)
    if project:
        print(url, flush=True)
    threading.Thread(target=restart_on_change, args=(server,), daemon=True).start()
    threading.Thread(target=history.watch, daemon=True).start()
    # Only on the first start: a restart after a code change keeps the open tabs.
    if args.open and not os.environ.get("SLIDEDECK_RESTARTED"):
        webbrowser.open(url)
    os.environ["SLIDEDECK_RESTARTED"] = "1"
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.", flush=True)


if __name__ == "__main__":
    main()
