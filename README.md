# Udhaya Adhithya Varman — AI Engineer Portfolio

An interactive 3D portfolio built with plain HTML, CSS and JavaScript. Three.js draws one particle cloud that morphs between a robot, a brain, a neural network, a monitor and a keyboard as you scroll. A Projects carousel links to one page per project, each with its own 3D model, an architecture diagram and a write-up.

**Live site:** https://adhithyavar.github.io/Portfolio/ (the path is case-sensitive: `/Portfolio/` works, `/portfolio/` does not)

---

## What is in the repository

```
portfolio/
├── index.html                 GENERATED. The whole portfolio page in one file (CSS and scripts inlined). Deployed as it is.
├── projects/                  GENERATED. One page per project; the Details buttons open them.
├── sitemap.xml                GENERATED. The home page and the project pages.
├── robots.txt                 Crawler rules and the sitemap address.
├── og-image.png               1200 x 630 preview image used when a link is shared (Open Graph, Twitter).
├── apple-touch-icon.png       180 x 180 icon for iOS home screens.
├── favicon.svg, favicon.ico   Browser icons.
├── Udhaya_Adhithya_Varman_Resume.pdf   The resume that the Contact section links to.
├── Adhithya.pdf               The same PDF under a second name, kept so links shared earlier keep working.
├── assets/docs/, assest/docs/ Copies of the two PDFs at the paths earlier versions of this site published ("assest" is
│                              the original spelling). Kept only so old links keep working; delete them if none exist.
├── _headers                   Security headers for hosts that read this file (Netlify, Cloudflare Pages). GitHub Pages ignores it.
├── .nojekyll                  Makes GitHub Pages serve the files as they are.
├── .github/workflows/deploy.yml   Publishes the repository root to GitHub Pages on every push to main. It does not build.
├── LICENSE, LICENSES.txt      MIT licence and third-party notices.
├── package.json               npm scripts for the dev server and the build. No dependencies.
├── index/                     One HTML partial per section (work.html is generated).
├── src/
│   ├── build/                 build.py (the build), projects_data.py (project content), project_render.py (slides,
│   │                          project pages, diagrams, head tags, sitemap), projects_removed.py (archive, not built)
│   ├── css/                   style.css, projects.css (carousel), project-page.css (project pages)
│   └── js/                    app.js (scene and page logic), geometry-data.js (robot and brain geometry),
│                              projects.js (carousel), project-models.js and project-page.js (project pages)
└── docs/                      PROJECT_SLIDES.md (the projects and their pages), 3D_MODELS.md (the 3D models)
```

`index.html`, `projects/*.html`, `index/work.html` and `sitemap.xml` are written by the build. Change the sources and rebuild; edits made to those four are overwritten.

---

## Run it locally

You need Python 3.8 or newer (the build uses only the standard library) and a browser with WebGL.

```bash
cd portfolio
python src/build/build.py        # on Windows: python src\build\build.py
python -m http.server 8080       # or: npm run dev
```

Open http://localhost:8080/index.html. After a rebuild, hard-refresh once (Ctrl+F5).

---

## The build

`python src/build/build.py` (or `npm run build`):

1. Renders the Projects section (`index/work.html`) and one page per project (`projects/<name>.html`) from `src/build/projects_data.py`. Each project page inlines its own styles and scripts; only Three.js comes from the CDN.
2. Writes `sitemap.xml` from the same data.
3. Inlines the style sheets, the section partials and the scripts into `index.html`, and writes the canonical link, Open Graph and Twitter tags into every page's head.

The build stops with a message on a duplicate project id, an unknown 3D model or a literal `</script>` in an inlined script. It deletes only `projects/*.html` files that it generated itself (they carry a marker comment).

---

## Change things

| To change | Edit |
| --- | --- |
| Text of Hero, About, Skills, Education, Contact | `index/<section>.html` |
| A project (slide text, page text, diagram, repository link) | `src/build/projects_data.py` |
| Look and layout | `src/css/style.css`, `src/css/projects.css`, `src/css/project-page.css` |
| The scene and the page logic | `src/js/app.js`, `src/js/projects.js`, `src/js/project-page.js` |
| The site address (canonical link, Open Graph, sitemap) | `SITE_URL` in `src/build/project_render.py`, and the `Sitemap:` line in `robots.txt` |
| The link-preview image | replace `og-image.png` (keep 1200 x 630) |

Always rebuild afterwards. The projects are explained in [docs/PROJECT_SLIDES.md](docs/PROJECT_SLIDES.md) and the 3D models in [docs/3D_MODELS.md](docs/3D_MODELS.md).

---

## Deploy

**GitHub Pages (current setup).** The workflow in `.github/workflows/deploy.yml` uploads the repository root as it is and does not run the build, so commit the generated files together with the sources: `index.html`, `projects/`, `index/work.html` and `sitemap.xml`. In the repository settings, Pages must use "GitHub Actions" as its source.

**Any other static host.** Publish the folder root. `_headers` is read by Netlify and Cloudflare Pages.

---

## Browser support and accessibility

- The geometry is unpacked in the browser with `DecompressionStream`, and the scenes need WebGL, so a current Chrome, Edge, Firefox or Safari is expected. The site was tested in headless Chromium only; other browsers and real devices are untested.
- `prefers-reduced-motion` is honoured: the scenes stay still and the carousel changes slides without animation.
- The carousel works with the keyboard (arrow keys, Tab to the buttons) and by swiping; the 3D panels are decorative (`aria-hidden`) and everything they show is also in the text.
- Layout switches at 1024 px: two columns on wide screens, the model above the text on smaller ones.

---

## Author

**Udhaya Adhithya Varman** — AI Engineer / CSE (AI) graduate

- Email: [udhayaadhithyavarman@gmail.com](mailto:udhayaadhithyavarman@gmail.com)
- Phone: +91 9483215500
- GitHub: https://github.com/AdhithyaVar
- Resume: [Udhaya_Adhithya_Varman_Resume.pdf](Udhaya_Adhithya_Varman_Resume.pdf)

Licence: MIT (see `LICENSE`); third-party notices are in `LICENSES.txt`.
