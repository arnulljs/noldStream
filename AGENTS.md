# noldStream — implementation instructions

Build an independent, modern-looking Stremio-addon-compatible client for legacy VIDAA TVs. It is not an official Stremio product. The owner wants zero mandatory always-on personal infrastructure, desktop-first development, and a premium GUI on weak hardware. Continue implementation from the current milestone in docs/STATUS.md.

## Read in order
1. docs/ARCHITECTURE.md — authoritative production design and milestones.
2. docs/DEVICE_PROFILE.md — observed capabilities and unknowns.
3. docs/UI_UX.md — visual system and performance constraints.
4. docs/IMPLEMENTATION.md — functional contracts and playback.
5. docs/DEVELOPMENT_TESTING.md — desktop workflow and acceptance.
6. docs/STATUS.md — update after each milestone.
Inspect probe/ source and raw reports as needed. These documents replace the earlier backend-first handover; do not resurrect a mandatory backend.

## Non-negotiable rules
- Production is static HTML/CSS/ES5 JS; no mandatory Python, Node, database, Docker, PC uptime or video relay. Optional serverless JSON proxy and authorized external media resolver only. Python is development-only.
- All shipped TV JS parses as ES5; audit APIs separately. No framework runtime. Desktop tools may be modern.
- Native direct playback first; prefer 1080p, allow 4K. No claims of universal codec support. No mandatory transcoding.
- Premium cinematic UI with simulated glass, gradients, strong remote focus and graceful CSS fallbacks. Do not trade input responsiveness for decoration.
- No firmware changes, native API invocation without separate approval, DRM bypass, bundled unauthorized sources or credentials. Never expose an unrestricted proxy.
- Work in testable increments; inspect repository and Git status, preserve unrelated work, implement rather than only plan. Run tests and report actual outcomes. Never claim desktop tests are TV tests. Do not publish/push or install system packages without approval.
- Maintain docs/STATUS.md with changed files, exact commands, test outcomes, limitations and next steps. If context is compacted, reread this file and STATUS.

Start M0/M1 immediately: static shell, offline fixture flow, ES5 gate, keyboard navigation, desktop harness, local media playback, development diagnostics. Then proceed in milestone order. Ask only for genuine blockers or irreversible decisions. Use synthetic or authorized media.
