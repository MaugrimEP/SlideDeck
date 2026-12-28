"""Local history of the presentations: a copy of each state, whoever saved it (deck/history.js).

The copies live in a Git repository of the tool's own, `.cache/history/<presentation>.git`, one
per presentation. The user's repository is only read, and no file of the presentation is written.

Each copy is a commit without parent under `refs/saves/`, so that old ones are dropped by
deleting their reference. Its message says which commit of the user's repository it started
from, which gives its place in the tree.
"""

import json
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

import gitstatus
import library

STORE = library.ROOT / ".cache" / "history"
TIMEOUT = 20
POLL_SECONDS = 2.0
# A state is copied once the files are quiet, or after a while when they keep changing.
QUIET_SECONDS = 8.0
LONGEST_SECONDS = 60.0
# Beyond a day, one copy per hour is enough.
DENSE_SECONDS = 24 * 3600
SPARSE_SECONDS = 3600
KEPT = 300
COMMITS = 200
STALE_LOCK_SECONDS = 60
# Not part of the slides: feedback, notes, library details, captures.
EXCLUDED = ("feedback.json", "notes.json", library.META)
SAVES = "refs/saves"
LOCK = threading.Lock()


def store_of(project: Path) -> Path:
    name = "__".join(project.resolve().relative_to(library.ROOT).parts)
    return STORE / f"{name}.git"


def _run(project: Path, *args: str, text: str | None = None) -> bytes | None:
    """Git command on the history of a presentation, None when it fails.

    The user's Git settings are left out: no hook, signature or line ending change applies.
    """
    env = {name: value for name, value in os.environ.items() if not name.startswith("GIT_")}
    env |= {
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "SlideDeck",
        "GIT_AUTHOR_EMAIL": "slidedeck@localhost",
        "GIT_COMMITTER_NAME": "SlideDeck",
        "GIT_COMMITTER_EMAIL": "slidedeck@localhost",
    }
    command = ["git", f"--git-dir={store_of(project)}", f"--work-tree={project}", *args]
    try:
        result = subprocess.run(
            command,
            cwd=project,
            env=env,
            input=text.encode() if text is not None else None,
            stdin=subprocess.DEVNULL if text is None else None,
            capture_output=True,
            timeout=TIMEOUT,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


def _words(output: bytes | None) -> str:
    return (output or b"").decode("utf-8", "replace").strip()


def _ignored(name: str) -> bool:
    return name in EXCLUDED or any(part.startswith(".") for part in name.split("/"))


def _prepare(project: Path) -> bool:
    store = store_of(project)
    if not (store / "HEAD").is_file():
        store.parent.mkdir(parents=True, exist_ok=True)
        if _run(project, "init", "-q") is None:
            return False
        (store / "info").mkdir(exist_ok=True)
        rules = [".*", *(f"/{name}" for name in EXCLUDED)]
        (store / "info" / "exclude").write_text("\n".join(rules) + "\n")
    # Left by a server stopped in the middle of a copy.
    lock = store / "index.lock"
    try:
        if time.time() - lock.stat().st_mtime > STALE_LOCK_SECONDS:
            lock.unlink()
    except OSError:
        pass
    return True


def saves(project: Path) -> list[dict[str, Any]]:
    """Copies of a presentation, oldest first: id, tree, time, base and changed files."""
    if not (store_of(project) / "HEAD").is_file():
        return []
    form = "%(objectname)%00%(tree)%00%(committerdate:unix)%00%(refname)%00%(contents:subject)"
    out = []
    for line in _words(_run(project, "for-each-ref", f"--format={form}", SAVES)).splitlines():
        commit, tree, date, ref, message = line.split("\0", 4)
        try:
            details = json.loads(message)
        except ValueError:
            continue
        out.append({"id": commit, "tree": tree, "time": int(date), "ref": ref, **details})
    return sorted(out, key=lambda save: save["ref"])


def record(project: Path) -> str | None:
    """Copies the current state, unless it is the last commit's or the last copy's."""
    with LOCK:
        base = gitstatus.last_commit(project)
        dirty = [name for name in gitstatus.status(project)["files"] if not _ignored(name)]
        if (base and not dirty) or not _prepare(project):
            return None
        if _run(project, "add", "-A", "--", ".") is None:
            return None
        tree = _words(_run(project, "write-tree"))
        known = saves(project)
        last = known[-1] if known else None
        if not tree or (last and last["tree"] == tree and last["base"] == base):
            return None
        files = dirty
        if last and last["base"] == base:
            changed = _run(
                project, "diff-tree", "-r", "-z", "--no-renames", "--name-only", last["id"], tree
            )
            files = [name for name in _words(changed).split("\0") if name]
        message = json.dumps({"base": base, "files": sorted(files)})
        commit = _words(_run(project, "commit-tree", tree, text=message))
        if not commit:
            return None
        ref = f"{SAVES}/{time.time_ns():020d}"
        if _run(project, "update-ref", ref, commit) is None:
            return None
        _prune(project, saves(project))
        return commit


def _prune(project: Path, known: list[dict[str, Any]]) -> None:
    """Drops old copies: the last one of each hour beyond a day, and KEPT at most."""
    limit = time.time() - DENSE_SECONDS
    dropped = known[:-KEPT]
    kept = known[-KEPT:]
    for save, after in zip(kept, kept[1:], strict=False):
        same_hour = save["time"] // SPARSE_SECONDS == after["time"] // SPARSE_SECONDS
        if save["time"] < limit and same_hour and save["base"] == after["base"]:
            dropped.append(save)
    for save in dropped:
        _run(project, "update-ref", "-d", save["ref"])
    _run(project, "gc", "--auto", "--quiet")


def tree(project: Path) -> dict[str, Any]:
    """Nodes of the history: the user's commits, and the copies made between them.

    A copy hangs from the previous one made since the same commit, or from that commit.
    `parent` is the node the current files come from.
    """
    base = gitstatus.last_commit(project)
    nodes = [{"kind": "commit", **commit} for commit in gitstatus.commits(project, COMMITS)]
    tips: dict[str, str] = {}
    for save in saves(project):
        above = tips.get(save["base"]) or save["base"]
        tips[save["base"]] = save["id"]
        nodes.append(
            {
                "kind": "save",
                "id": save["id"],
                "time": save["time"],
                "parents": [above] if above else [],
                "files": save["files"],
            }
        )
    changed = any(not _ignored(name) for name in gitstatus.status(project)["files"])
    return {"nodes": nodes, "parent": (tips.get(base) if changed or not base else None) or base}


def holds(project: Path, commit: str) -> bool:
    """Tells whether a commit is one of the copies rather than the user's."""
    store = store_of(project)
    return (store / "HEAD").is_file() and _run(project, "cat-file", "-e", commit) is not None


def file_at(project: Path, commit: str, name: str) -> bytes | None:
    """Content of a file in a copy or in a commit of the user. None when it is not there."""
    if holds(project, commit):
        return _run(project, "cat-file", "blob", f"{commit}:{name}")
    return gitstatus.committed_file(project, commit, name)


def names_at(project: Path, commit: str) -> list[str]:
    """Files of the presentation in a copy or in a commit of the user."""
    if holds(project, commit):
        names = _run(project, "ls-tree", "-r", "--full-tree", "--name-only", "-z", commit)
        return [name for name in _words(names).split("\0") if name]
    return gitstatus.committed_names(project, commit)


# ---------- recorder ----------


def _signature(project: Path) -> int:
    """Changes with any file of the slides, and with the user's commits."""
    found = []
    for folder, folders, names in os.walk(project):
        folders[:] = [name for name in folders if not name.startswith(".")]
        for name in names:
            if name in EXCLUDED or name.startswith("."):
                continue
            path = os.path.join(folder, name)
            try:
                stat = os.stat(path)
            except OSError:  # deleted meanwhile
                continue
            found.append((path, stat.st_mtime_ns, stat.st_size))
    return hash(tuple(sorted(found)))


def watch() -> None:
    """Copies each presentation when it changes, for as long as the server runs."""
    seen: dict[Path, int] = {}
    since: dict[Path, tuple[float, float]] = {}  # first and last change not copied yet
    while True:
        now = time.monotonic()
        for index in library.PRESENTATIONS.glob("*/index.html"):
            project = index.parent
            try:
                signature = _signature(project)
                if seen.get(project) != signature:
                    seen[project] = signature
                    since[project] = (since.get(project, (now, now))[0], now)
                if project not in since:
                    continue
                first, last = since[project]
                if now - last >= QUIET_SECONDS or now - first >= LONGEST_SECONDS:
                    del since[project]
                    record(project)
            except Exception as error:  # one presentation must not stop the others
                print(f"History of {project.name}: {error}", flush=True)
        time.sleep(POLL_SECONDS)
