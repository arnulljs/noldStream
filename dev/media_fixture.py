"""Serve synthetic media from a second development origin."""
import argparse
from collections import deque
from http.server import ThreadingHTTPServer
import re
import threading
import time
from urllib.parse import urlsplit

from server import Handler, PUBLIC

CASES = {
    "mp4": "wide.mp4", "mp4-no-cors": "wide.mp4", "ts": "transport-probe.ts",
    "ts-no-cors": "transport-probe.ts", "hidden-range": "transport-probe.ts",
    "preflight": "transport-probe.ts", "redirect": "transport-probe.ts",
    "blocked-redirect": "transport-probe.ts", "expired": "transport-probe.ts",
    "wrong-mime": "transport-probe.ts", "ignored-range": "transport-probe.ts",
    "invalid": "transport-probe.ts", "oversize": "transport-probe.ts",
    "slow": "transport-probe.ts", "hls": "transport-probe.m3u8", "signed": "transport-probe.ts",
}
OBSERVATIONS = deque(maxlen=100)
LOCK = threading.Lock()


class Fixture(Handler):
    def headers_for(self, status, kind, size, extra=()):
        if self.case in CASES or self.case == "hls-segment":
            cors = self.case not in {"mp4-no-cors", "ts-no-cors"}
            if cors:
                extra = list(extra) + [
                    ("Access-Control-Allow-Origin", "*"),
                    ("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS"),
                    ("Access-Control-Allow-Headers", "Range"),
                ]
                if self.case != "hidden-range":
                    extra.append(("Access-Control-Expose-Headers", "Content-Range"))
            if self.case == "wrong-mime":
                kind = "text/plain"
            with LOCK:
                OBSERVATIONS.append({
                    "case": self.case, "method": self.command, "status": status,
                    "range": bool(self.headers.get("Range")),
                    "preflightRange": "range" in self.headers.get("Access-Control-Request-Headers", "").lower(),
                    "origin": bool(self.headers.get("Origin")),
                    "cors": cors,
                })
        super().headers_for(status, kind, size, extra)

    def do_OPTIONS(self):
        self.case = urlsplit(self.path).path.strip("/")
        self.headers_for(403 if self.case == "preflight" else 204, "text/plain", 0)

    def do_GET(self):
        self.case = urlsplit(self.path).path.strip("/")
        if self.case == "observations":
            with LOCK:
                return self.reply(200, list(OBSERVATIONS))
        if re.fullmatch(r"transport-probe[0-9]+\.ts", self.case):
            path = PUBLIC / "media" / self.case
            self.case = "hls-segment"
            return self.serve_file(path)
        if self.case not in CASES:
            return self.reply(404, {"error": "Unknown fixture"})
        if self.case in {"redirect", "blocked-redirect"}:
            destination = "/ts" if self.case == "redirect" else "/ts-no-cors"
            if "?" in self.path:
                destination += "?" + self.path.split("?", 1)[1]
            return self.headers_for(302, "text/plain", 0, [("Location", destination)])
        if self.case == "expired":
            return self.reply(410, {"error": "Fixture link expired"})
        if self.case == "signed" and urlsplit(self.path).query != "key=fixture%2Bproof&keep=two":
            return self.reply(403, {"error": "Fixture query changed"})
        if self.case == "slow":
            time.sleep(5)
        if self.case in {"invalid", "oversize"}:
            size = 1024 * 1024 if self.case == "oversize" else 564
            self.headers_for(206, "text/html", size, [("Content-Range", f"bytes 0-{size - 1}/{size}")])
            if self.command != "HEAD":
                self.wfile.write(b"x" * size)
            return
        if self.case == "ignored-range" and "Range" in self.headers:
            del self.headers["Range"]
        return self.serve_file(PUBLIC / "media" / CASES[self.case])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Fixture) as server:
        print(f"Media fixture: http://{args.host}:{server.server_port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
