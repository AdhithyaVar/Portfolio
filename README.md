# Udhaya Adhithya Varman — Portfolio

Static multi-page portfolio built with **Vite 8** and **Three.js 0.188**: plain JavaScript modules and CSS, no UI framework.

Live site: <https://adhithyavar.github.io/Portfolio/>

## Features

- **3D scroll story.** One particle cloud morphs through six sections: robot, brain, neural network, monitor, keyboard with typing hands, and the contact handshake. Starfield in dark mode, shooting stars in both themes.
- **Projects.** A draggable card carousel links to three project pages, each with an SVG architecture diagram and its own 3D particle model with part names.
- **Page transitions.** A logo curtain plays between pages, and "Back to projects" returns to the same card.
- **Dark and light themes.** Dark by default; the choice lasts for the browser tab.
- **Fallbacks.** Text stays readable without WebGL, without `DecompressionStream`, when model files fail to load, and with reduced motion turned on.
- **Keyboard.** The theme switch, carousel (arrow keys, Home, End) and project models work without a mouse. On a project page, Tab to the model, use the arrow keys to step through its parts, and press Escape to hide the label.

## Requirements

- Node.js `^20.19.0 || ^22.13.0 || >=24`
- Chrome or Chromium, for `npm test` only

No environment variables, API keys or secrets are needed. This is a purely static site.

## Commands

```bash
npm ci            # install the locked dependencies
npm run dev       # development server with hot reload
npm run lint      # ESLint
npm run build     # production build into dist/
npm run preview   # serve dist/ locally
npm test          # checks on dist/ and browser tests (build first)
npm run verify    # lint, build and test in one go
```

If Chrome is not in a standard place, set `CHROME_PATH` before `npm test`:

```bash
# Windows PowerShell
$env:CHROME_PATH = "C:\path\to\chrome.exe"
# macOS / Linux
export CHROME_PATH=/path/to/chrome
```

## Project structure

```text
portfolio/
├── index.html                  # Home page
├── projects/                   # One HTML file per project page
├── assets/docs/                # The resume PDF (single source)
├── public/                     # Copied to dist/ unchanged
│   ├── 404.html
│   ├── _headers                # Cache and security headers (Netlify, Cloudflare Pages)
│   ├── fonts/                  # Self-hosted web fonts and their licence
│   ├── models/                 # Gzip-compressed particle data (*.dat)
│   └── icons, logos, og-image.png, robots.txt, sitemap.xml
├── src/
│   ├── pages/                  # Entry modules: home.js, project-page.js
│   ├── components/             # UI: carousel, cursor, theme switch, transitions, card tilt, nav highlight, section reveal
│   ├── scene/                  # Three.js and canvas layers, shaders
│   │   └── project-models/     # One file per project model, plus shared drawing helpers
│   ├── loaders/                # Binary model loading
│   ├── styles/                 # One stylesheet per area, plus fonts.css
│   └── utils/                  # Device checks, maths, fetch, seeded random numbers
├── vite-plugins/               # Build steps: content security policy, resume copies
├── scripts/smoke-test.mjs      # Test suite
├── vite.config.js
├── eslint.config.js
└── .github/workflows/deploy.yml
```

Where to look in `src/scene/`:

| Area | Files |
| --- | --- |
| Home scene setup | `portfolio-scene.js` |
| Model posing and placement | `stage-choreography.js`, `scene-layout.js`, `model-placement.js` |
| Home particles and layers | `particle-field.js`, `brain-layer.js`, `network-overlay.js`, `typing-hands.js`, `robot-fill.js`, `gap-spark.js`, `night-sky.js` |
| Frame loop, theme, pointer, constants | `scene-loop.js`, `scene-theme.js`, `pointer-tracker.js`, `scene-constants.js`, `primitives.js` |
| Project pages | `project-stage.js`, `part-labels.js`, `project-shaders.js`, `project-sky.js`, `project-models/` |

## Common changes

- **Resume:** replace `assets/docs/Udhaya_Adhithya_Varman_Resume.pdf` and rebuild. The build copies it to the older URLs (`Adhithya.pdf` and so on), so shared links keep working.
- **Fonts:** Jost, Cormorant Garamond and IBM Plex Mono are served from `public/fonts/` (SIL Open Font License). They are declared in `src/styles/fonts.css`; `public/404.html` declares its own.
- **Page scripts:** the security policy hashes are calculated during the build, so editing an inline `<script>` needs no manual step.

## Deployment

### GitHub Pages (current setup)

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions** (needed once).
2. Push to `main`. The workflow in `.github/workflows/deploy.yml` runs `npm ci`, lint, build and tests, then publishes `dist/`.

To roll back, revert the commit on `main` and push again.

### Other static hosts

Use build command `npm run build` and publish `dist/`. Netlify and Cloudflare Pages read `dist/_headers` automatically; other hosts need the same headers in their own configuration.

- Paths are relative, so the site works from a domain root or a subfolder. The exception is `public/404.html`, which uses `/Portfolio/`; change it to `/` for a root domain.
- The canonical and Open Graph URLs in the HTML, `sitemap.xml` and `robots.txt` point to the GitHub Pages address.
- Serve `*.dat` as `application/octet-stream` **without** `Content-Encoding: gzip`. The browser unpacks these files itself.
- No single-page-app fallback is needed: every page is a real HTML file.

## Security

- The build adds a Content Security Policy to every page as a `<meta>` tag, which GitHub Pages honours, and to `dist/_headers` as an HTTP header.
- Scripts are limited to the site's own files and the hashed inline boot script. Inline styles are allowed.
- GitHub Pages cannot send custom HTTP headers, so the headers in `_headers` (frame blocking, `nosniff`, referrer and permissions policy, caching) apply only on hosts that support them.
- The site makes no requests to other domains.

## Build output

Three.js is kept in its own chunk, so changes to the site do not force browsers to download it again. Sizes from the last verified build:

| File in `dist/static/` | Raw | Gzip |
| --- | ---: | ---: |
| `vendor-three-*.js` | 538.89 kB | 132.36 kB |
| `main-*.js` (home) | 63.87 kB | 24.15 kB |
| `project-page-*.js` | 28.43 kB | 12.41 kB |
| `scene-constants-*.js` (code shared by all pages) | 15.09 kB | 6.15 kB |
| `scene-constants-*.css` (styles shared by all pages) | 26.13 kB | 6.70 kB |
| `main-*.css` | 14.85 kB | 4.06 kB |
| `project-page-*.css` | 9.30 kB | 2.91 kB |

## Testing

`npm test` checks the built files and runs headless Chrome against them:

- Resume URLs, internal links, model files, and the security policy in all five pages
- No debug hooks, `eval`, `innerHTML` or app `console` calls in the bundles
- Theme switch and its persistence, carousel roles, self-hosted fonts, page transitions, browser Back and Forward
- Navigation at phone widths, the education keyboard staying clear of text on wide screens, project pages between 580 and 760 px
- Keyboard part names, the 404 page, and the fallbacks for missing WebGL, model files or scripts
- No page errors, console errors, policy violations or requests to other sites

Last verified in December 2026 on Linux with Node 22 and headless Chrome using software graphics: lint clean, build succeeded, 80 of 80 tests passed, `npm audit` reported 0 vulnerabilities.

Not tested: physical phones and tablets, Firefox, Safari, screen readers, frame rate on real graphics hardware, deployment to Netlify or Cloudflare Pages, and the GitHub Actions run itself.

## Licence

Code: see `LICENSE`. Third-party components: see `LICENSES.txt` and `public/fonts/LICENSE.txt`.
