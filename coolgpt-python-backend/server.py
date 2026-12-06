import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

def normalize(text: str, max_chars: int):
    normalized = " ".join(text.split())
    words = normalized.split() if normalized else []
    chunks = []
    current = ""
    for word in words:
        candidate = word if not current else current + " " + word
        if current and len(candidate) > max_chars:
            chunks.append(current)
            current = word
        else:
            current = candidate
    if current:
        chunks.append(current)
    return {
        "text": normalized,
        "characters": len(normalized),
        "words": len(words),
        "chunks": chunks
    }

class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"ok")
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/v1/process":
            return self.send_json(404, {"error": "not found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 102400:
                return self.send_json(413, {"error": "body must be between 1 and 102400 bytes"})
            data = json.loads(self.rfile.read(length))
            text = data.get("text")
            if not isinstance(text, str) or not text.strip():
                return self.send_json(400, {"error": "text must not be empty"})
            limit = max(100, min(4000, int(data.get("max_chars", 1800))))
            return self.send_json(200, normalize(text, limit))
        except (ValueError, TypeError, json.JSONDecodeError):
            return self.send_json(400, {"error": "invalid request"})

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args), flush=True)

port = int(os.environ.get("PORT", "8080"))
server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
print(f"COOLGPT Python backend listening on {port}", flush=True)
server.serve_forever()
