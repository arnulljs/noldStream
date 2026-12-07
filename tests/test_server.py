import concurrent.futures
import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from dev.server import Handler, ThreadingHTTPServer, byte_range


class DevServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.worker.join()

    def get(self, path, **options):
        return urlopen(Request(self.base + path, **options), timeout=3)

    def test_range_parser(self):
        self.assertEqual(byte_range("bytes=2-100", 10), (2, 9))
        self.assertEqual(byte_range("bytes=-3", 10), (7, 9))
        self.assertEqual(byte_range("bytes=2-", 10), (2, 9))
        for value in ("bytes=-0", "bytes=10-", "bytes=9-2", "bytes=0-2,4-5", "bytes=-"):
            with self.assertRaises(ValueError):
                byte_range(value, 10)

    def test_http_ranges(self):
        with self.get("/index.html") as response:
            full = response.read()
            self.assertEqual(response.headers["Accept-Ranges"], "bytes")
        with self.get("/index.html", method="HEAD") as response:
            self.assertEqual(int(response.headers["Content-Length"]), len(full))
            self.assertEqual(response.read(), b"")
        with self.get("/index.html", headers={"Range": "bytes=-12"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.read(), full[-12:])
        with self.assertRaises(HTTPError) as failure:
            self.get("/index.html", headers={"Range": "bytes=999999-"})
        self.assertEqual(failure.exception.code, 416)
        self.assertEqual(failure.exception.headers["Content-Range"], f"bytes */{len(full)}")

    def test_path_scope_and_parallel_health(self):
        for path in ("/missing", "/%2e%2e/README.md", "/css/"):
            with self.assertRaises(HTTPError) as failure:
                self.get(path)
            self.assertEqual(failure.exception.code, 404)

        def health(_):
            with self.get("/health") as response:
                return json.load(response)["build"]

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            builds = list(pool.map(health, range(8)))
        self.assertEqual(len(set(builds)), 1)

    def test_telemetry(self):
        path = "/api/dev/events"
        body = json.dumps({"session": "123-456", "events": [{"kind": "heartbeat", "data": {}}]}).encode()
        with self.get(path, data=body, headers={"Content-Type": "application/json"}) as response:
            self.assertEqual(json.load(response), {"accepted": 1})
        with self.get("/api/dev/sessions") as response:
            self.assertEqual(json.load(response)[-1]["session"], "123-456")
        for data, origin, status in [(b"{", self.base, 400), (body, "https://example.invalid", 403)]:
            with self.assertRaises(HTTPError) as failure:
                self.get(path, data=data, headers={"Content-Type": "application/json", "Origin": origin})
            self.assertEqual(failure.exception.code, status)
