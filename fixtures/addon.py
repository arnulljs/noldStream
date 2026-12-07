"""Loopback-only Stremio addon fixture for CORS and direct playback checks."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import time
from urllib.parse import parse_qs, unquote, urlsplit


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path)
        if path.path == "/fixture-redirect":
            self.send_response(302)
            self.send_header("Location", "/fixture-video")
            self.end_headers()
            return
        if path.path == "/fixture-video":
            media_file = Path(__file__).resolve().parents[1] / "public" / "media" / "wide.mp4"
            with media_file.open("rb") as source:
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(media_file.stat().st_size))
                self.end_headers()
                shutil.copyfileobj(source, self.wfile)
            return
        if path.path == "/meta/series/tt0000102.json" and not path.query:
            self.send_json(200, self.cross_id_metadata())
            return
        profile, _, suffix = path.path.lstrip("/").partition("/")
        route = "/configured/" + suffix
        if profile not in {"configured", "second", "broken", "slow", "no-cors", "stream-only", "torrent-only",
                           "tmdb-compat", "tmdb-slow", "imdb-only", "bad-media", "media-variants", "malformed",
                           "large-catalog", "movie-library"}:
            self.send_error(404)
            return
        if parse_qs(path.query).get("fixture") != ["1"]:
            self.send_error(403)
            return
        status = 200
        media = self.server.media + "/media/wide.mp4"
        name = "CORS Test Film"
        item = {"type": "movie", "id": "fixture:film", "name": name}
        if route == "/configured/manifest.json":
            value = {"id": f"local.noldStream.{profile}", "version": "1.0.0",
                     "name": "noldStream Test Addon" if profile == "configured" else f"{profile.title()} Fixture",
                     "resources": ["catalog", "meta",
                                   {"name": "stream", "types": ["movie", "series"], "idPrefixes": ["fixture:"]}],
                     "types": ["movie", "series"],
                     "catalogs": [{"type": "movie", "id": "test titles", "name": "Test Titles",
                                   "extra": [{"name": "search"}, {"name": "skip"}]},
                                  {"type": "series", "id": "shows", "name": "Test Series"}]}
            if profile == "stream-only":
                value["resources"] = [value["resources"][-1]]
                value["catalogs"] = []
            if profile in {"tmdb-compat", "tmdb-slow"}:
                value.update(id="tmdb-addon", idPrefixes=["tmdb:"], resources=["meta"], catalogs=[])
            if profile == "imdb-only":
                value.update(id="fixture.imdb-only", idPrefixes=["tt"], resources=["meta"], catalogs=[])
            if profile == "large-catalog":
                value["catalogs"] = [
                    {"type": "series", "id": "complete", "name": "Complete series"},
                    {"type": "movie", "id": "paged", "name": "Paged films", "extra": [{"name": "skip"}]},
                ]
            if profile == "movie-library":
                value["catalogs"] = [
                    {"type": "movie", "id": "library", "name": "Film library",
                     "extra": [{"name": "skip"}, {"name": "genre", "options": ["Action", "Comedy", "Drama"]}]},
                    {"type": "series", "id": "series-library", "name": "Series library",
                     "extra": [{"name": "skip"}, {"name": "genre", "options": ["Drama", "Comedy"]}]},
                ]
        elif profile == "movie-library" and route.startswith("/configured/catalog/movie/library"):
            args = parse_qs(route.removeprefix("/configured/catalog/movie/library").removesuffix(".json").lstrip("/"))
            offset = int(args.get("skip", [0])[0])
            genre = args.get("genre", [""])[0]
            movies = [{"id": f"fixture:library-{i}", "name": f"Library Film {i}",
                       "genres": ["Action" if i % 2 == 0 else "Comedy"], "description": "Fixture synopsis"}
                      for i in range(160)]
            if genre == "Drama":
                movies = [{"id": "fixture:remote-drama", "name": "Remote Drama"}]
            elif genre:
                movies = [movie for movie in movies if genre in movie["genres"]]
            value = {"metas": movies[offset:offset + 40]}
        elif profile == "movie-library" and route.startswith("/configured/catalog/series/series-library"):
            args = parse_qs(route.removeprefix("/configured/catalog/series/series-library").removesuffix(".json").lstrip("/"))
            offset = int(args.get("skip", [0])[0])
            genre = args.get("genre", [""])[0]
            shows = [{"id": f"fixture:library-show-{i}", "name": f"Library Series {i}",
                      "genres": ["Drama" if i % 2 == 0 else "Comedy"]} for i in range(160)]
            if genre:
                shows = [show for show in shows if genre in show["genres"]]
            value = {"metas": shows[offset:offset + 40]}
        elif profile == "large-catalog" and route == "/configured/catalog/series/complete.json":
            value = {"metas": [{"id": f"fixture:show-{i}", "name": f"Series {i}"} for i in range(60)]}
        elif profile == "large-catalog" and route.startswith("/configured/catalog/movie/paged"):
            time.sleep(1)
            offset = 0
            tail = route.removeprefix("/configured/catalog/movie/paged").removesuffix(".json")
            if tail.startswith("/skip="):
                offset = int(tail.removeprefix("/skip="))
            value = {"metas": [{"id": f"fixture:movie-{i}", "name": f"Film {i}"}
                               for i in range(offset, min(offset + 17, 46))]}
        elif route.startswith("/configured/catalog/movie/test%20titles"):
            extras = route.removeprefix("/configured/catalog/movie/test%20titles").removesuffix(".json")
            args = parse_qs(extras.lstrip("/"))
            search = args.get("search", [""])[0].lower()
            value = {"metas": [item] if search in name.lower() and int(args.get("skip", [0])[0]) == 0 else []}
            if profile == "second" and search == "test film":
                value["metas"].append({**item, "id": "fixture:second", "name": "Second Test Film"})
            if profile == "broken":
                status, value = 503, {"error": "Synthetic provider failure"}
            if profile == "slow" and search == "test film":
                time.sleep(11)
        elif unquote(route) == "/configured/meta/movie/fixture:film.json":
            value = {"meta": {**item, "description": "A synthetic movie from a separate origin."}}
        elif route == "/configured/catalog/series/shows.json":
            value = {"metas": [{"type": "series", "id": "fixture:series", "name": "Beacon Station"},
                               {"type": "series", "id": "tt0000102", "name": "Cross-ID Series"},
                               {"type": "series", "id": "tmdb:103", "imdb_id": "tt0000103",
                                "name": "Series With Explicit IMDb Alias"}]}
        elif route == "/configured/meta/series/tt0000103.json" and profile == "imdb-only":
            value = {"meta": {"type": "series", "id": "tt0000103", "name": "Series With Explicit IMDb Alias",
                              "videos": [{"id": "tt0000103:1:1", "title": "Episode From Independent Host",
                                          "season": 1, "episode": 1}]}}
        elif route == "/configured/meta/series/tt0000102.json" and profile in {"tmdb-compat", "tmdb-slow"}:
            if profile == "tmdb-slow":
                time.sleep(12)
            value = self.cross_id_metadata()
        elif unquote(route) == "/configured/meta/series/fixture:series.json":
            value = {"meta": {"type": "series", "id": "fixture:series", "name": "Beacon Station"}}
            if profile == "second":
                value["meta"]["videos"] = [
                    {"id": "fixture:opaque-entry", "title": "The Lantern", "season": 1, "episode": 2,
                     "overview": "A signal appears offshore."},
                    {"id": "fixture:other-entry", "title": "A New Watch", "season": 2, "episode": 1},
                ]
        elif unquote(route) == "/configured/stream/series/fixture:opaque-entry.json":
            value = {"streams": [{"name": "Episode MP4", "url": media}]}
        elif unquote(route) == "/configured/stream/movie/fixture:film.json":
            value = {"streams": [{"name": "Direct 720p", "url": media},
                                 {"name": "Unsupported torrent", "infoHash": "fixture"}]}
            if profile == "bad-media":
                value["streams"].insert(0, {"name": "Invalid video 1080p",
                                            "url": self.server.media + "/compatibility.json"})
            if profile == "malformed":
                value = {"streams": "invalid"}
            if profile == "media-variants":
                base = f"http://127.0.0.1:{self.server.server_port}"
                value["streams"].extend([
                    {"name": "Extensionless fixture", "url": base + "/fixture-video"},
                    {"name": "Redirect fixture", "url": base + "/fixture-redirect",
                     "behaviorHints": {"notWebReady": True}},
                    {"name": "HEVC fixture", "url": self.server.media + "/media/hevc.mp4"},
                    {"name": "HLS fixture", "url": self.server.media + "/media/fixture.m3u8"},
                    {"name": "External fixture", "externalUrl": "https://example.invalid/"},
                    {"name": "Magnet fixture", "url": "magnet:?xt=urn:btih:fixture"},
                    {"name": "Header-dependent fixture", "url": base + "/fixture-video",
                     "behaviorHints": {"proxyHeaders": {"request": {"Authorization": "secret-test-value"}}}},
                ])
            if profile == "torrent-only":
                value = {"streams": [{"name": "Torrent 1080p", "infoHash": f"fixture-{index}"}
                                     for index in range(15)]}
            if profile == "broken":
                status, value = 503, {"error": "Synthetic stream provider failure"}
            if profile == "slow":
                time.sleep(11)
        else:
            self.send_error(404)
            return
        self.send_json(status, value, cors=profile != "no-cors" or not route.startswith("/configured/stream/"))

    @staticmethod
    def cross_id_metadata():
        return {"meta": {"type": "series", "id": "tmdb:102", "imdb_id": "tt0000102", "name": "Cross-ID Series",
                         "videos": [{"id": "tt0000102:1:1", "title": "Episode from Canonical Metadata",
                                     "season": 1, "episode": 1}]}}

    def send_json(self, status, value, cors=True):
        body = json.dumps(value).encode()
        self.send_response(status)
        if cors:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media-origin", required=True)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Fixture) as server:
        server.media = args.media_origin.rstrip("/")
        print(f"Addon fixture: http://127.0.0.1:{server.server_port}/configured/manifest.json?fixture=1",
              flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
