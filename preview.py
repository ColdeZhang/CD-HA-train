"""Preview the same static includes as GitHub Pages without installing Ruby."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent


def render():
    template = (ROOT / 'index.html').read_text(encoding='utf-8').split('---\n', 2)[-1]
    return re.sub(r'{% include_relative ([\w./-]+) %}',
                  lambda m: (ROOT / m[1]).read_text(encoding='utf-8'), template)


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ('/', '/index.html'):
            self.send_error(404)
            return
        body = render().encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8000), Preview).serve_forever()
