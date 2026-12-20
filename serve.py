"""Local server for dryfit (Python standard library only).

    python serve.py [port]        then open http://localhost:8123

On top of serving the files it offers a few small JSON endpoints:

  /api/live      shared state of the scene, so several browsers stay in step
                 (GET waits up to 25 s for a change: "long polling")
  /api/configs   POST a variant to save it as <project>/variants/<name>.json
                 and list it in <project>/variants/index.json
  /api/baseline  PUT the regression baseline (tests/baseline)

It only listens on 127.0.0.1: nothing is reachable from the network.
"""
import json
import os
import re
import sys
import threading
import unicodedata
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
# the open project (opening any folder comes with the home screen, migration step 4)
VARIANTS = os.path.join(ROOT, "projects", "inkstation", "variants")
LIVE_FILE = os.path.join(ROOT, ".live.json")  # survives a server restart; not committed
BASELINE = os.path.join(ROOT, "tests", "baseline", "baseline.json")

changed = threading.Condition()
live = {"version": 0, "author": None, "client": None, "state": {}}
try:
    with open(LIVE_FILE, encoding="utf-8") as f:
        live.update(json.load(f))
except (OSError, ValueError):
    pass


def slugify(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "variant"


def pretty_json(obj):
    """Two-space JSON, with short arrays of plain values kept on one line."""
    text = json.dumps(obj, ensure_ascii=False, indent=2)
    return re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r",\s+", ", ", m.group(1)) + "]", text)


def save_config(cfg):
    name = str(cfg.get("name") or "variant")
    file = slugify(name) + ".json"
    os.makedirs(VARIANTS, exist_ok=True)
    with open(os.path.join(VARIANTS, file), "w", encoding="utf-8", newline="\n") as f:
        f.write(pretty_json(cfg) + "\n")
    index_path = os.path.join(VARIANTS, "index.json")
    try:
        with open(index_path, encoding="utf-8") as f:
            index = json.load(f)
    except (OSError, ValueError):
        index = []
    index = [e for e in index if e.get("file") != file] + [{"file": file, "name": name}]
    with open(index_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return file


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

    def do_GET(self):
        url = urlparse(self.path)
        if url.path != "/api/live":
            return super().do_GET()
        since = int(parse_qs(url.query).get("since", ["-1"])[0])
        with changed:
            changed.wait_for(lambda: live["version"] != since, timeout=25)
            snapshot = json.loads(json.dumps(live))
        self.send_json(snapshot)

    def do_PUT(self):
        if urlparse(self.path).path == "/api/baseline":
            return self.save_baseline()
        if urlparse(self.path).path != "/api/live":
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

    def do_POST(self):
        if urlparse(self.path).path != "/api/configs":
            return self.send_json({"error": "not found"}, 404)
        try:
            cfg = self.read_json()["config"]
            if cfg.get("format") != "dryfit-variant" or not isinstance(cfg.get("board"), dict):
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.send_json({"error": "not a dryfit variant"}, 400)
        self.send_json({"file": save_config(cfg)})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    print(f"dryfit: http://localhost:{port}  (Ctrl+C to stop)")
    server.serve_forever()
