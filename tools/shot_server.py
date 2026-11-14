"""Приём скриншотов из браузера для автопроверок: страница POST-ит dataURL рендера PixiJS.

Запуск: python3 tools/shot_server.py [порт]   # по умолчанию 8765, файлы кладутся в preview/

Из консоли браузера (или через browser.evaluate):
  const c = __game.app.renderer.extract.canvas(__game.app.stage);
  fetch("http://localhost:8765/render_menu.png", { method: "POST", body: c.toDataURL("image/png") });
"""
import base64
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "preview"


class Handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()

    def do_POST(self):
        name = Path(self.path).name or "shot.png"
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode()
        if body.startswith("data:"):
            body = body.split(",", 1)[1]
        OUT.mkdir(exist_ok=True)
        (OUT / name).write_bytes(base64.b64decode(body))
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
