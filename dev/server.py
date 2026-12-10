"""Development-only static server, byte ranges and bounded diagnostic capture."""
import argparse
from collections import OrderedDict, deque
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
import mimetypes
import secrets
from pathlib import Path
import re
import threading
import time
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
EVENTS = deque(maxlen=1000)
CLIENTS = OrderedDict()
TRANSFERS = {}
LOCK = threading.Lock()


def byte_range(value, size):
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", value)
    if not match or not any(match.groups()) or not size:
        raise ValueError("Invalid range")
    start, end = match.groups()
    if not start:
        start, end = max(0, size - int(end)), size - 1
    else:
        start, end = int(start), min(int(end) if end else size - 1, size - 1)
    if start > end:
        raise ValueError("Unsatisfiable range")
    return start, end


def version():
    digest = hashlib.sha256()
    for item in sorted(PUBLIC.rglob("*")):
        if item.suffix in {".html", ".css", ".js", ".json"} and item.is_file():
            digest.update(item.relative_to(PUBLIC).as_posix().encode())
            digest.update(item.read_bytes())
    return digest.hexdigest()[:12]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass

    def setup(self):
        self.request.settimeout(5)
        super().setup()

    def host_allowed(self):
        host = self.headers.get("Host", "")
        try:
            name = urlsplit("http://" + host).hostname
            if name == "localhost":
                return True
            address = ipaddress.ip_address(name or "")
            return address.is_loopback or address.is_private or address.is_link_local
        except ValueError:
            return False

    def headers_for(self, status, kind, size, extra=()):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in extra:
            self.send_header(key, value)
        self.end_headers()

    def reply(self, status, value):
        body = json.dumps(value, allow_nan=False).encode("utf-8")
        self.headers_for(status, "application/json", len(body))
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.host_allowed():
            return self.reply(403, {"error": "Invalid host"})
        path = unquote(urlsplit(self.path).path)
        if path in {"/health", "/api/dev/version"}:
            return self.reply(200, {"build": version()})
        if path in {"/dashboard", "/api/dev/sessions"}:
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                return self.reply(403, {"error": "Dashboard is loopback only"})
            if path == "/api/dev/sessions":
                with LOCK:
                    snapshot = list(EVENTS)
                return self.reply(200, snapshot)
            return self.serve_file(ROOT / "dev" / "dashboard.html")
        try:
            candidate = (PUBLIC / (path.lstrip("/") or "index.html")).resolve()
            if not candidate.is_relative_to(PUBLIC.resolve()) or not candidate.is_file():
                return self.reply(404, {"error": "File unavailable"})
        except (ValueError, OSError, RuntimeError):
            return self.reply(404, {"error": "File unavailable"})
        return self.serve_file(candidate)

    def serve_file(self, path):
        kind = {".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t",
                ".vtt": "text/vtt", ".js": "text/javascript"}.get(
                    path.suffix, mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        try:
            stream = path.open("rb")
        except OSError:
            return self.reply(404, {"error": "File unavailable"})
        with stream:
            size = stream.seek(0, 2)
            start, end = 0, size - 1
            status = 200
            extra = [("Accept-Ranges", "bytes")]
            if "Range" in self.headers:
                try:
                    start, end = byte_range(self.headers["Range"], size)
                except ValueError:
                    self.headers_for(416, kind, 0, [("Content-Range", f"bytes */{size}")])
                    return
                status = 206
                extra.append(("Content-Range", f"bytes {start}-{end}/{size}"))
            remaining = end - start + 1
            self.headers_for(status, kind, remaining, extra)
            if self.command == "HEAD":
                return
            stream.seek(start)
            while remaining:
                block = stream.read(min(remaining, 65536))
                if not block:
                    break
                self.wfile.write(block)
                remaining -= len(block)

    def do_POST(self):
        if urlsplit(self.path).path == "/.netlify/functions/addon-transfer":
            return self.transfer_addons()
        if self.path != "/api/dev/events":
            return self.reply(404, {"error": "Unknown endpoint"})
        expected = "http://" + self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        # Older browsers can omit Origin. JSON still requires a cross-origin preflight.
        if (not self.host_allowed() or origin not in {None, expected}
                or self.headers.get_content_type() != "application/json"):
            return self.reply(403, {"error": "Invalid request origin or type"})
        now = time.monotonic()
        with LOCK:
            address = self.client_address[0]
            recent = CLIENTS.pop(address, deque(maxlen=60))
            while recent and now - recent[0] >= 60:
                recent.popleft()
            allowed = len(recent) < 60
            if allowed:
                recent.append(now)
            CLIENTS[address] = recent
            if len(CLIENTS) > 128:
                CLIENTS.popitem(last=False)
        if not allowed:
            return self.reply(429, {"error": "Rate limited"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 65536:
                raise ValueError()
            data = json.loads(self.rfile.read(size))
            session, events = data["session"], data["events"]
            if not re.fullmatch(r"[0-9]{1,20}-[0-9]{1,20}", session):
                raise ValueError()
            if not isinstance(events, list) or not 0 < len(events) <= 80:
                raise ValueError()
            records = []
            for event in events:
                if not isinstance(event, dict) or len(json.dumps(event)) > 1500:
                    raise ValueError()
                json.dumps(event, allow_nan=False)
                records.append({"session": session, "received": int(time.time()), "event": event})
        except (ValueError, TypeError, KeyError, RecursionError, TimeoutError):
            return self.reply(400, {"error": "Invalid telemetry batch"})
        with LOCK:
            EVENTS.extend(records)
        return self.reply(200, {"accepted": len(records)})

    def transfer_addons(self):
        expected = "http://" + self.headers.get("Host", "")
        now = time.time()
        if (not self.host_allowed() or self.headers.get("Origin") not in {None, expected}
                or self.headers.get_content_type() != "application/json"):
            return self.reply(403, {"error": "Invalid transfer origin"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 65536:
                raise ValueError()
            data = json.loads(self.rfile.read(size))
            action, key = data.get("action"), data.get("id")
            if action == "create-local":
                records = data.get("records")
                if (not ipaddress.ip_address(self.client_address[0]).is_private
                        or not isinstance(records, list) or len(records) > 100
                        or len(json.dumps(records).encode("utf-8")) > 30000):
                    raise ValueError()
                code = secrets.token_hex(10)
                transfer_id = hashlib.sha256(code.encode("ascii")).hexdigest()
                with LOCK:
                    TRANSFERS[transfer_id] = {"records": records, "expires": now + 300}
                return self.reply(201, {"code": "-".join(code[i:i + 4] for i in range(0, 20, 4))})
            if action == "consume-local":
                code = data.get("code", "")
                if (not ipaddress.ip_address(self.client_address[0]).is_private
                        or not isinstance(code, str) or not re.fullmatch(r"[a-z0-9]{20}", code)):
                    raise ValueError()
                transfer_id = hashlib.sha256(code.encode("ascii")).hexdigest()
                with LOCK:
                    record = TRANSFERS.pop(transfer_id, None)
                if not record or record["expires"] <= now or "records" not in record:
                    return self.reply(404, {"error": "Transfer expired, missing, or already used"})
                return self.reply(200, {"records": record["records"]})
            if not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{64}", key):
                raise ValueError()
        except (ValueError, TypeError, KeyError, RecursionError, TimeoutError):
            return self.reply(400, {"error": "Invalid transfer request"})
        with LOCK:
            for transfer_id, record in list(TRANSFERS.items()):
                if record["expires"] <= now:
                    del TRANSFERS[transfer_id]
            if action == "create":
                iv, encrypted = data.get("iv"), data.get("data")
                if (not isinstance(iv, str) or not re.fullmatch(r"[a-f0-9]{24}", iv)
                        or not isinstance(encrypted, str)
                        or not re.fullmatch(r"(?:[a-f0-9]{2}){16,}", encrypted)):
                    return self.reply(400, {"error": "Invalid encrypted transfer"})
                if key in TRANSFERS:
                    return self.reply(409, {})
                TRANSFERS[key] = {"iv": iv, "data": encrypted, "expires": now + 300}
                return self.reply(201, {})
            if action != "consume":
                return self.reply(400, {"error": "Invalid transfer action"})
            record = TRANSFERS.pop(key, None)
        if not record:
            return self.reply(404, {"error": "Transfer expired, missing, or already used"})
        return self.reply(200, {"iv": record["iv"], "data": record["data"]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Handler) as server:
        print(f"noldStream dev: http://{args.host}:{server.server_port}/?mode=desktop", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
