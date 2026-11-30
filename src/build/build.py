#!/usr/bin/env python3
"""
Production Portfolio Build Pipeline
Compiles modular source files (index/*.html, src/css/*.css, src/js/*.js)
into a self-contained, zero-dependency production bundle: portfolio/index.html

Projects: index/work.html (the slides) and projects/<slug>.html (one page per project, opened by the
Details button) are GENERATED here from src/build/projects_data.py (content) and
src/build/project_render.py (HTML and diagrams). Each project page carries its own 3D model
(src/js/project-models.js + src/js/project-page.js inlined, three.js from the CDN); the main page keeps its
original neural-network model and does not load the project models. Edit the data file, then run this script
again. The build also writes sitemap.xml (the home page and the project pages). Publish index.html together with the
projects/ folder.
"""

import os
import re
import sys
from html import escape

BUILD_DIR = os.path.dirname(os.path.abspath(__file__))
PORTFOLIO_DIR = os.path.dirname(os.path.dirname(BUILD_DIR))
INDEX_DIR = os.path.join(PORTFOLIO_DIR, "index")
SRC_DIR = os.path.join(PORTFOLIO_DIR, "src")
PROJECTS_DIR = os.path.join(PORTFOLIO_DIR, "projects")

sys.path.insert(0, BUILD_DIR)
sys.dont_write_bytecode = True  # the two helper modules are imported; keep src/build free of __pycache__


def read_text(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read().strip()


def write_text(path, text):
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def inline_script_safe(name, js):
    """A literal </script> inside inline JS would end the tag early and break the page."""
    if re.search(r"</script", js, re.IGNORECASE):
        raise SystemExit("Build stopped: %s contains '</script', which would end the inline script early." % name)
    return js


def is_generated(path, mark):
    """True if the file begins with the marker comment that project_render.py writes into everything it generates."""
    try:
        return mark in read_text(path)[:600]
    except (OSError, UnicodeDecodeError):
        return False


def generate_project_files():
    """Write index/work.html and projects/<slug>.html from the project data. Returns (data, notes)."""
    import projects_data
    import project_render

    notes = []
    projects = projects_data.PROJECTS
    ids = [p["id"] for p in projects]
    if len(ids) != len(set(ids)):
        raise SystemExit("Build stopped: duplicate project ids in projects_data.py: %s" % ids)
    slugs = [project_render.page_slug(p) for p in projects]
    if len(slugs) != len(set(slugs)):
        raise SystemExit("Build stopped: duplicate page names (slug) in projects_data.py: %s" % slugs)
    for p, slug in zip(projects, slugs):
        for key, value in (("id", p["id"]), ("model", p["model"]), ("slug", slug)):
            if not re.fullmatch(r"[a-z][a-z0-9-]*", value):
                raise SystemExit("Build stopped: project %s '%s' may only use lowercase letters, digits and hyphens." % (key, value))

    models_js = read_text(os.path.join(SRC_DIR, "js", "project-models.js"))
    for p in projects:
        if not re.search(r"\b%s:\s*\{\s*name:" % re.escape(p["model"]), models_js):
            raise SystemExit("Build stopped: project '%s' uses 3D model '%s', which is not in src/js/project-models.js." % (p["id"], p["model"]))
        for w in project_render.text_fit_warnings(p["diagram"]) + project_render.diagram_warnings(p["diagram"]):
            notes.append("diagram of '%s': %s" % (p["id"], w))
        if not p.get("repo"):
            notes.append("project '%s' has no public repository yet; its button opens the GitHub profile." % p["id"])

    # The slides (a partial that the bundle includes)
    write_text(os.path.join(INDEX_DIR, "work.html"),
               project_render.render_work(projects_data.INTRO, projects, projects_data.DETAILS_NEW_TAB))

    # One page per project: the style sheet, footer and scripts are inlined (only three.js comes from the CDN).
    page_css = read_text(os.path.join(SRC_DIR, "css", "style.css")) + "\n" + read_text(os.path.join(SRC_DIR, "css", "project-page.css"))
    footer = read_text(os.path.join(INDEX_DIR, "footer.html"))
    page_models_js = inline_script_safe("project-models.js", models_js)
    page_js = inline_script_safe("project-page.js", read_text(os.path.join(SRC_DIR, "js", "project-page.js")))
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    for i, slug in enumerate(slugs):
        write_text(os.path.join(PROJECTS_DIR, slug + ".html"),
                   project_render.render_page(projects_data.INTRO, projects, i, page_css, footer, page_models_js, page_js))

    # sitemap.xml lists the home page and every project page, so it cannot fall out of step with the data.
    write_text(os.path.join(PORTFOLIO_DIR, "sitemap.xml"), project_render.render_sitemap(slugs))

    # Housekeeping: only files this build generated are ever removed (they carry the marker comment).
    for name in sorted(os.listdir(PROJECTS_DIR)):
        path = os.path.join(PROJECTS_DIR, name)
        if name.endswith(".html") and name[:-5] not in slugs and os.path.isfile(path):
            if is_generated(path, project_render.GENERATED_MARK):
                os.remove(path)
                notes.append("removed projects/%s (a generated page for a project that is no longer in the data)" % name)
            else:
                notes.append("projects/%s was not generated by this build; left alone." % name)
    old_partial = os.path.join(INDEX_DIR, "project-details.html")
    if os.path.isfile(old_partial) and is_generated(old_partial, project_render.GENERATED_MARK):
        os.remove(old_partial)
        notes.append("removed index/project-details.html (the old Details pop-up; Details now opens projects/<name>.html)")
    return projects_data, notes


def build():
    print("Building production portfolio bundle...")

    # 0. Generate the slides (index/work.html) and the project pages (projects/<slug>.html) from their data
    projects_data, notes = generate_project_files()

    # 1. Read CSS
    css = read_text(os.path.join(SRC_DIR, "css", "style.css"))
    css += "\n" + read_text(os.path.join(SRC_DIR, "css", "projects.css"))

    # 2. Read HTML Partials
    def read_partial(name):
        return read_text(os.path.join(INDEX_DIR, name))

    header = read_partial("header.html")
    hero = read_partial("hero.html")
    about = read_partial("about.html")
    work = read_partial("work.html")
    skills = read_partial("skills.html")
    education = read_partial("education.html")
    contact = read_partial("contact.html")
    footer = read_partial("footer.html")

    # 3. Read Scripts (order matters: data, carousel, then the main app). The project 3D models are NOT part of the
    #    main page any more: the Projects section shows the original neural-network model, and each project page
    #    draws its own model (see generate_project_files).
    def read_js(name):
        return inline_script_safe(name, read_text(os.path.join(SRC_DIR, "js", name)))

    geom_js = read_js("geometry-data.js")
    projects_js = read_js("projects.js")
    app_js = read_js("app.js")

    # 4. Assemble Bundle
    import project_render
    page_title = "Udhaya Adhithya Varman | AI Engineer"
    page_desc = ("Portfolio of Udhaya Adhithya Varman — AI Engineer specializing in end-to-end GenAI systems, hybrid RAG, "
                 "multi-agent pipelines, and real-time edge computer vision.")
    meta = project_render.head_meta(page_title, page_desc, project_render.SITE_URL)
    title_text, desc_attr = escape(page_title), escape(page_desc, quote=True)

    bundle = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="description" content="{desc_attr}">
<title>{title_text}</title>
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link rel="alternate icon" href="favicon.ico">
{meta}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">
<script>document.documentElement.classList.add('js');</script>
<style>
{css}
</style>
</head>
<body>
<canvas id="bg" aria-hidden="true"></canvas>

{header}

<main>
{hero}
{about}
{work}
{skills}
{education}
{contact}
</main>

{footer}

<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
{geom_js}
</script>
<script>
{projects_js}
</script>
<script>
{app_js}
</script>
</body>
</html>
"""

    out_path = os.path.join(PORTFOLIO_DIR, "index.html")
    write_text(out_path, bundle)

    for note in notes:
        print("  note: " + note)
    n_pages = len(projects_data.PROJECTS)
    mode = "a new tab" if projects_data.DETAILS_NEW_TAB else "the same tab"
    print(f"Project pages: {n_pages} written to projects/ (Details opens them in {mode})")
    print(f"Build complete: {out_path} ({len(bundle)} bytes)")


if __name__ == "__main__":
    build()
