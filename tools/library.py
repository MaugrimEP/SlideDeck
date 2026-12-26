"""Presentation library for the home page of tools/serve.py.

Presentations live in `presentations/<year>/<name>`, and the bundled examples in
`examples/<name>` (shown, edited, duplicated and deleted the same way).

Each presentation keeps its library details (tags, archive, star, description, date, venue,
library folder) in `meta.json`, next to its `index.html`, so they follow it if it is moved.

Library folders are virtual. A presentation's `folder` is a path such as "Teaching/M1 Graphs",
of any depth, and its files never move on the disk. `presentations/folders.json` keeps the
folders the user created, so that an empty folder stays until it is deleted.
"""

import html
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
PRESENTATIONS = ROOT / "presentations"
EXAMPLES = ROOT / "examples"
META = "meta.json"
# Still copies of the home page thumbnails (deck/thumb.js), out of the presentations.
THUMBS = ROOT / ".cache" / "thumbs"
THUMB_LIMIT = 8_000_000
SKIPPED = {".inspection", "export", "feedback.json", "notes.json", "__pycache__"}
NAME = re.compile(r"^[a-z0-9][a-z0-9_]*$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FOLDERS = PRESENTATIONS / "folders.json"
FOLDER_NAME_LIMIT = 80


def folder_of(path: str) -> Path | None:
    """presentations/<year>/<name> or examples/<name> → folder, if it really is a presentation."""
    folder = (ROOT / path.strip("/")).resolve()
    inside = PRESENTATIONS in folder.parents or EXAMPLES in folder.parents
    if not inside or not (folder / "index.html").is_file():
        return None
    return folder


def write_json(target: Path, data: Any) -> None:
    """Writes JSON through a temporary file, so that a reader never sees it half written."""
    temporary = target.with_name(f".{target.name}.tmp")
    temporary.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(temporary, target)


def read_meta(folder: Path) -> dict[str, Any]:
    try:
        return json.loads((folder / META).read_text())
    except (OSError, ValueError):
        return {}


def page_count(folder: Path) -> int:
    """Number of slides: entries of slides.json."""
    try:
        return len(json.loads((folder / "slides.json").read_text()).get("slides", []))
    except (OSError, ValueError, AttributeError):
        return 0


def title_of(folder: Path) -> str:
    match = re.search(r"<title>(.*?)</title>", (folder / "index.html").read_text(), re.S)
    return html.unescape(match.group(1).strip()) if match else folder.name


def set_title(folder: Path, title: str) -> None:
    """The title lives in index.html's <title> tag (browser tab, home page)."""
    index = folder / "index.html"
    safe = title.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    text = re.sub(
        r"<title>.*?</title>",
        lambda _: f"<title>{safe}</title>",
        index.read_text(),
        count=1,
        flags=re.S,
    )
    index.write_text(text)


def modified(folder: Path) -> float:
    """Last modification of a presentation file (captures and exports excluded)."""
    return max(
        (
            p.stat().st_mtime
            for p in folder.rglob("*")
            if p.is_file() and not SKIPPED.intersection(p.relative_to(folder).parts)
        ),
        default=0.0,
    )


def entries() -> list[dict[str, Any]]:
    out = []
    indexes = sorted(PRESENTATIONS.glob("*/*/index.html")) + sorted(EXAMPLES.glob("*/index.html"))
    for index in indexes:
        folder = index.parent
        meta = read_meta(folder)
        out.append(
            {
                "path": folder.relative_to(ROOT).as_posix(),
                "year": folder.parent.name,
                "name": folder.name,
                "title": title_of(folder),
                "tags": meta.get("tags", []),
                "archived": bool(meta.get("archived")),
                "starred": bool(meta.get("starred")),
                "modified": modified(folder),
                "pages": page_count(folder),
                "feedback": (folder / "feedback.json").exists(),
                "notes": (folder / "notes.json").exists(),
                "description": meta.get("description", ""),
                "date": meta.get("date", ""),
                "venue": meta.get("venue", ""),
                "folder": str(meta.get("folder", "")),
            }
        )
    engine = engine_version()
    for entry in out:
        entry["snapshot"] = snapshot_current(entry, engine)
    return out


# ---------- thumbnail copies ----------


def engine_version() -> float:
    """Last change of the engine (deck/) or of the shared bibliography: copies made before
    are out of date."""
    files = [*(ROOT / "deck").rglob("*"), PRESENTATIONS / "references.bib"]
    return max((f.stat().st_mtime for f in files if f.is_file()), default=0.0)


def thumb_files(path: str) -> tuple[Path, Path]:
    """Copy and its version file, for a presentation path (presentations/2026/demo)."""
    name = path.replace("/", "__")
    return THUMBS / f"{name}.html", THUMBS / f"{name}.json"


def snapshot_current(entry: dict[str, Any], engine: float) -> bool:
    """Whether the presentation's copy is up to date (otherwise the thumbnail is live)."""
    page, version = thumb_files(entry["path"])
    try:
        info = json.loads(version.read_text())
    except (OSError, ValueError):
        return False
    return (
        page.is_file()
        and info.get("modified") == entry["modified"]
        and info.get("engine") == engine
    )


def save_snapshot(folder: Path, data: dict[str, Any]) -> bool:
    """Stores the copy a live thumbnail sent, for the version it was loaded at."""
    text = data.get("html")
    try:
        version = float(data.get("version", ""))
    except ValueError:
        return False
    if not isinstance(text, str) or len(text) > THUMB_LIMIT:
        return False
    page, info = thumb_files(folder.relative_to(ROOT).as_posix())
    THUMBS.mkdir(parents=True, exist_ok=True)
    page.write_text(text)
    info.write_text(json.dumps({"modified": version, "engine": engine_version()}))
    return True


def snapshot_page(folder: Path) -> bytes | None:
    page, _ = thumb_files(folder.relative_to(ROOT).as_posix())
    return page.read_bytes() if page.is_file() else None


def update(data: dict[str, Any]) -> dict[str, Any]:
    """Updates tags, archive, star, title, description, date and venue, then returns the entry."""
    folder = folder_of(str(data.get("path", "")))
    if folder is None:
        raise ValueError("presentation not found")
    meta = read_meta(folder)
    if "tags" in data:
        tags = [str(t).strip()[:40] for t in data["tags"] if str(t).strip()]
        meta["tags"] = list(dict.fromkeys(tags))
    for key in ("archived", "starred"):
        if key in data:
            meta[key] = bool(data[key])
    for key, limit in (("description", 400), ("venue", 120)):
        if key in data:
            meta[key] = str(data[key]).strip()[:limit]
    if "date" in data:
        value = str(data["date"]).strip()
        if value and not DATE.match(value):
            raise ValueError("invalid date (YYYY-MM-DD)")
        meta["date"] = value
    if "folder" in data:
        meta["folder"] = clean_folder(data["folder"])
        remember_folders([meta["folder"]])
    if str(data.get("title", "")).strip():
        set_title(folder, str(data["title"]).strip()[:120])
    write_json(folder / META, meta)
    return next(e for e in entries() if e["path"] == folder.relative_to(ROOT).as_posix())


def create(data: dict[str, Any]) -> str:
    """New presentation from the template (tools/new.py); returns its path."""
    name = str(data.get("name", "")).strip()
    year = str(data.get("year") or date.today().year).strip()
    if not NAME.match(name) or not year.isdigit():
        raise ValueError("invalid folder name (lowercase letters, digits and _)")
    path = f"presentations/{year}/{name}"
    command = [sys.executable, str(ROOT / "tools" / "new.py"), path]
    for key in ("title", "theme", "author"):
        if str(data.get(key, "")).strip():
            command += [f"--{key}", str(data[key]).strip()[:120]]
    shelf = clean_folder(data.get("folder", ""))
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    if result.returncode != 0:
        raise ValueError(result.stderr.strip() or result.stdout.strip() or "new.py failed")
    if shelf:
        update({"path": path, "folder": shelf})
    return path


def duplicate(data: dict[str, Any]) -> str:
    """Copies a presentation (without captures, exports or feedback) into the same year."""
    source = folder_of(str(data.get("path", "")))
    if source is None:
        raise ValueError("presentation not found")
    target = source.with_name(f"{source.name}_copie")
    k = 2
    while target.exists():
        target = source.with_name(f"{source.name}_copie{k}")
        k += 1
    shutil.copytree(source, target, ignore=lambda _, names: [n for n in names if n in SKIPPED])
    index = target / "index.html"
    page = index.read_text()
    index.write_text(
        re.sub(r"<title>(.*?)</title>", r"<title>\1 (copy)</title>", page, count=1, flags=re.S)
    )
    meta = read_meta(target)
    meta.pop("archived", None)
    write_json(target / META, meta)
    return target.relative_to(ROOT).as_posix()


def delete(data: dict[str, Any]) -> str:
    """Permanently deletes a presentation folder, then its year folder if left empty."""
    folder = folder_of(str(data.get("path", "")))
    if folder is None:
        raise ValueError("presentation not found")
    path = folder.relative_to(ROOT).as_posix()
    shutil.rmtree(folder)
    year = folder.parent
    if year not in (PRESENTATIONS, EXAMPLES) and not any(year.iterdir()):
        year.rmdir()
    return path


# ---------- library folders ----------


def clean_folder(value: Any) -> str:
    """A folder path ("A/B/C", or "" for the top level) with its names trimmed and checked."""
    text = str(value or "").strip().strip("/")
    if not text:
        return ""
    names = [name.strip() for name in text.split("/")]
    for name in names:
        if not name or name in (".", "..") or len(name) > FOLDER_NAME_LIMIT:
            raise ValueError(f"invalid folder name: {name!r}")
    return "/".join(names)


def parent_of(folder: str) -> str:
    return folder.rpartition("/")[0]


def inside(folder: str, ancestor: str) -> bool:
    """Whether `folder` is `ancestor` or one of its subfolders."""
    return folder == ancestor or folder.startswith(ancestor + "/")


def declared() -> list[str]:
    try:
        data = json.loads(FOLDERS.read_text())
        return [clean_folder(f) for f in data.get("folders", []) if str(f).strip()]
    except (OSError, ValueError, AttributeError):
        return []


def write_declared(folders: list[str]) -> None:
    PRESENTATIONS.mkdir(parents=True, exist_ok=True)
    unique = sorted(set(filter(None, folders)), key=str.casefold)
    write_json(FOLDERS, {"folders": unique})


def remember_folders(folders: list[str]) -> None:
    """Keeps these folders even once emptied."""
    known = declared()
    if any(f and f not in known for f in folders):
        write_declared(known + list(folders))


def all_folders(items: list[dict[str, Any]] | None = None) -> list[str]:
    """Every folder, created or used, with all their parents."""
    items = entries() if items is None else items
    found = set()
    for folder in declared() + [item["folder"] for item in items]:
        while folder:
            found.add(folder)
            folder = parent_of(folder)
    return sorted(found, key=str.casefold)


def library() -> dict[str, Any]:
    """Home page data: the presentations and the folders."""
    items = entries()
    return {"items": items, "folders": all_folders(items)}


def set_folders(change: dict[str, str]) -> None:
    """Rewrites the folder of the presentations listed in `change` (path → new folder)."""
    for path, target in change.items():
        folder = folder_of(path)
        if folder is None:
            continue
        meta = read_meta(folder)
        meta["folder"] = target
        write_json(folder / META, meta)


def move(data: dict[str, Any]) -> dict[str, Any]:
    """Moves presentations ({paths, folder}) into a library folder ("" for the top level)."""
    target = clean_folder(data.get("folder", ""))
    paths = [str(p) for p in data.get("paths", [])]
    if not paths or any(folder_of(p) is None for p in paths):
        raise ValueError("presentation not found")
    remember_folders([target])
    set_folders(dict.fromkeys(paths, target))
    return library()


def create_folder(data: dict[str, Any]) -> dict[str, Any]:
    folder = clean_folder(data.get("folder", ""))
    if not folder:
        raise ValueError("invalid folder name")
    if folder in all_folders():
        raise ValueError(f"the folder {folder!r} already exists")
    remember_folders([folder])
    return library()


def rename_folder(data: dict[str, Any]) -> dict[str, Any]:
    """Renames or moves a folder ({folder, to}) with its subfolders and presentations."""
    source = clean_folder(data.get("folder", ""))
    target = clean_folder(data.get("to", ""))
    if not source or not target:
        raise ValueError("invalid folder name")
    if source == target:
        return library()
    if inside(target, source):
        raise ValueError("a folder cannot go inside itself")
    items = entries()
    existing = all_folders(items)
    if source not in existing:
        raise ValueError(f"no folder {source!r}")
    if target in existing:
        raise ValueError(f"the folder {target!r} already exists")

    def moved(folder: str) -> str:
        return target + folder[len(source) :] if inside(folder, source) else folder

    write_declared([moved(f) for f in declared()] + [target])
    set_folders({i["path"]: moved(i["folder"]) for i in items if inside(i["folder"], source)})
    return library()


def delete_folder(data: dict[str, Any]) -> dict[str, Any]:
    """Deletes a folder: its presentations and subfolders go up into its parent folder.

    Nothing is deleted on the disk.
    """
    source = clean_folder(data.get("folder", ""))
    if not source:
        raise ValueError("invalid folder name")
    parent = parent_of(source)

    def lifted(folder: str) -> str:
        if not inside(folder, source):
            return folder
        rest = folder[len(source) + 1 :]
        return "/".join(filter(None, [parent, rest]))

    items = entries()
    write_declared([lifted(f) for f in declared() if f != source])
    set_folders({i["path"]: lifted(i["folder"]) for i in items if inside(i["folder"], source)})
    return library()
