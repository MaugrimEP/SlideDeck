"""Agents started from edit mode: one job per feedback item, run by a configured command.

Several agents can be offered (Claude Code and Antigravity's `agy` are built in), each with
its models and effort levels, and the panel picks one per item. `agent.json` at the
repository root (ignored by Git) overrides them, key by key:

  {
    "default": "claude",
    "prompt": "… {comment} …",
    "agents": {
      "claude": { "models": ["opus", "sonnet"] },
      "mine": { "label": "My agent", "command": "my-agent --print {prompt}" }
    }
  }

An agent has a `command`, then optional `resume` (added with the session id for a reply),
`model` and `effort` (arguments added with the chosen value), and the choices `models`
(or `models_command`, which prints them, see `parse_models`) and `efforts`. An agent
whose program is not installed is not offered. Placeholders of the prompt:

  {presentation} {slide} {name} {step} {kind} {comment} {where} {targets} {others}

The prompt is sent on the command's standard input, unless the command contains `{prompt}`.
Output is read as Claude Code's or agy's stream-json events, or else as plain text.

Jobs are kept in memory and saved to <presentation>/.inspection/agents/<id>.json, so the
page reads them again after a reload. A job left running by a stopped server is "stopped".
"""

import json
import shlex
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "agent.json"
EFFORTS = ["low", "medium", "high", "xhigh", "max"]
PROMPT = (
    "Edit-mode feedback on {presentation}, slide {slide} {name}, step {step}. "
    'The user wrote "{comment}" about {where}.{targets} '
    "Fix it following AGENTS.md, then capture the slide. "
    "Do not edit feedback.json.{others}"
)
# Claude Code lists its models in the answer to this request, without any prompt being sent.
CLAUDE_LIST = '{"type":"control_request","request_id":"models","request":{"subtype":"initialize"}}'
AGENTS: dict[str, dict[str, Any]] = {
    "claude": {
        "label": "Claude",
        "command": "claude -p --output-format stream-json --verbose --permission-mode acceptEdits",
        "resume": "--resume {session}",
        "model": "--model {model}",
        "models": ["opus", "sonnet", "haiku", "fable"],
        "models_command": "claude -p --input-format stream-json --output-format stream-json "
        "--verbose",
        "models_input": CLAUDE_LIST,
        "effort": "--effort {effort}",
        "efforts": EFFORTS,
    },
    "agy": {
        "label": "Antigravity",
        "command": "agy -p {prompt} --output-format stream-json --mode accept-edits",
        "resume": "--conversation {session}",
        "model": "--model {model}",
        "models_command": "agy models",
        "effort": "--effort {effort}",
        "efforts": EFFORTS,
    },
}
MAX_LOG = 400
# Statuses: running, done (the agent finished, item considered handled), failed, stopped.
JOBS: dict[str, dict[str, Any]] = {}
LOADED: set[Path] = set()
LOCK = threading.Lock()
LISTED_MODELS: dict[str, dict[str, str] | None] = {}


def config() -> dict[str, Any]:
    """agent.json merged over the built-in agents (read on every use: no restart needed)."""
    try:
        custom = json.loads(CONFIG.read_text()) if CONFIG.exists() else {}
    except ValueError:
        custom = {}
    if not isinstance(custom, dict):
        custom = {}
    agents = {name: dict(spec) for name, spec in AGENTS.items()}
    for name, spec in (custom.get("agents") or {}).items():
        if isinstance(spec, dict):
            if "models" in spec and "models_command" not in spec:
                # A list written by hand replaces the one the agent would give.
                spec = {**spec, "models_command": None}
            agents[name] = {**agents.get(name, {"label": name}), **spec}
        elif spec is None:
            agents.pop(name, None)
    return {
        "default": str(custom.get("default", "claude")),
        "prompt": str(custom.get("prompt", PROMPT)),
        "agents": agents,
    }


def installed(spec: dict[str, Any]) -> bool:
    words = shlex.split(str(spec.get("command", "")))
    return bool(words) and shutil.which(words[0]) is not None


def parse_models(output: str) -> dict[str, str]:
    """Model ids and their names, from Claude Code's JSON answer or from "id<tab>name" lines."""
    found: dict[str, str] = {}
    for line in output.splitlines():
        if line.startswith("{"):
            event = json.loads(line)
            if event.get("type") != "control_response":
                continue
            for model in event["response"]["response"]["models"]:
                # The panel has its own "default" choice.
                if model["value"] != "default":
                    found[model["value"]] = model.get("displayName") or model["value"]
        elif "\t" in line and line.split():
            model_id, _, label = line.partition("\t")
            found[model_id.strip()] = label.strip() or model_id.strip()
    return found


def list_models(name: str, command: str, request: str) -> None:
    """Runs `models_command` once in the background, with `models_input` as its input."""
    try:
        output = subprocess.run(
            shlex.split(command),
            cwd=ROOT,
            input=request,
            capture_output=True,
            text=True,
            timeout=60,
        ).stdout
        LISTED_MODELS[name] = parse_models(output) or None
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, AttributeError):
        LISTED_MODELS[name] = None


def models(name: str, spec: dict[str, Any]) -> dict[str, str]:
    """Model ids and their names: the listed ones, or `models` until (or unless) they arrive."""
    command = spec.get("models_command")
    if not command:
        return {m: m for m in spec.get("models") or []}
    if name not in LISTED_MODELS:
        LISTED_MODELS[name] = None
        request = str(spec.get("models_input") or "") + "\n"
        threading.Thread(target=list_models, args=(name, command, request), daemon=True).start()
    return LISTED_MODELS.get(name) or {m: m for m in spec.get("models") or []}


def available() -> dict[str, Any]:
    """Installed agents with their choices, for the page to build its selectors."""
    settings = config()
    listed = {
        name: models(name, spec) if spec.get("model") else {}
        for name, spec in settings["agents"].items()
        if installed(spec)
    }
    agents = [
        {
            "id": name,
            "label": spec.get("label", name),
            "models": list(listed[name]),
            "modelLabels": listed[name],
            "efforts": list(spec.get("efforts") or []) if spec.get("effort") else [],
        }
        for name, spec in settings["agents"].items()
        if name in listed
    ]
    default = settings["default"] if any(a["id"] == settings["default"] for a in agents) else ""
    return {
        "available": bool(agents),
        "agents": agents,
        "default": default or (agents[0]["id"] if agents else ""),
    }


def folder(project: Path) -> Path:
    return project / ".inspection" / "agents"


def public(job: dict[str, Any]) -> dict[str, Any]:
    """The job without its process and its partial text (keys starting with "_")."""
    return {
        k: v for k, v in job.items() if k not in ("process", "project") and not k.startswith("_")
    }


def persist(job: dict[str, Any]) -> None:
    target = folder(job["project"]) / f"{job['id']}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(public(job), ensure_ascii=False, indent=1))


def load(project: Path) -> None:
    """Jobs saved by an earlier server: a job still marked running was interrupted."""
    if project in LOADED:
        return
    LOADED.add(project)
    for file in sorted(folder(project).glob("*.json")):
        try:
            job = json.loads(file.read_text())
        except ValueError:
            continue
        if job.get("id") in JOBS:
            continue
        job["project"] = project
        if job.get("status") == "running":
            job["status"] = "stopped"
        JOBS[job["id"]] = job


def jobs(project: Path) -> dict[str, Any]:
    with LOCK:
        load(project)
        listed = [public(j) for j in JOBS.values() if j["project"] == project]
    return {**available(), "jobs": sorted(listed, key=lambda j: j["created"])}


def describe_target(target: dict[str, Any]) -> str:
    text = f' "{target["text"]}"' if target.get("text") else ""
    return f"{target.get('tag', '?')}{text} at {target.get('box')}"


def build_prompt(project: Path, item: dict[str, Any], others: list[dict[str, Any]]) -> str:
    targets = item.get("targets") or []
    if item.get("quote"):
        where = f'the selected text "{item["quote"]}" (area {item.get("box")})'
    elif item.get("kind") == "stroke":
        where = f"a circled area {item.get('box')}"
    elif item.get("kind") == "note":
        where = f"the point {item.get('at')}"
    else:
        where = "the whole slide"
    values = {
        "presentation": project.relative_to(ROOT).as_posix(),
        "slide": item.get("slide", "?"),
        "name": f"({item['name']}())" if item.get("name") else "",
        "step": item.get("step", "?"),
        "kind": item.get("kind", "slide"),
        "comment": str(item.get("comment", "")).strip() or "(no comment)",
        "where": where,
        "targets": (
            " Elements there: " + "; ".join(describe_target(t) for t in targets) + "."
            if targets
            else ""
        ),
        "others": (
            " Other agents are working at the same time on "
            + "; ".join(f'slide {o["slide"]} step {o["step"]} ("{o["comment"]}")' for o in others)
            + ", so re-read a file just before editing it and leave their changes alone."
            if others
            else ""
        ),
    }
    return config()["prompt"].format_map(Placeholders(values))


class Placeholders(dict):
    """Unknown placeholders stay as written instead of raising."""

    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def spec_of(job: dict[str, Any]) -> dict[str, Any]:
    spec = config()["agents"].get(job.get("agent") or "claude")
    if spec is None:
        raise ValueError(f"unknown agent: {job.get('agent')!r}")
    return spec


def command_for(job: dict[str, Any], prompt: str) -> tuple[list[str], str | None]:
    """Command to run and text for its standard input (None when {prompt} is in the command)."""
    spec = spec_of(job)
    words = shlex.split(spec["command"])
    for key, value in (("model", job.get("model")), ("effort", job.get("effort"))):
        if value and spec.get(key):
            words += [w.replace(f"{{{key}}}", value) for w in shlex.split(spec[key])]
    if job.get("session") and spec.get("resume"):
        words += [w.replace("{session}", job["session"]) for w in shlex.split(spec["resume"])]
    if any("{prompt}" in w for w in words):
        return [w.replace("{prompt}", prompt) for w in words], None
    return words, prompt


def log(job: dict[str, Any], role: str, text: str) -> None:
    text = text.strip()
    if not text:
        return
    job["log"].append({"role": role, "text": text[:4000]})
    del job["log"][:-MAX_LOG]


def tool_line(block: dict[str, Any]) -> str:
    """Short line for a tool call: name and its main argument."""
    data = block.get("input") or {}
    detail = next(
        (
            data[k]
            for k in ("command", "file_path", "pattern", "path", "url", "description")
            if data.get(k)
        ),
        "",
    )
    return f"{block.get('name', 'tool')} {str(detail)[:160]}".strip()


def read_agy(job: dict[str, Any], event: dict[str, Any]) -> None:
    """agy's stream-json: text comes in deltas per step, tools as steps of type "tool"."""
    body = event.get(event["event"]) or {}
    if body.get("conversation_id"):
        job["session"] = body["conversation_id"]
    if event["event"] == "step_update":
        if body.get("step_type") == "agent_response":
            job["_text"] = job.get("_text", "") + str(body.get("text_delta", ""))
            if body.get("state") == "DONE":
                log(job, "agent", job.pop("_text", ""))
        elif body.get("step_type") == "tool" and body.get("state") == "ACTIVE":
            info = body.get("tool_info") or {}
            params = info.get("parameters") or {}
            detail = next((str(v) for v in params.values() if isinstance(v, str | int)), "")
            log(job, "tool", f"{body.get('tool_name', 'tool')} {detail[:160]}")
    elif event["event"] == "result" and body.get("status") not in (None, "SUCCESS"):
        log(job, "error", str(body.get("error") or body.get("status")))


def read_line(job: dict[str, Any], line: str) -> None:
    """One output line: a stream-json event of Claude Code or agy, or plain text."""
    try:
        event = json.loads(line)
    except ValueError:
        event = None
    if isinstance(event, dict) and isinstance(event.get("event"), str):
        read_agy(job, event)
        return
    if not isinstance(event, dict) or "type" not in event:
        log(job, "agent", line)
        return
    if event.get("session_id"):
        job["session"] = event["session_id"]
    if event["type"] == "assistant":
        for block in event.get("message", {}).get("content", []):
            if block.get("type") == "text":
                log(job, "agent", block.get("text", ""))
            elif block.get("type") == "tool_use":
                log(job, "tool", tool_line(block))
    elif event["type"] == "result" and event.get("is_error"):
        log(job, "error", str(event.get("result") or event.get("subtype") or "error"))


def run(job: dict[str, Any], prompt: str) -> None:
    command, stdin = command_for(job, prompt)
    try:
        process = subprocess.Popen(
            command,
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
    except OSError as error:
        with LOCK:
            log(job, "error", str(error))
            job["status"] = "failed"
            persist(job)
        return
    job["process"] = process
    if process.stdin:
        try:
            if stdin is not None:
                process.stdin.write(stdin)
            process.stdin.close()
        except OSError:
            pass
    last_save = 0.0
    for line in process.stdout or []:
        with LOCK:
            read_line(job, line.rstrip("\n"))
            if time.time() - last_save > 1:
                persist(job)
                last_save = time.time()
    code = process.wait()
    with LOCK:
        job.pop("process", None)
        if job["status"] == "running":
            job["status"] = "done" if code == 0 else "failed"
            if code != 0:
                log(job, "error", f"exit code {code}")
        job["updated"] = time.time()
        persist(job)


def start(job: dict[str, Any], prompt: str, shown: str) -> None:
    job.update(status="running", updated=time.time())
    log(job, "user", shown)
    persist(job)
    threading.Thread(target=run, args=(job, prompt), daemon=True).start()


def send(project: Path, data: dict[str, Any]) -> dict[str, Any]:
    """New job for a feedback item ({slide, step, name, kind, comment, box, at, targets}).

    `agent`, `model` and `effort` must be among the choices offered by `available()`.
    """
    offered = {a["id"]: a for a in available()["agents"]}
    name = str(data.get("agent") or config()["default"])
    if name not in offered:
        raise ValueError(f"agent not installed: {name!r}")
    model = str(data.get("model") or "")
    effort = str(data.get("effort") or "")
    if model and model not in offered[name]["models"]:
        raise ValueError(f"unknown model for {name}: {model!r}")
    if effort and effort not in offered[name]["efforts"]:
        raise ValueError(f"unknown effort for {name}: {effort!r}")
    item = data.get("item")
    if not isinstance(item, dict):
        raise ValueError("missing item")
    with LOCK:
        load(project)
        others = [
            j["item"] for j in JOBS.values() if j["project"] == project and j["status"] == "running"
        ]
        job = {
            "id": uuid.uuid4().hex[:12],
            "project": project,
            "item": {k: item.get(k) for k in ("slide", "step", "name", "kind", "comment")},
            "status": "running",
            "agent": name,
            "model": model,
            "modelLabel": offered[name]["modelLabels"].get(model, model),
            "effort": effort,
            "session": None,
            "created": time.time(),
            "log": [],
        }
        JOBS[job["id"]] = job
        prompt = build_prompt(project, item, others)
        start(job, prompt, prompt)
        return public(job)


def reply(project: Path, data: dict[str, Any]) -> dict[str, Any]:
    """Follow-up message: resumes the session of a finished job."""
    with LOCK:
        load(project)
        job = JOBS.get(str(data.get("id")))
        message = str(data.get("message", "")).strip()
        if job is None or job["project"] != project:
            raise ValueError("unknown job")
        if job["status"] == "running":
            raise ValueError("the agent is still working")
        if not message:
            raise ValueError("empty message")
        prompt = message
        if not job.get("session") or not spec_of(job).get("resume"):
            # No session to resume: a fresh run gets the first request again.
            first = next((e["text"] for e in job["log"] if e["role"] == "user"), "")
            prompt = f"{first}\n\nFollow-up from the user: {message}"
        start(job, prompt, message)
        return public(job)


def stop(project: Path, data: dict[str, Any]) -> dict[str, Any]:
    with LOCK:
        job = JOBS.get(str(data.get("id")))
        if job is None or job["project"] != project:
            raise ValueError("unknown job")
        process = job.get("process")
        if job["status"] == "running":
            job["status"] = "stopped"
            log(job, "error", "stopped")
        persist(job)
    if process:
        process.terminate()
    return public(job)


def forget(project: Path, data: dict[str, Any]) -> dict[str, Any]:
    """Deletes a finished job (its feedback item was deleted)."""
    with LOCK:
        job = JOBS.get(str(data.get("id")))
        if job is None or job["project"] != project or job["status"] == "running":
            return {}
        JOBS.pop(job["id"])
        (folder(project) / f"{job['id']}.json").unlink(missing_ok=True)
    return {}
