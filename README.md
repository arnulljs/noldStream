# noldStream

noldStream is an independent Stremio-addon-compatible client for legacy VIDAA TVs. The app ships as static HTML, CSS, and ES5 JavaScript. It uses native video and talks directly to compatible, user-configured HTTP(S) addons. The development server provides local test media, hot reload, and a diagnostics dashboard.

[StremioK](https://github.com/Kepler75/StremioK) serves as a visual and feature reference. noldStream uses its own HTML, CSS, JavaScript, and HTML5 playback. See [the reference decision](docs/UPSTREAM.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

## Run locally

Python 3.10+ and FFmpeg are used for development. Node 22+ is used for the parser gate and desktop browser tests.

```sh
python fixtures/generate.py
python dev/server.py --host 127.0.0.1 --port 8765
```

Open [the desktop app](http://127.0.0.1:8765/?mode=desktop) or [diagnostics](http://127.0.0.1:8765/dashboard). Use arrows, Enter, and Esc, with Tab available for form fields. Select **View details**, **Choose source**, then **Play** to open the synthetic widescreen clip. Settings contains graphics and preferred stream resolution.

### Stream from an addon

Open **Addons**, enter an authorized manifest URL, and select **Add manifest**. Pick a title from Home, the addon catalog, or Search. Choose **Choose source** (or pick an episode) and select a **Play** source. Compatible streams use the browser's native player. The addon JSON endpoint needs CORS and the media origin must support playback in your browser. Torrent sources, external player links, protected streams, and links that require custom media request headers are unsupported.

For cross-origin addon development, start the fixture in another terminal.

```sh
python fixtures/addon.py --media-origin http://127.0.0.1:8765
```

Paste the printed manifest URL into **Addons**, select **Add manifest**, and open **Test Titles**. Use **Search** to search across installed addons that advertise catalog search. The manifest URL is stored locally if you install it. Use authorized sources and treat private manifest URLs as credentials.

For LAN development, explicitly bind `--host 0.0.0.0` and use the PC’s current LAN address with `?mode=tv`. Keep the port restricted to the LAN. The dashboard is available through the loopback address.

## Verify

```sh
npm ci
npm run check
node tests/addons.cjs
python -m unittest discover -s tests
npm run test:browser
```

The browser suite starts its own ephemeral servers and needs generated fixtures. It defaults to Edge on Windows and Chromium elsewhere. Set `BROWSER_BIN` or `PYTHON_BIN` if the executables differ. On managed Windows, headless Edge may need OS permission to start its renderer.

For a static-only check, stop the noldStream development server and run `python -m http.server 8765 --directory public`. Open the app without a mode query for the production home, or add `?demo=1` for the offline catalog when generated media is present. For a deployed preview, publish the static `public/` shell, excluding generated `public/media/` fixtures. The standalone `compatibility.html` page can exercise host HTTPS, storage, JSON/CORS, and direct playback with authorized test URLs.

See [current status](docs/STATUS.md) and [device evidence](docs/DEVICE_PROFILE.md).
