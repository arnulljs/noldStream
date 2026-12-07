# noldStream architecture — authoritative

## Visual and feature reference

StremioK informs screen organization and parity goals. The deployed noldStream interface, addon transport, state and HTML5 player use project-owned code. The optional reference checkout is outside the deployed app. [Reuse decision](UPSTREAM.md) · [Parity inventory](STREMIOK_PARITY.md)

## Production
Static hosting (Cloudflare Pages preferred candidate, not yet verified on TV). GitHub Pages or another static host is acceptable if HTTPS works. The TV loads public/index.html and local CSS/JS assets, uses XHR to query compatible addon endpoints, and sends direct HTTP(S) or native HLS URLs to video.src. Settings, favorites, history, installed addons and resume live in versioned LocalStorage. No account or database required. No background production polling. A hosted application still depends on internet and third-party services; zero personal server uptime does not mean zero external infrastructure.

Optional Worker: only bounded JSON requests for approved addon origins, when direct access fails or user chooses proxy. Deploy same-origin Pages Function if practical; otherwise explicitly configure allowed frontend origin. No arbitrary URL relay, no movie bytes, no torrent engine, no FFmpeg. Prefer deployment-time origin/path allowlist and reject redirects unless each destination is approved. Never ship shared secrets in public JS. For private configured addon tokens, keep them local, redact logs and avoid proxy unless user explicitly consents. If safe generic proxy cannot be implemented, leave it disabled and document configuration. Public proxy needs abuse controls, request limits and quotas; CORS is not authentication. No claims of free unlimited usage.

Transport interface: requestJSON(url, options, callback) returns cancellation handle; direct XHR first, optional proxy on network/CORS failure (browser may not distinguish TLS, DNS, CORS); avoid retrying auth errors blindly. Bound concurrency 4, per request 8–12s, overall 15s, partial provider results. Separate catalog cache from stream URL cache. Resolver interface resolve(stream, callback) returns direct URL or structured unsupported reason; optional user-configured authorized service adapters. Never treat infoHash/magnet as HTTP URL. No assumption that debrid or resolver is free or available. Native video cannot set arbitrary headers; unsupported header-dependent streams need a compatible external service. No video proxy in Worker. Optional remux/transcode service is outside core and must not be required.

## Managed media retrieval

Production requires zero infrastructure that the owner has to host or maintain. The TV must work with the PC off. Existing public addon hosts and optional managed media retrieval, streaming, or debrid services fit this model. A paid account, personally managed VPS, deployed container, household media server, or owner-operated proxy is never a requirement for direct playback.

For authorized content, prefer a configured addon that returns an HTTP(S) `stream.url` after resolving the source remotely. The deployed app uses the existing player for this URL. A raw torrent hash or magnet still requires remote retrieval. Add an optional resolver adapter only when a documented service supports direct integration and the addon path cannot serve that use case. The adapter must handle authentication, file selection, pending retrieval, expired links and failure without logging credentials or signed playback URLs. [Provider research and validation criteria](TORRENT_FEASIBILITY.md)

Native playback remains first. If the browser rejects a standalone MPEG-TS candidate, an optional ES5 module can incrementally remux supported H.264/AAC into fragmented MP4 through MediaSource. Cross-origin byte access and bounded HTTP ranges are required for this fallback. MP4 and native HLS use the normal player. The JSON proxy remains outside the media path.

## Early production feasibility gate

Before committing hosting provider, publish a tiny static HTTPS test page and test on TV: page, same-origin XHR, cross-origin addon JSON with CORS, images, direct HTTPS MP4 and HLS (including segments), redirects, storage persistence. Record host, time, mode, status, errors. Check installed app separately. If HTTPS fails, investigate certificate trust/TLS/clock/mixed content without disabling security; a Worker cannot fix TV-to-Worker TLS. LAN dev remains viable but does not satisfy standalone production. Report blocker honestly. Do not require TV test before desktop progress.

## Layout
```
noldStream/
  AGENTS.md
  README.md
  public/index.html
  public/css/app.css
  public/js/{dev,library,addons,focus,player,app,compatibility}.js
  worker/                 # optional, separate deployment
  dev/{server.py,dashboard.html}
  fixtures/               # synthetic media generator and mock addon JSON
  tools/                  # lint and build tooling only
  tests/                  # unit, integration, desktop E2E
  probe/                  # original evidence, never overwrite
  docs/
```
Explicit script order, no modules on TV. Production publish only public/; exclude dev endpoints, diagnostics, test fixtures, secrets and reports. Development server serves same public files plus mock APIs, range media and diagnostics. No runtime dependency on build tools. Cache static assets with versioned filenames or query version; HTML revalidates. No service worker dependency. Use relative URLs for same-origin routes; never hardcode historical LAN IP.

## Milestones
M0: inspect repo; static shell, fixture generator, ES5 parser gate, dev server, range/health, desktop harness, early HTTPS test page. M1: offline catalog/details/episodes/sources/player vertical slice, keyboard navigation, resume, aspect geometry, visual system, dashboard and idle reload. M2: direct addon transport, settings, search, pagination, partial failure, source ranking, optional safe Worker only if needed. M3: deploy static preview; test with dev server stopped, external HTTPS and CORS; batch actual TV tests and record key mapping/seek/installed mode. M4: subtitles, audio selection where supported, optional resolver adapter, long-duration and bitrate tests. M5: optional external media processing only if justified. No speculative native API work as prerequisite.

## Definition of done
Fresh clone documented; offline desktop fixture works; keyboard-only flow, ES5 gate and unit/E2E tests pass; static deployment works with dev server stopped for compatible sources; no required personal backend; UI graceful without modern CSS; actual TV results explicitly recorded or pending. Report direct vs proxy vs external service distinctly. If production HTTPS remains blocked, do not claim standalone success.
