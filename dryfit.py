"""dryfit: local server and launcher (Python standard library only).

    python dryfit.py [folder] [--port 8123] [--no-browser]
    python dryfit.py --welcome [topic] [--project folder]
    python dryfit.py --ink "ink.state()" [--project folder] [--out picture.png]

Opens the browser on the home screen (index.html). With a folder, straight on
that project (workspace.html): a folder holding a dryfit.json, or a new or
empty folder, which becomes a new project (dryfit.json, variants/,
enclosures/, firmware/, AGENTS.md). When dryfit already runs on that port, it
only opens the page.

--welcome is where an AI agent starts: what dryfit can do, how the project
stands, what to do next. With a topic (cables, board…), the details. The text is
docs/agent.md, that ink.help() prints too.

--ink runs JavaScript in the page of a project that is open in a browser, and
prints what it gives: how an agent without a browser drives the workspace
(docs/agent.md). "-" reads the code from the standard input. --out writes the
picture that ink.picture() gives to a file.

The app is served from this folder; a project's files are reached through the
API, so a project can live anywhere on disk:

  GET  /api/session        {root, current, recent, examples, home}
  POST /api/pick {title, initial}      native folder picker (tkinter) → {path}
  PUT  /api/thumb {id, png}            write parts/<id>/thumb.png (a data: URL)
  POST /api/open {path}    check a project folder, add it to the recent list
  POST /api/new {path, name, description}   create a project in a new or empty folder
  POST /api/saveas {project, to, name} copy a project to a new or empty folder
  GET  /api/file?project=&path=[&optional=1]   read a file of a project
                           (optional: 204 instead of 404 when it is missing)
  GET  /api/scripts?project=                       the .js files of its enclosures/ folder
  POST /api/configs {project, config}  save a variant as variants/<name>.json
  PUT  /api/project {project, data}    save the project file dryfit.json
  GET/PUT /api/live        shared state of the scene, so several browsers stay
                           in step (GET waits up to 25 s: "long polling")
  POST /api/ink {project, code}        run code in the open page of a project,
                           wait for its {result} or {error}; the page takes it
                           with /api/ink/claim and answers /api/ink/result
  PUT  /api/baseline       the regression baseline (tests/baseline)

A project path is absolute, or relative to this folder. The server only
listens on 127.0.0.1, only answers requests addressed to localhost, and only
accepts writes sent as JSON from its own pages: another web page open in the
browser cannot use it to read or write files.
"""
import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
USER = os.path.join(ROOT, "user")  # recent projects, live state: git-ignored
LIVE_FILE = os.path.join(USER, "live.json")
RECENT_FILE = os.path.join(USER, "recent.json")
BASELINE = os.path.join(ROOT, "tests", "baseline", "baseline.json")
PORT = 8123
CURRENT = None  # the folder given on the command line: opened by workspace.html without ?project=

changed = threading.Condition()
jobs = {}  # commands of agents, by id: {id, project, code, claimed, answer}
job_seq = 0
INK_CLAIM, INK_WAIT = 5, 180  # seconds: for a page to take a command, and to answer
live = {"version": 0, "author": None, "client": None, "state": {}}
for old in (LIVE_FILE, os.path.join(ROOT, ".live.json")):  # .live.json: before user/
    try:
        with open(old, encoding="utf-8") as f:
            live.update(json.load(f))
        break
    except (OSError, ValueError):
        pass


def slugify(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "variant"


def pretty_json(obj):
    """Two-space JSON, with short arrays of plain values kept on one line."""
    text = json.dumps(obj, ensure_ascii=False, indent=2)
    return re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r",\s+", ", ", m.group(1)) + "]", text)


def write_json(path, data):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(pretty_json(data) + "\n")


def read_json_file(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


# ---------------------------------------------------------------- projects
def resolve(path):
    """An absolute, normalised folder path (relative paths are taken from ROOT)."""
    if not path or not isinstance(path, str):
        raise ValueError("no project given")
    return os.path.realpath(os.path.join(ROOT, os.path.expanduser(path)))


def project_dir(path):
    """The folder of an existing project; ValueError if it holds no dryfit.json."""
    folder = resolve(path)
    if not os.path.isfile(os.path.join(folder, "dryfit.json")):
        raise ValueError("not a dryfit project: no dryfit.json in " + folder)
    return folder


def project_name(folder):
    return str(read_json_file(os.path.join(folder, "dryfit.json"), {}).get("name") or os.path.basename(folder))


def usable_new(folder):
    """A folder a project can be created in: missing, or empty."""
    if os.path.exists(folder) and (not os.path.isdir(folder) or os.listdir(folder)):
        raise ValueError("the folder is not empty: " + folder)


def clone_from(folder):
    """The way from a project to this clone (../../dryfit) when they are neighbours, else
    None: a file that gets committed must not hold a path that is only true here."""
    try:
        rel = os.path.relpath(os.path.realpath(ROOT), folder).replace(os.sep, "/")
    except ValueError:  # another drive
        return None
    ups = rel.split("/")
    return rel if ups[0] == ".." and set(ups[:-1]) == {".."} else None


def write_pointer(folder):
    """What leads an AI agent from a project to --welcome; never over an existing file."""
    near = clone_from(folder)
    texts = {
        "AGENTS.md": """# For AI agents

This folder is a [dryfit](https://github.com/deca1111/dryfit) project: the parts of
the build at real size, their wiring and the enclosure, in 3D. Before you work on it,
run this from this folder:

    python %s/dryfit.py --welcome --project .

%s

It prints what dryfit can do, how this project stands and what to do next: no need to
read the source of dryfit.
""" % (near or "<dryfit>", "(`%s` is the clone of dryfit: if it is not there, ask the user where it is.)" % near
            if near else "`<dryfit>` is the clone of dryfit on this computer: ask the user where it is."),
        "CLAUDE.md": "@AGENTS.md\n",
    }
    for name, text in texts.items():
        path = os.path.join(folder, name)
        if not os.path.exists(path):
            with open(path, "w", encoding="utf-8", newline="\n") as f:
                f.write(text)


def create_project(folder, name, description=""):
    usable_new(folder)
    os.makedirs(os.path.join(folder, "variants"), exist_ok=True)
    os.makedirs(os.path.join(folder, "enclosures"), exist_ok=True)
    os.makedirs(os.path.join(folder, "firmware"), exist_ok=True)
    write_json(os.path.join(folder, "dryfit.json"), {
        "format": "dryfit-project", "version": 1, "name": name or os.path.basename(folder),
        "description": description, "parts": {}, "wires": [],
    })
    write_json(os.path.join(folder, "variants", "index.json"), [])
    write_pointer(folder)


def copy_project(src, dest, name):
    usable_new(dest)
    os.makedirs(dest, exist_ok=True)
    for entry in ("dryfit.json", "variants", "enclosures", "firmware"):
        p = os.path.join(src, entry)
        if os.path.isdir(p):
            shutil.copytree(p, os.path.join(dest, entry))
        elif os.path.isfile(p):
            shutil.copy2(p, os.path.join(dest, entry))
    if name:
        data = read_json_file(os.path.join(dest, "dryfit.json"), {})
        data["name"] = name
        write_json(os.path.join(dest, "dryfit.json"), data)
    write_pointer(dest)


def remember(folder):
    """Put a project at the top of the recent list (user/recent.json)."""
    os.makedirs(USER, exist_ok=True)
    recent = [p for p in read_json_file(RECENT_FILE, []) if isinstance(p, str) and p != folder]
    write_json(RECENT_FILE, [folder] + recent[:9])


def recent_projects():
    out = []
    for p in read_json_file(RECENT_FILE, []):
        if isinstance(p, str) and os.path.isfile(os.path.join(p, "dryfit.json")):
            out.append({"path": p, "name": project_name(p)})
    return out


def examples():
    """Projects shipped with dryfit: the folders of examples/ holding a dryfit.json."""
    base = os.path.join(ROOT, "examples")
    out = []
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        p = os.path.realpath(os.path.join(base, name))
        if os.path.isfile(os.path.join(p, "dryfit.json")):
            data = read_json_file(os.path.join(p, "dryfit.json"), {})
            out.append({"path": p, "name": project_name(p), "description": str(data.get("description") or "")})
    return out


# a separate process: tkinter wants the main thread, and a crash or a missing
# tkinter must not take the server down
PICKER = r"""
import sys, tkinter as tk
from tkinter import filedialog
root = tk.Tk()
root.withdraw()
root.attributes("-topmost", True)
path = filedialog.askdirectory(parent=root, title=sys.argv[1], initialdir=sys.argv[2] or None, mustexist=False)
sys.stdout.write(path or "")
"""


def pick_folder(title, initial):
    """The folder chosen in the system dialog, None if cancelled; raises OSError
    when no dialog can be shown (no tkinter)."""
    r = subprocess.run([sys.executable, "-c", PICKER, title, initial or ""],
                       capture_output=True, text=True, timeout=900)
    if r.returncode != 0:
        raise OSError("no folder dialog available (tkinter): " + (r.stderr.strip().splitlines() or ["?"])[-1])
    return os.path.realpath(r.stdout.strip()) if r.stdout.strip() else None


def save_thumb(part_id, data_url):
    ids = read_json_file(os.path.join(ROOT, "parts", "index.json"), [])
    if part_id not in ids:
        raise ValueError("unknown part: " + str(part_id))
    head, _, b64 = str(data_url).partition(",")
    if head != "data:image/png;base64":
        raise ValueError("not a PNG data URL")
    png = base64.b64decode(b64, validate=True)
    if not png.startswith(b"\x89PNG"):
        raise ValueError("not a PNG")
    with open(os.path.join(ROOT, "parts", *part_id.split("/"), "thumb.png"), "wb") as f:
        f.write(png)


def inside(folder, rel):
    """A file path inside a project folder; ValueError if it would leave it."""
    path = os.path.realpath(os.path.join(folder, rel or ""))
    if not path.startswith(folder + os.sep):
        raise ValueError("outside the project")
    return path


def save_variant(folder, cfg):
    name = str(cfg.get("name") or "variant")
    file = slugify(name) + ".json"
    variants = os.path.join(folder, "variants")
    os.makedirs(variants, exist_ok=True)
    write_json(os.path.join(variants, file), cfg)
    index_path = os.path.join(variants, "index.json")
    index = read_json_file(index_path, [])
    index = [e for e in index if e.get("file") != file] + [{"file": file, "name": name}]
    with open(index_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return file


# ---------------------------------------------------------------- HTTP
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if "/api/live" not in self.path:  # the polling would flood the log
            super().log_message(fmt, *args)

    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length) or b"{}")

    # -- who may talk to us
    def local_host(self):
        # a page from another site reaching us through its own domain name
        # ("DNS rebinding") still sends that name: answer localhost only
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]").lower()
        return host in ("localhost", "127.0.0.1", "::1")

    def writable(self):
        # writes come as JSON (a cross-site page cannot send that without a
        # CORS preflight, which this server never grants) from our own origin
        origin = self.headers.get("Origin")
        if origin and urlparse(origin).hostname not in ("localhost", "127.0.0.1", "::1"):
            return False
        return (self.headers.get("Content-Type") or "").startswith("application/json")

    def refuse(self):
        self.send_json({"error": "forbidden"}, 403)

    def do_GET(self):
        if not self.local_host():
            return self.refuse()
        url = urlparse(self.path)
        q = parse_qs(url.query)
        if url.path == "/api/live":
            since = int(q.get("since", ["-1"])[0])
            with changed:
                changed.wait_for(lambda: live["version"] != since, timeout=25)
                snapshot = json.loads(json.dumps(live))
                waiting = next((j for j in jobs.values() if not j["claimed"]), None)
            if waiting:
                snapshot["job"] = {"id": waiting["id"], "project": waiting["project"]}
            return self.send_json(snapshot)
        if url.path == "/api/session":
            docs = os.path.join(os.path.expanduser("~"), "Documents")
            return self.send_json({
                "root": os.path.realpath(ROOT),
                "current": CURRENT, "recent": recent_projects(), "examples": examples(),
                "home": docs if os.path.isdir(docs) else os.path.expanduser("~"),
            })
        if url.path == "/api/file":
            try:
                folder = project_dir(q.get("project", [""])[0])
                path = inside(folder, q.get("path", [""])[0])
            except ValueError as err:
                return self.send_json({"error": str(err)}, 400)
            if not os.path.isfile(path):
                if q.get("optional"):  # probing (ink.run looks in the project first): no error
                    self.send_response(204)
                    self.end_headers()
                    return None
                return self.send_json({"error": "not found"}, 404)
            with open(path, "rb") as f:
                body = f.read()
            self.send_response(200)
            kind = "application/json" if path.endswith(".json") else "text/javascript" if path.endswith(".js") else "text/plain"
            self.send_header("Content-Type", kind + "; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        if url.path == "/api/scripts":
            try:
                folder = os.path.join(project_dir(q.get("project", [""])[0]), "enclosures")
            except ValueError as err:
                return self.send_json({"error": str(err)}, 400)
            names = os.listdir(folder) if os.path.isdir(folder) else []
            return self.send_json(sorted(n for n in names if n.endswith(".js")))
        return super().do_GET()

    def do_HEAD(self):
        if not self.local_host():
            return self.refuse()
        return super().do_HEAD()

    def do_POST(self):
        if not self.local_host() or not self.writable():
            return self.refuse()
        path = urlparse(self.path).path
        try:
            body = self.read_json()
            if path == "/api/pick":
                try:
                    chosen = pick_folder(str(body.get("title") or "Choose a folder"), str(body.get("initial") or ""))
                except (OSError, subprocess.SubprocessError) as err:
                    return self.send_json({"error": str(err)}, 501)
                return self.send_json({"path": chosen})
            if path == "/api/open":
                folder = project_dir(body.get("path"))
                remember(folder)
                return self.send_json({"path": folder, "name": project_name(folder)})
            if path == "/api/new":
                folder = resolve(body.get("path"))
                create_project(folder, str(body.get("name") or "").strip(), str(body.get("description") or "").strip())
                remember(folder)
                return self.send_json({"path": folder, "name": project_name(folder)})
            if path == "/api/saveas":
                src = project_dir(body.get("project"))
                dest = resolve(body.get("to"))
                copy_project(src, dest, str(body.get("name") or "").strip())
                remember(dest)
                return self.send_json({"path": dest, "name": project_name(dest)})
            if path == "/api/ink":
                return self.run_ink(project_dir(body.get("project") or CURRENT), str(body["code"]))
            if path == "/api/ink/claim":  # the first page to ask gets it
                with changed:
                    job = jobs.get(body.get("id"))
                    mine = bool(job) and not job["claimed"]
                    if mine:
                        job["claimed"] = True
                        changed.notify_all()
                return self.send_json({"code": job["code"] if mine else None})
            if path == "/api/ink/result":
                with changed:
                    job = jobs.get(body.get("id"))
                    if job:
                        job["answer"] = {k: body[k] for k in ("result", "error") if k in body}
                        changed.notify_all()
                return self.send_json({})
            if path == "/api/configs":
                folder = project_dir(body.get("project"))
                cfg = body["config"]
                if cfg.get("format") != "dryfit-variant" or not isinstance(cfg.get("board", {}), dict):
                    raise ValueError("not a dryfit variant")
                return self.send_json({"file": save_variant(folder, cfg)})
        except (KeyError, TypeError, AttributeError):
            return self.send_json({"error": "bad request"}, 400)
        except (ValueError, OSError) as err:
            return self.send_json({"error": str(err)}, 400)
        return self.send_json({"error": "not found"}, 404)

    def run_ink(self, folder, code):
        global job_seq
        with changed:
            job_seq += 1
            job = {"id": "%d-%d" % (time.time(), job_seq), "project": folder, "code": code, "claimed": False, "answer": None}
            jobs[job["id"]] = job
            live["version"] += 1  # wakes the pages up
            changed.notify_all()
            taken = changed.wait_for(lambda: job["claimed"], timeout=INK_CLAIM)
            if taken:
                changed.wait_for(lambda: job["answer"] is not None, timeout=INK_WAIT)
            del jobs[job["id"]]
        if not taken:
            return self.send_json({"error": "this project is not open in a browser: open http://localhost:%d/workspace.html?project=%s" % (PORT, quote(folder))}, 409)
        return self.send_json(job["answer"] or {"error": "the page did not answer in %d s" % INK_WAIT})

    def do_PUT(self):
        if not self.local_host() or not self.writable():
            return self.refuse()
        path = urlparse(self.path).path
        if path == "/api/baseline":
            return self.save_baseline()
        if path == "/api/thumb":
            try:
                body = self.read_json()
                save_thumb(body.get("id"), body.get("png"))
            except (ValueError, TypeError, AttributeError, OSError) as err:
                return self.send_json({"error": str(err) or "bad request"}, 400)
            return self.send_json({"file": "parts/%s/thumb.png" % body["id"]})
        if path == "/api/project":
            try:
                body = self.read_json()
                folder = project_dir(body.get("project"))
                data = body["data"]
                if data.get("format") != "dryfit-project" or not isinstance(data.get("parts"), dict):
                    raise ValueError("not a dryfit project")
            except (ValueError, KeyError, TypeError, AttributeError) as err:
                return self.send_json({"error": str(err) or "bad request"}, 400)
            write_json(os.path.join(folder, "dryfit.json"), data)
            return self.send_json({"file": "dryfit.json"})
        if path != "/api/live":
            return self.send_json({"error": "not found"}, 404)
        try:
            body = self.read_json()
            patch = body["patch"]
        except (ValueError, KeyError, TypeError):
            return self.send_json({"error": "bad request"}, 400)
        with changed:
            live["state"].update(patch)
            live["version"] += 1
            live["author"] = body.get("author")
            live["client"] = body.get("client")
            version = live["version"]
            changed.notify_all()
            try:
                os.makedirs(USER, exist_ok=True)
                with open(LIVE_FILE, "w", encoding="utf-8") as f:
                    json.dump(live, f, ensure_ascii=False)
            except OSError:
                pass
        self.send_json({"version": version})

    def save_baseline(self):
        # regression baseline written by tests/baseline/check.js with {update: true}
        try:
            snap = self.read_json()
            if not isinstance(snap.get("configs"), dict):
                raise ValueError
        except (ValueError, AttributeError):
            return self.send_json({"error": "bad request"}, 400)
        with open(BASELINE, "w", encoding="utf-8", newline="\n") as f:
            json.dump(snap, f, ensure_ascii=False, indent=1)
            f.write("\n")
        self.send_json({"file": "tests/baseline/baseline.json"})


class Server(ThreadingHTTPServer):
    # a page asks for some 160 files at once, one connection each: with the default queue
    # of 5, Windows refuses some of them, and the page stays broken
    request_queue_size = 128


def running(port):
    """The session of the dryfit that runs on this port, None if there is none."""
    try:
        with urllib.request.urlopen("http://localhost:%d/api/session" % port, timeout=3) as r:
            session = json.load(r)
        return session if "recent" in session else None
    except (OSError, ValueError, TypeError):
        return None


def ask_page(code, project, port):
    """Run code in the open page of a project: {result} or {error}, None when no
    server runs, {closed: True, error} when the project is not open in a browser."""
    req = urllib.request.Request("http://localhost:%d/api/ink" % port, json.dumps({"code": code, "project": project}).encode(), {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=INK_CLAIM + INK_WAIT + 10) as r:
            return json.load(r)
    except urllib.error.HTTPError as err:
        answer = json.loads(err.read() or b"{}")
        answer.setdefault("error", str(err))
        if err.code == 409:
            answer["closed"] = True
        return answer
    except OSError:
        return None


def ink_command(code, project, port, out):
    """python dryfit.py --ink: ask the server that is running, print the answer."""
    if code == "-":
        code = sys.stdin.read()
    folder = os.path.realpath(os.path.expanduser(project)) if project else None
    if not project and os.path.isfile("dryfit.json"):
        folder = os.getcwd()
    answer = ask_page(code, folder, port)
    if answer is None:
        sys.exit("dryfit is not running on port %d: python dryfit.py <project folder>" % port)
    if "error" in answer:
        sys.exit("error: " + answer["error"])
    result = answer.get("result")
    if out:
        head, _, b64 = str(result).partition(",")
        if not head.startswith("data:image/"):
            sys.exit("error: --out writes a picture, e.g. --ink \"ink.picture()\"")
        with open(out, "wb") as f:
            f.write(base64.b64decode(b64))
        return print(os.path.abspath(out))
    sys.stdout.reconfigure(encoding="utf-8")
    print(result if isinstance(result, str) else pretty_json(result))


# ---------------------------------------------------------------- the welcome of an AI agent
def guide_page():
    """docs/agent.md: (the short part, the topics [{id, title, line, text}]).
    js/help.js reads it the same way for ink.help()."""
    with open(os.path.join(ROOT, "docs", "agent.md"), encoding="utf-8") as f:
        md = f.read()
    short, _, rest = md.partition("\n## Topics\n")
    topics = []
    for t in re.split(r"^### ", rest, flags=re.M)[1:]:
        head, line, *more = t.strip().split("\n")
        tid, _, title = head.partition(":")
        topics.append({"id": tid, "title": title.strip(), "line": line, "text": "\n".join([line] + more)})
    return short[short.index("## In short"):].strip(), topics


def find_projects(start, depth=4, most=3000):
    """The dryfit projects in a folder and below it."""
    out, base = [], start.rstrip(os.sep).count(os.sep)
    for n, (folder, dirs, files) in enumerate(os.walk(start)):
        if "dryfit.json" in files:
            out.append(folder)
            dirs[:] = []
        elif folder.count(os.sep) - base >= depth:
            dirs[:] = []
        dirs[:] = sorted(d for d in dirs if d[0] != "." and d not in ("node_modules", "venv", "__pycache__"))
        if n >= most:
            break
    return out


def missing_pointer(folder):
    """The line to add to the instructions of the repo a project is in, when they do not
    name dryfit; None when they do, or when there is no repo."""
    top = folder
    while not os.path.exists(os.path.join(top, ".git")):
        if os.path.dirname(top) == top:
            return None
        top = os.path.dirname(top)
    if top == os.path.realpath(ROOT):
        return None
    for name in ("AGENTS.md", "CLAUDE.md"):
        try:
            with open(os.path.join(top, name), encoding="utf-8", errors="replace") as f:
                if "dryfit" in f.read().lower():
                    return None
        except OSError:
            pass
    rel = os.path.relpath(folder, top).replace(os.sep, "/")
    return ("No AGENTS.md or CLAUDE.md at the top of the repo leads to this project. Offer the user to add this line there, for the next session:\n"
            "  The 3D layout, wiring and enclosure are a dryfit project, in `%s`: before working on it, run `python <dryfit>/dryfit.py --welcome --project %s` (<dryfit>: %s)."
            % (rel, rel, "`%s` from the top of the repo" % clone_from(top) if clone_from(top) else "the clone of dryfit, ask the user where it is"))


def welcome(topic, project, port):
    """python dryfit.py --welcome: what an AI agent needs to begin, in one call."""
    sys.stdout.reconfigure(encoding="utf-8")
    short, topics = guide_page()
    if topic:
        found = next((t for t in topics if t["id"] == topic), None)
        if found:
            return print(found["title"] + "\n" + found["text"])
        if project or not os.path.isdir(os.path.expanduser(topic)):
            sys.exit("no topic %s (topics: %s)" % (topic, ", ".join(t["id"] for t in topics)))
        project = topic  # --welcome <folder>

    python = "python" if shutil.which("python") else "python3"
    me = '%s "%s"%s' % (python, os.path.join(os.path.realpath(ROOT), "dryfit.py"), "" if port == PORT else " --port %d" % port)
    here = os.path.realpath(os.path.expanduser(project or "."))
    if os.path.isfile(os.path.join(here, "dryfit.json")):
        found = [here]
    else:
        found = [] if here == os.path.realpath(ROOT) else find_projects(here)
    print("# dryfit\n\n" + short + "\n\n## Calls, by topic\n")
    for t in topics:
        print("- %s: %s" % (t["id"], t["line"]))
    print("\nDetails of a topic: %s --welcome <topic>. No need to read the source or the docs of dryfit." % me)

    session = running(port)
    if len(found) != 1:
        print("\n## Next\n")
        if found:
            print("Several projects here: run --welcome again with --project and one of them.")
            return print("\n".join("- %s (%s)" % (project_name(p), p) for p in found))
        print("No dryfit project in %s." % here)
        recent = recent_projects()
        if recent:
            print("The user's recent ones, if they mean one of them (--welcome --project <folder>):")
            print("\n".join("- %s (%s)" % (r["name"], r["path"]) for r in recent))
        return print('To start one, in a new or empty folder (in a repo, usually hardware/dryfit):\n  %s "<folder>"\n%s' % (
            me, "It opens in the user's browser." if session else "It opens in the user's browser and keeps running: put it in the background."))

    folder = found[0]
    data = read_json_file(os.path.join(folder, "dryfit.json"), {})
    ink = '%s --project "%s" --ink' % (me, folder)
    print("\n## This project: %s\n\nFolder: %s" % (project_name(folder), folder))
    if data.get("description"):
        print("What it is: %s" % data["description"])
    variants = [str(v.get("name")) for v in read_json_file(os.path.join(folder, "variants", "index.json"), []) if isinstance(v, dict)]
    print("Variants: %s" % (", ".join(variants) or "none saved"))
    parts = data.get("parts") if isinstance(data.get("parts"), dict) else {}
    print("Parts: %s" % (", ".join("%s (%s)" % (k, v.get("part")) for k, v in parts.items() if isinstance(v, dict)) or "none yet"))
    answer = ask_page("ink.status()", folder, port) if session else None
    if answer and "result" in answer:
        st = answer["result"]
        print("Open in the user's browser: yes, on %s%s" % ("the variant “%s”" % st["variant"] if st["variant"] else "a layout without a name",
                                                         ", with unsaved changes" if st["unsavedChanges"] else ""))
        if st["onBoard"]:
            print("On the perfboard: %s" % ", ".join(st["onBoard"]))
        if st["volumes"]:
            more = len(st["volumes"]) - 8
            print("Volumes: %s" % ", ".join(st["volumes"][:8] + (["… %d more (ink.status())" % more] if more > 0 else [])))
        if st["electronics_mm"]:
            print("Size of the electronics: %s mm" % " × ".join("%g" % v for v in st["electronics_mm"]))
        shown = st["check"][:12]
        print("Check: %s" % ("nothing goes wrong" if not shown else "%d to look at" % len(st["check"])))
        for c in shown:
            print("  - " + c)
        if len(shown) < len(st["check"]):
            print("  - … (ink.check())")
    elif answer and not answer.get("closed"):
        print("Open in the user's browser, but it did not say how it stands: %s (an old page? ask the user to reload it)" % answer["error"])
    else:
        print("Open in the user's browser: no (%s), so Check cannot say anything yet" % ("dryfit runs" if session else "dryfit is not running"))
    pointer = missing_pointer(folder)
    if pointer:
        print("\n" + pointer)
    print("\n## Next\n")
    if not answer or answer.get("closed"):
        print('Open it, then wait a few seconds:\n  %s "%s"' % (me, folder))
        if not session:
            print("That one keeps running: put it in the background.")
        print("Then see how it stands:\n  %s \"ink.status()\"" % ink)
    print('Make your calls like this, straight away:\n  %s "ink.describe(\'%s\')"' % (ink, next(iter(parts), "esp")) if parts
          else 'Nothing in it yet: ask the user what they are building, then add parts:\n  %s "ink.library()"' % ink)


def main():
    global CURRENT, PORT
    ap = argparse.ArgumentParser(description="dryfit: dry-fit real hardware in an enclosure, in the browser.")
    ap.add_argument("folder", nargs="?", help="project folder to open (a new or empty folder becomes a new project)")
    ap.add_argument("--port", type=int, default=8123)
    ap.add_argument("--no-browser", action="store_true", help="do not open the browser")
    ap.add_argument("--ink", metavar="CODE", help="run JavaScript in the open page of a project and print the result (- : from the standard input)")
    ap.add_argument("--welcome", metavar="TOPIC", nargs="?", const="", help="where an AI agent starts: what dryfit can do, how the project stands, what to do next; with a topic, its details")
    ap.add_argument("--project", help="with --ink and --welcome: the project folder (default: the current folder, else the one the server was started on)")
    ap.add_argument("--out", metavar="FILE", help="with --ink: write the picture it gives to a file")
    args = ap.parse_args()
    if args.welcome is not None:
        return welcome(args.welcome, args.project or args.folder, args.port)
    if args.ink is not None:
        return ink_command(args.ink, args.project, args.port, args.out)
    PORT = args.port
    url = f"http://localhost:{PORT}/"
    if args.folder:
        folder = os.path.realpath(os.path.expanduser(args.folder))  # from the current directory
        if not os.path.isfile(os.path.join(folder, "dryfit.json")):
            try:
                create_project(folder, os.path.basename(folder))
                print(f"New project in {folder}")
            except ValueError as err:
                sys.exit(f"dryfit: {err} (and it holds no dryfit.json)")
        CURRENT = folder
        remember(folder)
        url += "workspace.html?project=" + quote(folder)
    if running(PORT):  # a second server is of no use: the page is enough
        print(f"dryfit already runs: {url}")
        if not args.no_browser:
            webbrowser.open(url)
        return
    server = Server(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    print(f"dryfit: {url}  (Ctrl+C to stop)")
    if not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
