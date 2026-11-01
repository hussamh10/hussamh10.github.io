#!/usr/bin/env python3
"""Local edit server for the site.

Serves the folder like preview.command, with two additions:

  1. Every .html page it serves gets <script src="/__edit/editmode.js"> injected
     before </body>. The files on disk are never changed, so the public site
     never sees edit mode.
  2. POST /__edit/submit saves a batch of text edits to edits/pending/<time>.json.
     Claude reads that queue (/apply-edits) and writes the changes into the
     real source files: content/*.md, the index.html fallback, or a blog page.

GET /__edit/status answers {"pending": N}, so the page can tell when Claude
has finished and reload itself.

Local only: it binds 127.0.0.1.
"""
import json
import os
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
PENDING = ROOT / "edits" / "pending"
TAG = b'<script src="/__edit/editmode.js"></script>'


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        # always fetch fresh, so a reload after /apply-edits shows the new text
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code, obj):
        self._send(code, json.dumps(obj).encode(), "application/json")

    def do_GET(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path == "/__edit/editmode.js":
            return self._send(200, (TOOLS / "editmode.js").read_bytes(), "text/javascript; charset=utf-8")
        if path == "/__edit/status":
            n = len(list(PENDING.glob("*.json"))) if PENDING.exists() else 0
            return self._json(200, {"pending": n})

        fs = Path(self.translate_path(path))
        if fs.is_dir():
            fs = fs / "index.html"
        if fs.suffix == ".html" and fs.is_file():
            html = fs.read_bytes()
            i = html.lower().rfind(b"</body>")
            html = html[:i] + TAG + html[i:] if i >= 0 else html + TAG
            return self._send(200, html, "text/html; charset=utf-8")
        return super().do_GET()

    def do_POST(self):
        if self.path != "/__edit/submit":
            return self._json(404, {"error": "not found"})
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            batch = json.loads(raw)
            assert isinstance(batch.get("edits"), list) and batch["edits"]
        except Exception:
            return self._json(400, {"error": "expected {page, edits: [...]}"})
        PENDING.mkdir(parents=True, exist_ok=True)
        batch["submitted"] = time.strftime("%Y-%m-%dT%H:%M:%S")
        name = time.strftime("%Y%m%d-%H%M%S") + f"-{int(time.time()*1000) % 1000:03d}.json"
        (PENDING / name).write_text(json.dumps(batch, indent=2, ensure_ascii=False) + "\n")
        print(f"  queued {len(batch['edits'])} edit(s) → edits/pending/{name}", flush=True)
        return self._json(200, {"saved": f"edits/pending/{name}"})

    def log_message(self, fmt, *args):
        pass  # quiet; only queue events are printed


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
    while True:
        try:
            srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            port += 1
    print(f"Edit mode: http://localhost:{port}/")
    print("Press E (or the button, bottom right) to edit text. 'Send to Claude' queues it.")
    print("Then run /apply-edits in Claude Code. Ctrl-C or close this window to stop.\n", flush=True)
    if os.environ.get("NO_OPEN") != "1":
        os.system(f"(sleep 1; open http://localhost:{port}/) &")
    srv.serve_forever()


if __name__ == "__main__":
    main()
