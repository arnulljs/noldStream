# noldStream status

## Transfer from installed TV app to browser

User reports the older generic decrypt error. Its exact failure stage on VIDAA is unknown. Transfer direction is determined by which client generates the code. Updated receiver crypto preflight before single-use redemption, separated payload and key errors, and removed PC-specific instructions. Node Web Crypto with a mock transfer service passed an encrypted round trip and a failing receiver preflight with zero consume requests. ES5 and addon contract checks passed. Local change only while Netlify allowance is exhausted. The static LAN test server does not implement transfer functions.

## Local browser MP4 freeze

The owner observed a browser lock after pressing Play five-second MP4 at the local standalone page. The served fixture on disk has the same SHA-256 as the v0.1 sample. Port 8765 returned HTTP 200 without Content-Range for bytes=0-31. The historical v0.1 handler also used SimpleHTTPRequestHandler, so this difference alone cannot explain the lock. Reinstated the original v0.2 page, JavaScript, and measured 720p file on laptop port 8768. Its range check returned 206 with bytes 0-31/8714599. The original report recorded this 720p clip ending. The current TV result is pending. No Netlify changes.

## MSE startup freeze on the test clip

The physical TV persisted Test clip (MSE) — opening MediaSource. Playlist parsing completed. The previous checkpoint covered several operations through the first SourceBuffer append. Added individual stage labels and a standalone page with a static video element, native controls and no application navigation handler. Its MP4 is the exact v0.1 fixture that ended on the TV over the LAN. The selected same-origin HLS URL can also be opened from this page via a single-use sessionStorage handoff. ES5, range and addon checks and local fixture decoding passed. HTTPS MP4 playback in the installed tile is pending.

## Test clip locked after play returned

Owner saw Opening test clip and last persisted stage play returned. No subsequent event was recorded. Test player now reads its VOD playlist via XHR and feeds range-fetched TS segments through the optional mux.js module into MSE. The same route is selectable as Play HLS compatibility mode for same-origin relayed VOD. Supports unencrypted, continuous H.264/AAC TS with exposed byte ranges and segments up to 8 MiB. Master playlists, discontinuities and encryption are excluded. ES5, addon and media-range checks passed. The bundled muxer produced three combined fragments from the fixture, decoded by FFmpeg. Physical MSE playback and native decoder responsiveness remain unverified.

## HLS startup on the physical TV

The six-second hosted test clip froze. Its last persisted stage was “Test clip — calling load”. The next checkpoint before play was absent. Both the fixture and relayed HLS now assign src and call play directly from the button. Inline HLS teardown pauses, clears src and detaches the element without calling load. Device playback after this change is pending.

## HLS player isolation

The owner reports the app locks after pressing Play as HLS. That action now uses an inline 640×360 native video with controls and explicit src/load/play, without the cinema overlay, dynamic fitting or progress polling. The same path can play a generated six-second H.264/AAC HLS clip at optional/hls-check/sample.m3u8. Last HLS step is kept locally as a stage label without a URL. A recorded stage after restart is evidence of the last write, not proof that the next operation caused a freeze. Local FFmpeg decode, npm run check and node tests/addons.cjs passed. Native controls, actual source playback and persistence through a TV freeze remain pending.

## Freeze before reaching HLS controls

Owner observed the whole TV app locking up on automatic native playback. The relayed source now opens a plain button menu before creating a video element. Play as HLS receives focus. Selecting a mode opens its video from the button, and Retry retains that mode. The ES5 and addon checks passed. A Node VM simulation verified initial focus, Back, and zero video creation or timers on menu entry. Native playback after explicit selection remains unverified.

## Native HLS retry on the TV

TV reaches Opening video. A full production segment returned HTTP 200, 852204 bytes and TS sync bytes at offsets 0 and 188. The player now offers Play as HLS for same-origin media relay URLs. This invokes play from the button and uses a .m3u8 path like the physical probe. Device playback with this change remains pending. Production files are public/js/player.js, public/index.html and netlify.toml.

## VIDAA player appears frozen after selection

The owner confirms sources now load. Updated public/js/player.js to yield before opening the native stream, avoid a redundant load after assigning src, retain the startup deadline through early pause events, and expose Retry after 20 seconds without playback progress. Versioned the script in public/index.html. npm run check and node tests/addons.cjs passed. Three simulated media event sequences verified early exit, pause during startup and a stalled playback clock. Actual first frame and sustained playback on VIDAA remain unverified.

## 2026-12-07 — NoTorrent playback relay

Implemented and deployed two restricted Cloudflare Workers plus a Netlify same-origin function to handle the observed legacy VIDAA trust/CORS failure. The app now sends NoTorrent JSON requests to `noldstream.netlify.app`; Netlify calls the addon Worker server-to-server, then rewrites stream and HLS child URLs to its own origin. Netlify calls the media Worker server-to-server for each playlist/segment. The media Worker fetches only NoTorrent redirects and the verified `*.dramasfree.com` media host, forwards byte ranges, streams media, and rewrites HLS child URLs. Thus the TV does not navigate to `addon.notorrent2.workers.dev`, any CDN URL, or either `workers.dev` hostname. Other addons and direct playback are unchanged. No certificate checks are disabled and no signed URL is logged.

Live verification: the configured series resource returned 200 with 16 streams. The production Netlify function returned a stream URL at the Netlify origin, a valid rewritten `#EXTM3U` playlist, and a bounded TS segment request returned HTTP 206, `video/mp2t`, `Content-Range: bytes 0-1023/852204`, and exactly 1,024 bytes. The production Netlify site is deploy `6b1671da80b3af461b7f4e0f`; production `index.html` and `js/addons.js` returned HTTP 200 and the deployed client contains the same-origin route. This verifies app-facing provider resolution and segment transport from a live production probe, not native TV HLS playback.

`npm run check`, `node tests/addons.cjs`, `node --check` for both Workers, and `git diff --check` passed. `npm run test:browser` could not run: this environment has no `chromium` executable (`spawn chromium ENOENT`). Netlify's current streaming-function limit is 60 seconds and 20 MB per response; media bodies are streamed, and this NoTorrent route responds as separate HLS playlist/segment requests. Larger single responses or long-running non-HLS sources may be rejected by that platform limit. The television was unavailable during this change, so native HLS playback remains unverified. Cloudflare Worker sources/configuration are in `cloudflare/` and `wrangler.*.json`; unknown CDN hosts intentionally fail closed.


## NoTorrent VIDAA certificate failure and relay block

The owner reports the TV names `addon.notorrent2.workers.dev` as an untrusted certificate. Deployed `6b166b2808047fdd0ec2287e` forwards User-Agent, Origin and Referer through Netlify and removes the direct retry so the TV no longer opens the untrusted hostname after a relay refusal. The exact episode relay request still returns HTTP 403 when sent with the recorded TV User-Agent and Netlify Origin and Referer. The same request direct from the laptop returns 200 with 16 streams and wildcard CORS. Therefore this managed Netlify route cannot currently resolve the host trust error because NoTorrent refuses its upstream request. No TLS verification was bypassed.

Commands passed: `npm run check`, `node tests/addons.cjs`, and `git diff --check`. The TV should now report relay HTTP 403 without opening the certificate-error page. No playable TV source is confirmed. A resolver with an upstream NoTorrent-supported host or a provider fix for its TLS certificate is needed.

## NoTorrent source lookup on installed VIDAA

Owner reports episodes are visible on the TV and the source request reports a network or CORS failure. From the laptop, the exact percent-encoded How I Met Your Mother S1E1 request with the recorded VIDAA browser identifier and Netlify Origin returned 200, wildcard CORS, and 16 stream records. The same resource through the deployed relay returned 403. No media URLs were opened or logged. Direct HTTPS to MetaHub previously showed a certificate error on TV. Direct NoTorrent TLS on the TV remains unconfirmed.

Updated `public/js/addons.js` so the retry creates a fresh XHR and keeps both errors. `public/js/app.js` offers a public manifest connection check on a failed NoTorrent lookup. `tests/addons.cjs` verifies the fallback preserves the full episode identifier, recovers from a 403 when the direct lookup succeeds, and reports both errors on direct status zero. Ran `npm run check` (122,761 bytes), `node tests/addons.cjs`, and deployed using `npx --yes netlify-cli deploy --prod --no-build --dir <staged-public> --functions netlify/functions`. Production deploy `6b166a49cc6b6877aa7f0c91`. Next physical observation is the result of the connection check button.

## Netlify provider relay for legacy TLS

Changed `public/js/addons.js`, `public/js/app.js`, and `netlify/functions/provider-relay.mjs`. The hosted UI routes supported public MetaHub artwork and public NoTorrent JSON paths through the Netlify origin. The relay has fixed upstream hosts, bounded responses, a deadline, and blocks redirects. Configured manifest queries, other providers, and playback remain direct.

`npm run check` and `node tests/addons.cjs` passed. Published the staged static shell and functions using `npx --yes netlify-cli deploy --prod --no-build --dir <staged-public> --functions netlify/functions` as deploy `6b16677b1a523458ed9f3e07`. The MetaHub poster and public NoTorrent manifest returned HTTP 200 via the relay. NoTorrent returned HTTP 403 directly for the sampled source lookups, and the updated relay preserves the upstream status. The media redirect path rejects relay requests. TV artwork rendering and playback remain unverified. Next, reopen the TV tile and compare artwork and provider status. Confirm the failing final media hostname with an authorized source before designing a playback route.


The public NoTorrent probe reported “User-Agent no permitido.” Deploy `6b16682357f2eba795c22be3` forwards the genuine browser User-Agent for addon JSON. Two live source probes, using a diagnostic identifier and a desktop browser identifier, both returned HTTP 403. No successful source lookup through the relay has been verified. FMovies is outside the allowlist and its hostname is still needed.

## Addon transfer between devices

The Addons page can generate and redeem a five-minute code. The browser encrypts installed addon records with AES-GCM before upload. The Netlify function stores ciphertext and uses a conditional write so only one redemption succeeds. A scheduled function cleans up expired ciphertext. Import validates manifests, skips duplicates, and uses the existing local addon store. Both devices must open the same Netlify deployment with HTTPS and Web Crypto support. Addon lists on older origins stay in those browsers' local storage.

Changed `public/index.html`, `public/js/{addon-transfer,addons,app}.js`, `netlify.toml`, both `netlify/functions/` modules, and the npm dependency files. Deployed the static client and both functions to `https://noldstream.netlify.app/` (deploy `6b1660ee96c99767e53c61ff`) using `npx --yes netlify-cli deploy --prod --no-build --dir <staged-public> --functions netlify/functions`. The staged directory excluded local media.

`npm run check` passed (121,007-byte ES5 shell) and `node tests/addons.cjs` passed. Ran the published JS in Node with Web Crypto and an XHR adapter connected to the production endpoint. A synthetic transfer returned HTTP 201, one concurrent redemption returned 200 with the original decrypted record, and the other returned 404. Physical VIDAA Web Crypto and the installed app UI remain unverified. The next check is to open Addons from the TV launcher and redeem a code generated by the same hosted deployment on the PC.


## Home and Discover genre navigation for films and series

Home now uses genre-filtered horizontal shelves for both films and series. It fetches up to 150 titles per type into the shared in-memory title cache at startup, shows the first 24 as a scrollable shelf, and has no page or next button. Discover uses the same cached indexes, with genres and 24-title paging for both types. Records outside the mounted Discover page remain compact title metadata; their poster DOM nodes are released when leaving the view. Provider-declared genres can be queried when an advertised genre is not represented in the general catalog.

Adjusted Discover pagination footer spacing so the title range stays on the left and page actions align as a spaced group on the right. Added a 160-series fixture beside the existing 160-film fixture. Edge verified both 150-title startup fetches, 24 mounted cards per Home shelf, no Home Next page button, Home film and series genre filtering, and Discover film and series genre filtering. The first run exposed and led to fixing a test assertion that counted both Home shelves together. Physical VIDAA rendering and navigation remain unverified.

Commands passed: `npm.cmd run check` (ES5 passed, 115,723-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` (desktop Edge). The full browser suite also exercised player transport fixtures; physical VIDAA testing remains pending.

## Film genre tabs and shared catalog cache

Home and Discover → Films share an in-memory movie index. The first visit targets 150 distinct films, bounded by the catalogs' available results and declared pagination. Cards appear as batches arrive. Film pages mount at most 12 cards on Home and 24 in Discover. Removed pages release their image elements and retain compact title records (identifier, title, year, poster URL, genre labels and provider reference). Only the active Home preview loads a synopsis and backdrop through a cancellable, delayed metadata lookup. Browser-managed asset caching remains independent.

Genre tabs use provider-supplied metadata and advertised genre filters. The app can query an advertised genre when the cached general catalog has too few matching results. Catalogs with no genre information remain available under All genres. Addon changes invalidate the in-memory library.

The focused Edge check with a 160-film paginated addon verified requests through offset 120 on startup, the 12-card Home limit, old-page card removal, focus restoration to the first card of the next page, genre filtering on Home and Discover, and fetching an advertised genre whose items were absent from the general catalog. The full Edge suite, ES5 gate (114,879-byte shell), addon contract checks and Python unit tests passed. Physical VIDAA verification remains pending.

## Discover incremental loading and navigation

Discover now renders cards as each catalog responds instead of waiting for the batch to finish. Cards append without replacing the focused item. The first load uses a static placeholder, and paging can keep existing cards visible until the next page has results. Filters retain their own fetched pages while the Discover screen is open. Filter and page controls have dedicated spacing, and paging buttons are hidden when unavailable on the first load.

The Edge regression verified that a fast series catalog rendered before a delayed movie catalog completed, alongside pagination and end-of-catalog checks. `npm.cmd run test:browser`, `npm.cmd run check`, `node tests/addons.cjs`, and `python -m unittest discover -s tests` passed. An isolated Edge Discover run verified the final footer layout and pagination after moving Back into the footer.

## Three-screen visual revision

Home preview artwork and text use a 110 ms opacity fade in Balanced and Enhanced modes. The action button stays steady. Performance mode and reduced-motion preferences omit the fade.

Home keeps the synopsis directly beneath the title and anchors View details at the bottom of the preview. The browser regression checks that longer titles and missing descriptions leave the action in place and that the longest visible synopsis clears it.

Home's preview now reserves a fixed height and caps preview titles at two lines and synopses at three. Poster cards reserve two title lines and one metadata line. The full title and description remain on Details. The browser harness checks that longer preview text and captions leave poster card dimensions, row alignment and scroll position unchanged.

Revised Home, Details and Sources in `public/js/app.js` and `public/css/app.css` using StremioK's TV screen organization as a visual reference and project-owned CSS and markup. Landscape artwork fills Home's backdrop and blends into the shelf. Small and portrait images fall back to an ambient background. Details positions the cover beside the title and synopsis inside a single panel. Sources puts title context beside a compact, responsive list with provider and playback status. Identically named links retain distinct option numbers, and source ranking, URL deduplication, playback and retry state still use the existing logic.

Reviewed desktop captures of Home and Details at the 1280×720 logical viewport and Sources at 1280×720 and 540×640. Ran `npm.cmd run test:browser` with `NOLDSTREAM_SCREENSHOTS` enabled. The full Edge suite, ES5 check (98,416-byte shell), addon and range contract tests, and four Python unit tests passed. Physical VIDAA rendering remains pending.

## 2026-12-07 — Cross-origin MPEG-TS failure investigation

User-supplied Edge Console evidence confirmed the cause for the tested NoTorrent 1080p URL. The addon's initial redirect returned HTTP 302 without `Access-Control-Allow-Origin` for the local app origin. Edge blocked the XHR at that hop, before any media bytes reached mux.js. The destination's CORS behavior and native VIDAA standalone TS playback remain unverified.

The reported message uniquely identified XHR `onerror` in the old player, before any response bytes reached mux.js. The prior native HTTP 206 is a separate fetch. The source's actual redirect chain, preflight and XHR Console/Network outcome are unavailable, so the precise host-side cause remains open.

Shared the bounded binary GET between the real player and the diagnostic page. It preserves encoded query parameters, requests no extra credentials or HEAD, and cancels ignored ranges, non-206 error bodies and oversized partial responses at headers when observable. It records sanitized state, event, status, duration, range, byte count, recognized MIME, Content-Range visibility, CORS header visibility and a redirect indicator. It separates ambiguous access failure, HTTP refusal/possible expiration, timeout, malformed media, range rejection, MSE setup, codec support and conversion errors. The diagnostic page can test the full 770,048-byte first playback range, native playback of the same authorized URL, MKV, HEVC and read-only OIPF presence.

Generated synthetic media with `python fixtures/generate.py`. Passed `npm.cmd run check`, `node tests/media-range.cjs`, `node tests/addons.cjs`, `python -m unittest discover -s tests` and `npm.cmd run test:browser`. In the two-origin Edge fixture, native MP4 played with and without CORS backing headers, while the corresponding no-CORS XHR failed at status 0. DevTools confirmed missing Allow-Origin in that controlled case. A distinct HTTPS protocol failure yielded the same XHR status. Rejected OPTIONS, visible 410, ignored Range, timeout, oversized body, redirects, invalid bytes, MIME mismatch and hidden Content-Range were covered. Edge played native MKV and HLS and rejected standalone TS with media error 4. The player did play cross-origin TS through MSE with Content-Range hidden. The 96-second conversion still finished and evicted old media.

The physical test sequence in [MPEG_TS.md](MPEG_TS.md) collects TV native tests, MSE tests and a fresh private source's range trace in one session. No VIDAA native APIs were invoked and no new physical TV test was performed. Free-only, managed-service exclusions and Webtor's hosted embed retirement are recorded in [TORRENT_FEASIBILITY.md](TORRENT_FEASIBILITY.md).

## 2026-12-07 — Standalone MPEG-TS and managed media retrieval

Added native-first TS playback in `public/js/player.js`, the lazy `public/optional/transport-stream.js` fallback, an unmodified mux.js 7.1.1 MP4-only bundle with license notices, and `public/transport-check.html`. The fallback remuxes H.264/AAC into fragmented MP4 without re-encoding. It makes one bounded XHR range request at a time (770,048 bytes), checks for 188-byte TS packets, preserves the transmuxer's timeline across keyframe boundaries, pauses retrieval with sufficient forward buffer, evicts old media and clears the request and object URL on exit. It clamps seeking to retained media. Full-file seeking, persisted resume, HEVC/AC-3/E-AC-3 TS conversion, and streams without usable random-access markers remain outside the fallback. Native MP4 and HLS use the existing path.

Ran `python fixtures/generate.py`, `npm.cmd run check`, `node tests/addons.cjs`, `python -m unittest discover -s tests`, and `npm.cmd run test:browser`. The ES5 application shell was 95,626 bytes. In Edge, identical encoded H.264/AAC played as native MP4, HLS and fMP4. Native standalone TS rejected with error 4. The app automatically switched to MSE and played the TS fixture. The explicit fMP4 SourceBuffer test passed. Separate AC-3 and E-AC-3 fMP4 fixtures advanced playback, with audio muted by the harness. The HEVC fMP4 fixture could not open through MSE. Diagnostics verified HTTP 206 with 376 bytes, cancellation when a server ignored a range, and a blocked cross-origin range. The 96-second fixture reached the end with playback accelerated to 3× after startup. At about 44 seconds the run recorded 78 ms startup on loopback, 36 requests, 27,721,728 bytes downloaded, 2,510,740 bytes peak pending TS, 188 ms of scan/remux wall time, two evictions and one wait event. Renderer task time across the run was approximately 0.66 s. JS heap snapshots were 1.58 MB and 2.48 MB and exclude decoder and MSE allocations. These desktop numbers are specific to this test environment.

The NoTorrent screenshot identified an HTTP 206 `video/MP2T` response but did not establish its codecs or JavaScript CORS access. The fallback distinguishes range, unsupported container, codec, SourceBuffer and timeout errors when observable. Browser access failures may collapse CORS, TLS and connectivity into the same XHR error. Production still runs as static files with the PC off. Documented optional managed retrieval in [ARCHITECTURE.md](ARCHITECTURE.md) and [TORRENT_FEASIBILITY.md](TORRENT_FEASIBILITY.md). Existing configured addons can return remotely resolved media URLs through the normal player. No new provider runtime was required or added.

Run one VIDAA session with `python dev/server.py --host 0.0.0.0 --port 8765` and open `http://<dev-host>:8765/transport-check.html` from the TV. [Test sequence and limits](MPEG_TS.md). Physical native TS, MSE append/decode, sustained playback and provider HTTPS all remain pending on the television.

## 2026-12-07 — Combined Discover pagination

The old Discover view reused Home's capped preview fetch. Public NoTorrent catalog probes found seven series catalogs returning 3,498 raw entries and no advertised movie catalog. All seven had no declared skip extra and returned no entries when probed with skip=8 or skip=20. The advertised movie count was not verified.

Updated `public/js/{app,addons}.js`, `fixtures/addon.py`, and `tests/browser.cjs`. Discover now walks all eligible catalogs in bounded request batches. It renders 24 cards per page, handles full responses locally and advances advertised skip offsets by the actual returned count. It deduplicates across pages, stops on empty/repeated responses, and preserves previous pages and the type filter while browsing. Home retains its small preview.

Passed `npm.cmd run check` (ES5, 92,068-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` in Edge. Browser fixtures verified multiple pages of a complete response, previous-page navigation, a provider returning 17 entries at a time, and the final remote page. Actual VIDAA performance when processing large catalog responses remains unverified.

## 2026-12-07 — Streaming compatibility and merged catalogs

Added `docs/STREAMING_COMPATIBILITY.md` with sanitized public HTTP findings, StremioK and official Stremio Web comparison, and optional infrastructure tradeoffs. With matched request headers and with/without Origin, the two Blender film probes found 23 and 33 Torrentio infoHash entries, Comet HTTP 403 without CORS, and three NoTorrent externalUrl entries each. Cinemeta declares no stream resource. This investigation did not access any returned media or verify which addon supplied the user's working links.

Updated `public/js/{addons,app,dev,player}.js`, `dev/dashboard.html`, `fixtures/addon.py`, and `tests/{addons.cjs,browser.cjs}`. Direct HTTP(S) no longer requires a web-ready hint; actual custom headers remain unsupported. Added source classification, provider outcomes, unsupported entries inspection, movie IMDb alias requests, scoped playback failure badges, and development stream diagnostics without media URLs or credentials. Home and Discover now show a merged Films/Series library deduplicated by catalog identity and explicit IMDb alias. Addon-specific catalogs remain accessible from Addons.

Passed `npm.cmd run check` (ES5, 86,536-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` in Edge. Verified combined catalog deduplication, extensionless and redirected native MP4 with the notWebReady hint, mixed stream details and sanitized telemetry, failure status retention, slow/failing provider isolation, and static playback. HEVC/HLS were classified by the fixtures; this change did not add new physical TV verification. No streaming engine, proxy or new production service was introduced.

## 2026-12-07 — Independent frontend redesign

This entry supersedes the earlier reuse decision. StremioK is now a visual and feature reference only. Removed the earlier source-format port, HTML5 lifecycle port and its deployed license asset. The shipped addon heuristics and player return to project-owned ES5 code. The upstream checkout remains ignored, outside the deployed tree. Updated README, architecture, design, provenance and the parity inventory to reflect the new boundary.

Rebuilt the TV layout in noldStream code and CSS. Home has centered navigation, an edge-to-edge feature stage updated by title focus, and horizontal shelves with up to three bounded catalog previews. Discover shows the catalog directory. Detail pages use cinematic backgrounds and a poster when available. Search, Addons, Settings, episode lists and playback use the revised presentation. The player adds a progress rail. The offline demo uses original generated artwork optimized to 38,361 bytes combined for its backdrop and poster. Performance, Balanced, Enhanced, and reduced-motion behavior remain available.

Passed `npm.cmd run check` (ES5, 78,515-byte shell excluding artwork/media), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` in desktop Edge. The browser suite verified focus-driven Home previews, a live addon shelf, Discover, normal catalog/episode navigation, media errors, alternate MP4 playback, seek, resume, and static mode. Captured screenshots in `.dev/screenshots/redesign/`. The TV rendering and remote behavior remain unverified.

## 2026-12-07 — StremioK reference and first desktop port

Pinned StremioK v2.4.22 at `1ce823490cad699fb10ceb1e9b117ab094c9e498` in the ignored reference checkout. The selected hybrid brings reusable upstream code into the existing static client. Added `docs/{STREMIOK_PARITY,UPSTREAM}.md`, `THIRD_PARTY_NOTICES.md` and a deployed MIT notice. Adapted the upstream stream parser into `public/js/stream-info.js`, integrated hint-aware source ordering, and introduced the HTML5 adapter in `public/js/html5-playback.js`. The app retains its existing catalog, navigation, source selection, and playback state.

Verified the clone with `git -c safe.directory=Z:/VSCODE/noldStream/.dev/reference/StremioK -C .dev/reference/StremioK rev-parse HEAD`. Acorn parsed all 45 upstream startup scripts as ES5; JS/CSS/HTML totaled 2,384,828 raw bytes. `node .dev/upstream-browser.cjs` verified upstream browser boot and actual local synthetic 1080p MP4 playback in Edge. At 1280x720 the samples observed 124 DOM elements and 51 resource entries for upstream, and 44 DOM elements and 10 resource entries for noldStream demo Home. Both fixture screens had no image elements at that point. noldStream's single browser key-event-to-focus sample was approximately 0.6 ms. These are local snapshots, without representative addon artwork or TV performance measurement.

Passed `npm.cmd run check` (ES5, 73,479-byte shell excluding media/artwork and license text), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four), and `npm.cmd run test:browser` on desktop Edge. The suite verified noldStream normal navigation, episode selection, source resolution, native MP4 playback, fallback, resume, seek and static mode without the development server. VIDAA remains untested for this change.

Next core ports are scoped navigation and dialogs, addon configuration/import/export, local progress/Continue Watching, and subtitle cue handling. The parity inventory records service-dependent and deferred features. No upstream Samsung service, vendor engine or branding is redistributed.

## 2026-12-07 — Native playback error detail

Updated `public/js/player.js`, `fixtures/addon.py`, and `tests/browser.cjs`. Local user-session telemetry showed native media error 4 before metadata on repeated playback attempts. noldStream now prints the selected source label and distinguishes native source, network, decode, and startup failures. A pause event after a failure keeps the error and Retry visible. Promise rejections from superseded attempts are ignored.

Passed `npm.cmd run check` (ES5, 69,181-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Edge reproduced media error 4 using a fixture that returned JSON as media, retained Retry after pause, then played a valid alternate MP4. The underlying HTTP response and format of the user's selected source remain unknown.

## 2026-12-07 — Independent episode metadata

Updated `public/js/{addons,app}.js`, `fixtures/addon.py`, and `tests/browser.cjs`. Metadata requests now retain a catalog-supplied IMDb ID and use it when another installed addon supports that ID but cannot look up the primary catalog ID. The requested ID must match the metadata response or its explicitly supplied IMDb ID. The missing-episode screen can open Addons and return to the same lookup after installing a metadata addon. Neither Cinemeta nor an external URL is bundled.

Public TMDB catalog data verified that Community includes primary ID `tmdb:18347` and IMDb ID `tt1439629`. Passed `npm.cmd run check` (ES5, 68,213-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` with Cinemeta as the optional public metadata endpoint. Edge verified installing an independent metadata addon from the error screen and resuming the same episode lookup. In the live test, noldStream used Community's IMDb alias and received 123 episode entries from Cinemeta. The user's browser network and private stream providers remain unverified.

## 2026-12-07 — Episode lookup timeout recovery

Updated `public/js/{addons,app}.js`, `fixtures/addon.py`, and `tests/browser.cjs`. When the installed TMDB addon's configured series metadata route fails, noldStream tries its public root metadata route once on the same origin, dropping the configured path and query. A root route that times out retries once. A 23-second overall metadata deadline bounds this path. The screen shows retry progress. The original stream and catalog request timing is unchanged.

Passed `npm.cmd run check` (ES5, 67,589-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` with the public metadata fixture option. Desktop Edge opened the synthetic episode list after the configured addon route exceeded the 10-second timeout and the root route succeeded without the fixture query. The app also loaded 155 Community entries from public TMDB metadata in the same run. The user's installed endpoint and playback were not verified.

## 2026-12-07 — Community episode metadata

Updated `public/js/{addons,app}.js`, `fixtures/addon.py`, and `tests/browser.cjs`. The installed TMDB metadata addon can now receive its documented IMDb lookup even when its manifest advertises only the TMDB prefix. A canonical response is accepted when it explicitly confirms the requested IMDb ID. Episode IDs remain provider-supplied and the original title ID remains the resume key. The missing-episode screen now shows per-provider outcomes.

Verified using only public metadata and synthetic media. The public TMDB manifest advertises `tmdb:`, yet a request by Community's IMDb ID `tt1439629` returns canonical ID `tmdb:18347`, the matching `imdb_id`, and 155 videos with CORS enabled. Passed `npm.cmd run check` (ES5, 66,704-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` with `NOLDSTREAM_PUBLIC_METADATA=https://tmdb.elfhosted.com/manifest.json`. Headless Edge verified the synthetic cross-ID episode screen and loaded all 155 entries through the app's live metadata lookup. Playback for Community and private stream providers was not tested.

## 2026-12-07 — Source summaries and episode IDs

Updated `public/js/app.js`, `public/css/app.css`, `fixtures/addon.py`, and `tests/browser.cjs`. Sources groups unsupported entries by addon and reason, explicitly identifies torrent-only results, and shows each responding addon even if it returned zero links. Episode source screens show the series and episode names. A series missing its episode list can request sources only for an explicit addon-provided default video ID.

Passed `npm.cmd run check` (ES5, 65,543-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Edge verified one summary for 15 synthetic torrent entries, no playable action for that response, and episode guidance when a series had neither episode IDs nor a default video ID. Actual AIOStreams and Comet configurations and playback were not tested.

## 2026-12-07 — Addon install confirmation

Updated `public/js/app.js`, `fixtures/addon.py`, and `tests/browser.cjs`. Successful installation now names the installed addon in a status message and adds it to the visible list without resetting the page. The confirmation explains whether to open its catalog or use its resources with a title from another catalog.

Passed `npm.cmd run check` (ES5, 64,366-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Edge verified the regular install confirmation, remote-style navigation into a new catalog, and confirmation for a synthetic stream-only addon. The user's private manifest URL was not used.

## 2026-12-07 — Addons that require setup

Updated `public/js/addons.js` and `tests/addons.cjs`. A manifest that explicitly declares configuration required now prompts for the configured install URL. The public AIOStreams ElfHosted manifest was verified to set that flag and expose no resources or types. A private configured manifest or live playback was not tested.

Passed `npm.cmd run check` (ES5, 63,851-byte shell), `node tests/addons.cjs` (including the setup-only manifest), and `python -m unittest discover -s tests` (four tests).

## 2026-12-07 — Stream request diagnostics

Updated `public/js/app.js`, `fixtures/addon.py`, and `tests/browser.cjs`. The source screen now distinguishes requests that failed before any addon replied, empty responses from available addons, and returned sources that native video cannot open. Per-provider errors remain visible. The browser groups network and CORS failures, so this message does not establish the cause of the reported Comet failure.

Passed `npm.cmd run check` (ES5, 63,569-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Edge could load the fixture manifest, catalog and metadata, then blocked its stream response when that route omitted CORS headers. The screen identified this as a failed source lookup. The user's configured Comet endpoint was not tested.

## 2026-12-07 — Series metadata and browsing

Updated `public/js/{addons,app,focus}.js`, `public/css/app.css`, `fixtures/addon.py`, and `tests/browser.cjs`. Details can resolve episode metadata from another installed provider declaring support for the exact title type and ID. A partial metadata response preserves a catalog episode list. Episode screens group provider-supplied IDs by season, show descriptions when available, and page large seasons. Titles without episodes offer a metadata retry, addon management, and title-level sources when a stream provider advertises support. Native playback can use direct links embedded in episode metadata.

Home and addon settings render catalogs as wrapping groups. Home omits headings for stream-only or metadata-only addons without a catalog. Catalog and search results use poster grids with title, type, and available year. Directional focus favors overlapping controls. The fixture screenshot is in `.dev/screenshots/addon-series.png`.

Passed `npm.cmd run check` (ES5, 63,044-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Edge verified side-by-side catalog controls, a series poster card, keyboard selection across two seasons, fallback from an empty originating metadata response to an installed second addon, exact opaque episode ID lookup, and native episode playback. The show and addons from the user screenshot were not used for the automated test. VIDAA remains unverified.

## 2026-12-07 — Direct addon streaming

Updated `public/js/addons.js`, `public/js/app.js`, `fixtures/addon.py`, and `tests/browser.cjs`. Installed catalogs appear on desktop Home alongside the offline library. Sources lists eligible direct links as addons respond, deduplicates identical playback URLs, orders sources by the preferred resolution hint, and preserves focus while more providers finish. Unsupported sources and provider errors remain visible. Playback uses the native video element and the selected HTTP(S) URL.

Passed `npm.cmd run check` (ES5, 55,126-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser`. Headless Edge verified that a file from a third loopback origin actually played before a slow stream provider finished, while a separate provider returned HTTP 503. The suite also verified static frontend playback with the development server stopped. VIDAA and real provider codec compatibility remain unverified.

## 2026-12-07 — Cross-addon search

Updated `public/js/app.js`, `public/js/addons.js`, `fixtures/addon.py`, `tests/addons.cjs`, and `tests/browser.cjs`. Search fans out to catalogs that advertise search and can run with the available filters. Up to four requests run at once. Results appear as catalogs respond, deduplicated by media type and ID. Search cancels replaced queries and stops individual requests after 10 seconds, with a 15-second overall deadline. The search shows up to 60 titles from the first response page of each catalog, with 60 titles maximum in the combined view. Individual catalog browsing retains its separate pagination.

Passed `npm.cmd run check` (ES5, 53,638-byte shell), `node tests/addons.cjs` (including concurrency, malformed responses, required extras, and deadline cancellation), and `python -m unittest discover -s tests` (four tests). `npm.cmd run test:browser` passed in desktop Edge with independent local addon fixtures. Healthy deduplicated results appeared while the slow request was pending. HTTP 503 and the slow provider timeout were visible while healthy results remained available. Replacing an in-flight query left only the new query results. Physical VIDAA validation is pending.

## 2026-12-07 — Interaction feedback

Updated `public/css/app.css` and `tests/browser.cjs`. Poster art scales in place on pointer hover or remote focus, while buttons lift on hover and compress on press. Focus outlines and border feedback are immediate. Balanced uses 120 ms transforms and Enhanced uses 180 ms. Performance and reduced-motion mode retain static feedback.

Passed `npm.cmd run check` (ES5, 48,364-byte shell), `node tests/addons.cjs`, `python -m unittest discover -s tests` (four tests), and `npm.cmd run test:browser` (Edge). Browser assertions cover pointer hover, keyboard focus, reduced-motion suppression, and retained focus outline. VIDAA motion and remote response remain unverified.

## 2026-12-07 — M0/M1 desktop baseline and initial M2

The static app runs from `public/`. Development uses Python for local media ranges, an in-memory diagnostics dashboard, and an independent cross-origin addon fixture. Production needs static hosting and compatible addon/media origins. The generated synthetic MP4s are local fixtures and are excluded from Git. The production home offers installed addon catalogs. A static build with generated media can opt into the offline sample with `?demo=1`.

### Implemented

- Renamed the handover, application title, branding, storage namespace, and layout references to **noldStream**. Preserved the original files under `probe/`.
- Added static Home, Search, Details, Episodes, Sources, Player, Addons, and Settings views under `public/`. The fixture library uses synthetic titles, CSS artwork, and locally generated H.264/AAC clips. Addon artwork has URL checks and generated-color placeholders.
- Added spatial keyboard focus, back restoration, local resume, native play/pause, bounded seek, contain geometry, retry, and three persistent graphics modes. The development version endpoint defers refresh while the player is open or input is recent.
- Added direct ES5 XHR for HTTP(S) manifests, catalogs, metadata, and streams, including configured paths and query preservation. Settings support install/remove, per-catalog search and paging, and preferred source resolution. Stream queries filter by declared types/prefixes, use up to four concurrent provider requests and a 15-second deadline, show available partial results, and explain non-direct sources. Only authorized, user-configured addons are used.
- Added `dev/server.py`, `dev/dashboard.html`, `fixtures/{generate,addon}.py`, `tools/check.cjs`, `tests/{test_server.py,addons.cjs,browser.cjs}`, and dev-only npm tooling. Added `public/compatibility.html` for the eventual HTTPS/VIDAA check.

### Commands and observed outcomes

- `python fixtures/generate.py` → generated 24-second 1080p and 1280×544 synthetic samples with H.264/AAC.
- `python dev/server.py --host 127.0.0.1 --port 8765` → desktop launch command. Use `/?mode=desktop`, `/health`, and `/dashboard`.
- `python fixtures/addon.py --media-origin http://127.0.0.1:8765` → starts the optional loopback-only addon fixture and prints its configured manifest URL. The browser harness used ephemeral ports.
- `npm.cmd run check` → all shipped JavaScript parsed as ES5, shell 47,761 bytes excluding generated media and artwork.
- `node tests/addons.cjs` → passed manifest shape, resource matching, configured paths/queries, Unicode extras, episode ID encoding, direct source classification, and mixed-content checks.
- `python -m unittest discover -s tests` → four tests passed, covering ranges, traversal rejection, GET/HEAD, concurrent health, and telemetry validation.
- `npm.cmd run test:browser` → passed in headless Edge outside the managed sandbox. At 1280×720, DPR 1.5, verified keyboard details/episodes/focus restoration, actual native MP4 playback, 88 px top placement of widescreen media, seek and resume, heartbeat, deferred reload, and cross-origin addon install/search/meta/stream/remove. Verified persistence of all three graphics modes and captured local screenshots in .dev/screenshots. Checked horizontal overflow at 1920×1080 and 540×640. Confirmed cross-origin addon playback from a static frontend with the noldStream dev server stopped. The test disables several modern APIs before app startup. The sandboxed Edge renderer did not respond to DevTools, so the verified run used command approval.

### Remaining

- M2 still needs multi-page catalog behavior against larger providers, genre filtering, cache policy, addon enable/disable, and broader source-provider failure coverage. Source title resolution is a hint. Fixture media and catalog artwork use CSS fallbacks in the absence of provider images.
- Desktop results do not validate the television. M3 requires authorization for a public static preview and a batched VIDAA run for HTTPS, CORS, browser/installed mode, remote key mapping, seeking, persistence, and reload. The raw probe did validate local synthetic H.264/HEVC/AC3/EAC3/HLS runs, with the qualifications in DEVICE_PROFILE.md.
- Optional proxy, resolver, subtitles, audio track switching, and long playback soak are pending. Deployment status is local only.

