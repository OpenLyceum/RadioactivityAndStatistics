# Radioactivity and Statistics

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

**[Launch the simulation](https://openlyceum.github.io/RadioactivityAndStatistics/)**

A counting-statistics laboratory. Measure radioactive decay — from a simulated
source or from a real **PASCO Wireless Geiger Counter (PS-3238)** over Web
Bluetooth — then see why repeated measurements of an unchanging source never
repeat, and check the result against Poisson and Gaussian theory.

## Features

- **Live counting** — count rate from the most recent interval, with the
  in-progress interval visible as it fills.
- **Real hardware over Web Bluetooth** — connects directly to a PASCO Wireless
  Geiger Counter from Chrome or Edge, with no driver, app, or install.
- **A simulated source with a known λ** — the only way to check the theory
  against an answer known in advance; real sources never tell you theirs.
- **Runs you control** — set the counting interval and how many intervals a run
  collects, then Record / Stop / Clear.
- **Data table and CSV export** — every measurement is legible as text and
  exportable, with the run's conditions and statistics in the file header.
- **Distribution and statistics** — histogram, mean, standard deviation,
  standard deviation of the mean, and √mean side by side.
- **Theory on top of the data** — Poisson prediction, the Gaussian limit with
  σ = √mean, and a Levenberg–Marquardt Gaussian fit reporting reduced χ².
- **Accessible** — full keyboard navigation, screen-reader summaries that stay
  live as data arrives, and charts whose curves are separable by dash pattern as
  well as by colour.
- English, Spanish, and French localization; default and projector color
  profiles; installable as an offline PWA.

## Quick Start

Requires **Node 26+** (run `nvm alias default 26` to select it locally). npm warns on
older Node, where scripts may fail. In Claude Code cloud sessions, `.claude/hooks/session-start.sh`
installs Node 26 and dependencies automatically.

```bash
npm install
npm run icons    # generate PNG icons from public/icons/icon.svg
npm start        # dev server → http://localhost:5173
```

To use a real counter: open the **Geiger counter** screen, press **Connect via
Bluetooth**, and pick the device from the browser's dialog. This needs Chrome or
Edge on an HTTPS page (or `localhost`); the sim says so explicitly when the
browser cannot do it, and the simulated source stays available either way.

A USB transport exists behind `?usbTransport=true` but is **not finished** — the
counter's USB bridge can be claimed, yet its data path stays in loopback. See
[`doc/implementation-notes.md`](doc/implementation-notes.md).

## Scripts

| Command | Description |
|---|---|
| `npm start` / `npm run dev` | Start Vite dev server |
| `npm run build` | Type-check + production build → `dist/` |
| `npm run build:single` | Type-check + self-contained single-file HTML build |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests (includes memory-leak suite) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:fuzz` | Playwright fuzz smoke: pointer (`?fuzz`) + keyboard (`?fuzzBoard`), with `?ea`, 30s each |
| `npm run test:fuzz -- 90` | Same fuzz for 90 seconds (`--duration 90` or `FUZZ_DURATION=90` also work) |
| `npm run test:fuzz:quick` | Shorter fuzz smoke (10s) |
| `npm run test:fuzz:long` | Longer fuzz smoke (300s) |
| `npm run test:soak` | By-hand leak soaks: headless, then browser |
| `npm run test:soak:headless` | Headless soak only (`tests/soak/headless.soak.ts`) |
| `npm run test:soak:browser` | Browser soak only (`tests/soak/browser.spec.ts`) |
| `npm run test:architecture` | Node tests of the dependency-cruiser and Biome plugin rules |
| `npm run check` | TypeScript type check (sources, scripts and tests) |
| `npm run watch` | TypeScript type check in watch mode |
| `npm run lint` | Biome check (warnings fail too) |
| `npm run check:unused` / `npm run knip` | Report unused files, exports, and dependencies (also a required CI step) |
| `npm run check:architecture` | dependency-cruiser layer and cycle rules on `src/` (also in pre-push, release and CI) |
| `npm run format` | Auto-format all files |
| `npm run fix` | Lint + auto-fix |
| `npm run icons` | Regenerate PNG icons from `public/icons/icon.svg` |
| `npm run release` | `check && lint && check:architecture && build && test`, then version patch + push tags |
| `npm run clean` | Remove `dist/` |

Useful query parameters: `?showDiagnostics=true` reveals the counter's raw count
register and GM tube voltage, `?beepEnabled=false` silences the count beep, and
`?tubeVoltage=500` sets the G-M tube bias (see `AGENTS.md`).

## Tech Stack

| Tool | Version | Purpose |
|---|---|---|
| [SceneryStack](https://scenerystack.org/) | ^3.0.0 | Simulation framework |
| [bamboo](https://scenerystack.org/) | (SceneryStack) | Charting for the histogram and rate chart |
| [Vite](https://vitejs.dev/) | ^8 | Build tool + dev server |
| [TypeScript](https://www.typescriptlang.org/) | ^7 | Type-safe JavaScript |
| [Biome](https://biomejs.dev/) | ^2.5 | Linting + formatting |
| [Vitest](https://vitest.dev/) | ^5 | Unit tests |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | ^2 | PWA + service worker |
| [Web Bluetooth](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) | — | PASCO Geiger counter transport (Chromium only) |
| [WebUSB](https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API) | — | Unfinished USB transport for the same counter (Chromium only) |

## License

AGPL-3.0-or-later. See the [org-wide license](https://github.com/OpenLyceum/.github/blob/main/LICENSE).

## Contributing

See the [org-wide contributing guide](https://github.com/OpenLyceum/.github/blob/main/CONTRIBUTING.md).
