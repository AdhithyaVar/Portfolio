# Udhaya Adhithya Varman — Portfolio

Production static multi-page AI Engineer portfolio built with **Vite 8** and **Three.js 0.187** (vanilla ES2022 modules and CSS; zero UI framework overhead). Live site: [https://adhithyavar.github.io/Portfolio/](https://adhithyavar.github.io/Portfolio/).

## Features

- **Connected 3D Scroll Chain**: Single GPU particle cloud morphing seamlessly across six sections (`Robot → Brain → Neural Network → Desktop Monitor with live internal network → Unrotated Keyboard with typing hands → Robot/Human Contact Hands`), backed by a parallax starfield (Dark mode) and shooting stars (both themes).
- **Project Carousel & Detail Pages**: Stacked-card fanned drag carousel (`index.html`) linking to three standalone project pages under `projects/` with inline accessible SVG architecture diagrams, interactive particle models with callout tooltips, and a 2D Canvas starfield background.
- **Cinematic Logo Curtain Transition**: Bottom-to-top feathered curtain (`page-transition.js`/`.css`) featuring `logo-mark.png`, paired with instant hash return (`#project-kg`, `#project-agents`, `#project-hand`) so project links and back navigation never flash unstyled HTML or scroll from the top.
- **Session-Scoped Theme Switcher**: Zero-dependency neomorphic dark/light switcher. Fresh browser tabs default to dark mode; once toggled, the chosen mode persists across project pages, refreshes, `404`, and bfcache navigation for that tab session (`sessionStorage`).
- **Progressive Degradation**: Content remains readable without WebGL, without `DecompressionStream`, when `.dat` model assets fail to load, and under `prefers-reduced-motion: reduce`.

## Project Structure

```text
portfolio/
├── .github/workflows/
│   └── deploy.yml              # CI/CD: npm ci -> lint -> build -> test -> GitHub Pages
├── assets/docs/
│   └── Udhaya_Adhithya_Varman_Resume.pdf   # Single source resume PDF
├── index.html                  # Main portfolio page + JSON-LD Person metadata
├── projects/
│   ├── research-assistant-knowledge-graph.html
│   ├── multi-agent-research-assistant.html
│   └── signbridge-isl-translator.html
├── public/
│   ├── .nojekyll
│   ├── _headers                # Security & cache headers (Netlify / Cloudflare Pages)
│   ├── 404.html                # Branded 404 using /Portfolio/ absolute asset paths
│   ├── apple-touch-icon.png
│   ├── favicon-32x32.png
│   ├── favicon-64x64.png
│   ├── favicon.ico
│   ├── favicon.svg
│   ├── logo-full.png
│   ├── logo-mark.png
│   ├── og-image.png
│   ├── robots.txt
│   ├── sitemap.xml
│   └── models/                 # Raw gzip-compressed binary particle assets (*.dat)
│       ├── brain-edges.dat
│       ├── brain-vertices.dat
│       ├── contact-hands-lum.dat
│       ├── contact-hands-pos.dat
│       ├── robot-emissive.dat
│       └── robot-positions.dat
├── scripts/
│   └── smoke-test.mjs          # Static integrity + headless Chrome CDP smoke tests
├── src/
│   ├── components/             # Reusable interactive UI modules
│   │   ├── carousel.js
│   │   ├── compass-cursor.js
│   │   ├── page-transition.js
│   │   └── theme-switcher.js
│   ├── loaders/                # Packed binary asset loaders & robot head grafting
│   │   ├── contact-scene.js
│   │   ├── model-assets.js
│   │   └── robot-model.js
│   ├── pages/                  # Page entry points
│   │   ├── home.js
│   │   └── project-page.js
│   ├── scene/                  # Modular Three.js + 2D Canvas layers & GLSL shaders
│   │   ├── brain-layer.js
│   │   ├── gap-spark.js
│   │   ├── morph-targets.js
│   │   ├── network-overlay.js
│   │   ├── night-sky.js
│   │   ├── portfolio-scene.js
│   │   ├── project-models.js
│   │   ├── project-sky.js
│   │   ├── robot-fill.js
│   │   ├── shaders.js
│   │   └── typing-hands.js
│   ├── styles/                 # Modular stylesheets
│   │   ├── base.css
│   │   ├── contact.css
│   │   ├── page-transition.css
│   │   ├── project-page.css
│   │   ├── projects-carousel.css
│   │   └── theme-switcher.css
│   └── utils/                  # Shared math, DOM geometry, device & binary fetch helpers
│       ├── device.js
│       └── fetch-binary.js
├── eslint.config.js            # ESLint 10 config (including no-useless-assignment)
├── jsconfig.json               # ES2022 module IDE configuration
├── package.json
├── package-lock.json
└── vite.config.js              # Multi-page build, vendor-three split, resume aliases
```

## Build Output (Vite 8.4.4)

Three.js is split into a dedicated `vendor-three` chunk so routine UI or scene tweaks do not invalidate browsers' cached Three.js bundle:

| Chunk | Raw | Gzip |
| --- | ---: | ---: |
| `dist/assets/vendor-three-*.js` | 529.51 kB | 129.97 kB |
| `dist/assets/main-*.js` | 61.67 kB | 23.16 kB |
| `dist/assets/project-page-*.js` | 27.08 kB | 11.77 kB |
| `dist/assets/device-*.js` (shared app helpers) | 14.71 kB | 6.01 kB |
| `dist/assets/device-*.css` | 23.11 kB | 6.12 kB |
| `dist/assets/main-*.css` | 14.85 kB | 4.06 kB |
| `dist/assets/project-page-*.css` | 9.19 kB | 2.86 kB |

## Resume PDF Workflow

`assets/docs/Udhaya_Adhithya_Varman_Resume.pdf` is the **single source PDF**. During `npm run build` (and when served by `npm run dev`), `resumeAliasesPlugin()` in `vite.config.js` copies/serves it to all four public URLs so current and legacy shared links keep working:

- `dist/Udhaya_Adhithya_Varman_Resume.pdf`
- `dist/Adhithya.pdf`
- `dist/assets/docs/Adhithya.pdf`
- `dist/assets/docs/Udhaya_Adhithya_Varman_Resume.pdf`

## Environment & Configuration

This is a purely static client-side site: **no `.env` file, API keys, or runtime secrets are required**. The only optional environment variable is `CHROME_PATH` when running `npm test` on systems where Chrome/Chromium is installed in a non-standard location.

## Commands

Requires Node.js `^20.19.0 || ^22.13.0 || >=24`.

```bash
npm ci           # install locked dependencies
npm run dev      # local dev server with HMR
npm run lint     # ESLint checks (ES2022 + no-useless-assignment)
npm run build    # production build -> dist/
npm test         # static integrity + headless Chrome smoke tests against dist/
npm run verify   # run lint, build, and test in sequence
npm run preview  # serve dist/ locally
```

## Security & Deployment

- **Content Security Policy & Headers** (`public/_headers`): Configures `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and a strict `Content-Security-Policy` including `object-src 'none'` and the SHA-256 hash (`sha256-/rDOkD4GcAd/FokRMNuZn4v552hmUBxmMHftjlq8Eo8=`) matching the identical inline boot `<script>` across all five HTML files. If you modify that inline `<script>`, recompute the hash in `public/_headers` (`npm test` enforces this automatically).
- **GitHub Pages** (`.github/workflows/deploy.yml`): Runs `npm ci`, `npm run lint`, `npm run build`, and `npm test`, then deploys `./dist`. Note that GitHub Pages ignores `public/_headers`, so HTTP security/cache headers only apply on hosts that honor `_headers` (e.g., Netlify, Cloudflare Pages) or equivalent server config.
- **404 Page Subpath**: `public/404.html` uses `/Portfolio/` absolute paths so assets and the homepage link work from nested missing URLs (e.g., `/Portfolio/projects/old-name.html`). When deploying at a root domain, change `/Portfolio/` in `public/404.html` to `/`.
- **Binary `.dat` Assets**: Serve `*.dat` as `application/octet-stream` **without** `Content-Encoding: gzip` — the browser decompresses them via `DecompressionStream`.

## Verification Results

Verified against the production `dist/` build (not only the dev server), December 2026, on Linux with Node 22 and headless Chrome (software graphics):

- `npm ci` — clean install
- `npm run lint` — **0 errors, 0 warnings**
- `npm run build` — succeeded (`vendor-three` split cleanly)
- `npm test` (`scripts/smoke-test.mjs`) — **72 passed, 0 failed**, both with and without Google Fonts reachable:
  - 4/4 resume URLs return `200` with identical bytes
  - CSP `object-src 'none'` present; inline-script SHA-256 hash matches all 5 HTML files
  - No broken local `href`/`src` links across the 5 HTML files
  - No debug globals or unsafe DOM/`eval` sinks in the bundles; no `console.*` calls in app bundles
  - 6/6 `.dat` binary assets stream raw gzip and unpack to exact byte counts
  - One `h1`, JSON-LD fields, theme switch name and state, carousel ARIA, header logo
  - Phone nav shows all 6 links at tested widths from `320px` to `480px` (dark and light); home page does not scroll sideways
  - Education keyboard stays clear of the text at `1024–1920px`; project stage clips its glow at `580–760px`
  - Theme persists across project pages; "Back to projects" lands on the project
  - Nested `404` works; the page stays readable without `DecompressionStream`, with missing `.dat` files, without WebGL, and when the script bundle fails to load
  - No uncaught page errors, CSP violations, or unexpected console errors
- `npm audit --json` — **0 vulnerabilities** (`2` prod, `120` dev, `121` total)

Not tested in this environment: physical phones, Firefox and Safari, screen readers (NVDA/VoiceOver), and the GitHub Actions run itself.
