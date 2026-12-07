# StremioK reference

[StremioK](https://github.com/Kepler75/StremioK/tree/1ce823490cad699fb10ceb1e9b117ab094c9e498) is a visual and feature reference. The inspected revision is `1ce823490cad699fb10ceb1e9b117ab094c9e498` (2.4.22). Its checkout is ignored under `.dev/reference/StremioK`, outside the deployed `public/` directory.

noldStream implements its own navigation, presentation, addon transport and HTML5 playback. The earlier source-format and playback code ports were removed. No StremioK code, CSS, branding, assets, vendor runtime, service, or license payload is distributed in the app. The upstream license remains in the reference checkout.

The reference informs the centered tab navigation, cinematic preview above horizontal home shelves, Discover route, season organization, source selection, and timeline overlay. noldStream implements these patterns with its own DOM, CSS, state and ES5 code. The upstream browser smoke test remains useful as a comparison point. It passed with a local synthetic 1080p MP4, without Samsung services. The [parity inventory](STREMIOK_PARITY.md) records feature and platform differences.
