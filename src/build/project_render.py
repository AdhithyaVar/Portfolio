"""Renders the Projects section (slides) and one page per project (write-up plus architecture diagram).

build.py calls render_work() and writes the result to index/work.html, then calls render_page() once per
project and writes projects/<slug>.html, and render_sitemap() for sitemap.xml. The Details button on a slide is a
plain link to that page.
Each page also carries a panel for the project's 3D model (project-page.js draws it with project-models.js).
The content lives in projects_data.py; this file only turns it into HTML and inline SVG.
Standard library only.
"""

from html import escape

# ---------------------------------------------------------------- diagram vocabulary

VIEW_W = 440          # SVG viewBox width. Diagrams scroll sideways below 400 px instead of shrinking further.
ROW_PITCH = 78        # vertical distance between node rows
FIRST_ROW_Y = 30      # centre of row 0
LEFT, CENTER, RIGHT = 118, 220, 322      # x of the two-column layout and of the single column


class N:
    """A node. kind: n (plain), io (input/output pill), model (ML model, bold outline),
    store (data store, double outline), ext (separate process or external tool, dashed outline)."""

    KINDS = ("n", "io", "model", "store", "ext")

    def __init__(self, id, label, sub=None, kind="n", x=CENTER, row=0, w=None):
        if kind not in self.KINDS:
            raise ValueError("node %r: unknown kind %r (use one of %s)" % (id, kind, ", ".join(self.KINDS)))
        self.id, self.label, self.sub, self.kind, self.x, self.row = id, label, sub, kind, x, row
        self.w = w if w else (188 if x in (LEFT, RIGHT) else 260)
        self.h = 44 if sub else 34
        self.y = FIRST_ROW_Y + row * ROW_PITCH

    def anchor(self, side):
        return {
            "t": (self.x, self.y - self.h / 2),
            "b": (self.x, self.y + self.h / 2),
            "l": (self.x - self.w / 2, self.y),
            "r": (self.x + self.w / 2, self.y),
        }[side]


class E:
    """An edge from node a (side fa) to node b (side fb).
    via: x of a side channel for l-l / r-r loops. bend: how far below the start the sideways run happens.
    both: arrowheads on both ends. dash: dashed line. lx/ly: nudge the label."""

    def __init__(self, a, b, fa="b", fb="t", label=None, dash=False, via=None, bend=None, both=False, lx=0, ly=0):
        self.a, self.b, self.fa, self.fb = a, b, fa, fb
        self.label, self.dash, self.via, self.bend, self.both, self.lx, self.ly = label, dash, via, bend, both, lx, ly


class Gr:
    """A dashed group frame around some nodes, with a short upper-case title."""

    def __init__(self, id, title, members, pad=10):
        self.id, self.title, self.members, self.pad = id, title, members, pad
        self.x = self.y = self.w = self.h = 0

    def fit(self, nodes):
        ms = [nodes[m] for m in self.members]
        x0 = min(m.x - m.w / 2 for m in ms) - self.pad
        x1 = max(m.x + m.w / 2 for m in ms) + self.pad
        y0 = min(m.y - m.h / 2 for m in ms) - self.pad - 16
        y1 = max(m.y + m.h / 2 for m in ms) + self.pad
        self.x, self.y, self.w, self.h = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0

    def anchor(self, side):
        return {
            "t": (self.x, self.y - self.h / 2),
            "b": (self.x, self.y + self.h / 2),
            "l": (self.x - self.w / 2, self.y),
            "r": (self.x + self.w / 2, self.y),
        }[side]


def _f(v):
    return ("%.1f" % v).rstrip("0").rstrip(".")


def _route(e, a, b):
    """Orthogonal polyline for edge e between shapes a and b. Returns (points, label_xy)."""
    (x1, y1), (x2, y2) = a.anchor(e.fa), b.anchor(e.fb)
    if e.fa == "b" and e.fb == "t":
        if abs(x1 - x2) < 0.5:
            pts = [(x1, y1), (x2, y2)]
            lab = (x1, (y1 + y2) / 2)
        else:
            ym = y1 + (e.bend if e.bend is not None else (y2 - y1) / 2)
            pts = [(x1, y1), (x1, ym), (x2, ym), (x2, y2)]
            lab = (x2, (ym + y2) / 2)
    elif (e.fa, e.fb) in (("r", "l"), ("l", "r")):
        if abs(y1 - y2) < 0.5:
            pts = [(x1, y1), (x2, y2)]
            lab = ((x1 + x2) / 2, y1)
        else:
            xm = (x1 + x2) / 2
            pts = [(x1, y1), (xm, y1), (xm, y2), (x2, y2)]
            lab = (xm, (y1 + y2) / 2)
    elif e.fa == "r" and e.fb == "r":
        vx = e.via if e.via is not None else max(x1, x2) + 16
        pts = [(x1, y1), (vx, y1), (vx, y2), (x2, y2)]
        lab = (vx, (y1 + y2) / 2)
    elif e.fa == "l" and e.fb == "l":
        vx = e.via if e.via is not None else min(x1, x2) - 16
        pts = [(x1, y1), (vx, y1), (vx, y2), (x2, y2)]
        lab = (vx, (y1 + y2) / 2)
    elif e.fa == "b" and e.fb in ("l", "r"):
        pts = [(x1, y1), (x1, y2), (x2, y2)]
        lab = (x1, (y1 + y2) / 2)
    elif e.fa in ("l", "r") and e.fb == "t":
        pts = [(x1, y1), (x2, y1), (x2, y2)]
        lab = ((x1 + x2) / 2, y1)
    else:
        raise ValueError("unsupported edge anchors %s->%s" % (e.fa, e.fb))
    return pts, lab


TITLE_CHAR = 6.2   # estimated width of one group-title character (10px caps with 0.14em spacing)
LABEL_CHAR = 5.4   # estimated width of one edge-label character (10.5px)


def _segments(pts):
    return list(zip(pts[:-1], pts[1:]))


def _hits(seg, box, margin=0.0):
    """Does an axis-aligned segment touch a box (x0, y0, x1, y1)? Exact, because segments are axis-aligned."""
    (x1, y1), (x2, y2) = seg
    bx0, by0, bx1, by1 = box
    return (min(x1, x2) <= bx1 + margin and max(x1, x2) >= bx0 - margin
            and min(y1, y2) <= by1 + margin and max(y1, y2) >= by0 - margin)


def _layout(d):
    """Resolve geometry once for drawing and for the build-time collision check."""
    nodes = {n.id: n for n in d["nodes"]}
    groups = {g.id: g for g in d.get("groups", [])}
    for g in groups.values():
        g.fit(nodes)
    shapes = dict(nodes)
    shapes.update(groups)

    routes = []
    for e in d["edges"]:
        pts, (lx, ly) = _route(e, shapes[e.a], shapes[e.b])
        label = None
        if e.label:
            tx, ty = lx + 6 + e.lx, ly + 4 + e.ly
            label = (tx, ty, (tx, ty - 8, tx + len(e.label) * LABEL_CHAR, ty + 2.5))
        routes.append((e, pts, label))
    segs = [s for _, pts, _ in routes for s in _segments(pts)]

    titles = {}
    for g in groups.values():
        w = len(g.title) * TITLE_CHAR
        x0, x1 = g.x - g.w / 2, g.x + g.w / 2
        base = g.y - g.h / 2 + 15
        # Try left, then centred, then right: the first spot that no edge crosses wins.
        cands = [("start", x0 + 12, x0 + 12), ("middle", g.x, g.x - w / 2), ("end", x1 - 12, x1 - 12 - w)]
        pick, clear = cands[0], False
        for c in cands:
            box = (c[2], base - 9, c[2] + w, base + 3)
            if not any(_hits(s, box, 3) for s in segs):
                pick, clear = c, True
                break
        titles[g.id] = (pick[0], pick[1], base, (pick[2], base - 9, pick[2] + w, base + 3), clear)
    return nodes, groups, shapes, routes, titles


def diagram_warnings(d):
    """Build-time collision check on estimated text boxes: group titles and edge labels against edges and nodes."""
    nodes, groups, shapes, routes, titles = _layout(d)
    warn = []
    segs = [s for _, pts, _ in routes for s in _segments(pts)]
    for g in groups.values():
        if not titles[g.id][4]:
            warn.append("group title %r is crossed by an edge in every position" % g.title)
    for e, pts, label in routes:
        if not label:
            continue
        box = label[2]
        if any(_hits(s, box, 1.0) for s in segs):
            warn.append("edge label %r touches a line" % e.label)
        for n in nodes.values():
            nb = (n.x - n.w / 2, n.y - n.h / 2, n.x + n.w / 2, n.y + n.h / 2)
            if box[0] < nb[2] + 1.5 and box[2] > nb[0] - 1.5 and box[1] < nb[3] + 1.5 and box[3] > nb[1] - 1.5:
                warn.append("edge label %r overlaps node %r" % (e.label, n.label))
        for g in groups.values():
            tb = titles[g.id][3]
            if box[0] < tb[2] and box[2] > tb[0] and box[1] < tb[3] and box[3] > tb[1]:
                warn.append("edge label %r overlaps group title %r" % (e.label, g.title))
    return warn


def render_svg(pid, title, d):
    """Inline SVG for one project's architecture. d = dict(caption, nodes, edges, groups)."""
    nodes, groups, shapes, routes, titles = _layout(d)

    bottom = max(n.y + n.h / 2 for n in nodes.values())
    bottom = max([bottom] + [g.y + g.h / 2 for g in groups.values()]) + 14
    mid = "pd-ar-" + pid
    out = []
    out.append('<svg class="pd-svg" viewBox="0 0 %d %s" role="img" aria-labelledby="pd-t-%s pd-d-%s" '
               'xmlns="http://www.w3.org/2000/svg" focusable="false">' % (VIEW_W, _f(bottom), pid, pid))
    out.append('<title id="pd-t-%s">Architecture of %s</title>' % (pid, escape(title)))
    ordered = sorted(nodes.values(), key=lambda n: (n.row, n.x))
    out.append('<desc id="pd-d-%s">Components from top to bottom: %s.</desc>' % (
        pid, escape("; ".join(n.label + (" (" + n.sub + ")" if n.sub else "") for n in ordered))))
    out.append('<defs><marker id="%s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
               'orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>' % mid)

    for g in groups.values():
        anchor, tx, ty, _, _ = titles[g.id]
        anchor_attr = "" if anchor == "start" else ' text-anchor="%s"' % anchor
        out.append('<g class="grp"><rect x="%s" y="%s" width="%s" height="%s" rx="12"/><text x="%s" y="%s"%s>%s</text></g>' % (
            _f(g.x - g.w / 2), _f(g.y - g.h / 2), _f(g.w), _f(g.h), _f(tx), _f(ty), anchor_attr, escape(g.title)))

    for e, pts, label in routes:
        path = "M" + " L".join("%s %s" % (_f(x), _f(y)) for x, y in pts)
        cls = "edge" + (" dash" if e.dash else "")
        attrs = ' marker-end="url(#%s)"' % mid + (' marker-start="url(#%s)"' % mid if e.both else "")
        out.append('<path class="%s" d="%s"%s/>' % (cls, path, attrs))
        if label:
            out.append('<text class="elbl" x="%s" y="%s">%s</text>' % (_f(label[0]), _f(label[1]), escape(e.label)))

    for n in d["nodes"]:
        x0, y0 = n.x - n.w / 2, n.y - n.h / 2
        r = n.h / 2 if n.kind == "io" else 8
        out.append('<g class="node %s">' % n.kind)
        out.append('<rect x="%s" y="%s" width="%s" height="%s" rx="%s"/>' % (_f(x0), _f(y0), _f(n.w), _f(n.h), _f(r)))
        if n.kind == "store":
            out.append('<rect class="in" x="%s" y="%s" width="%s" height="%s" rx="5"/>' % (_f(x0 + 3), _f(y0 + 3), _f(n.w - 6), _f(n.h - 6)))
        if n.sub:
            out.append('<text class="t" x="%s" y="%s">%s</text>' % (_f(n.x), _f(n.y - 4), escape(n.label)))
            out.append('<text class="s" x="%s" y="%s">%s</text>' % (_f(n.x), _f(n.y + 12), escape(n.sub)))
        else:
            out.append('<text class="t" x="%s" y="%s">%s</text>' % (_f(n.x), _f(n.y + 4.5), escape(n.label)))
        out.append("</g>")
    out.append("</svg>")
    return "".join(out)


def text_fit_warnings(d):
    """Rough width check (characters x average glyph width) so an over-long label is caught at build time."""
    warn = []
    for n in d["nodes"]:
        room = n.w - 18
        if len(n.label) * 7.0 > room:
            warn.append("label too long for its box: %r" % n.label)
        if n.sub and len(n.sub) * 5.5 > room:
            warn.append("sub-label too long for its box: %r" % n.sub)
    return warn


# ---------------------------------------------------------------- slides and pages

GENERATED_MARK = "GENERATED by src/build/project_render.py"
GENERATED = "<!-- %s from src/build/projects_data.py. Edit the data file, not this file. -->" % GENERATED_MARK
SITE_NAME = "Udhaya Adhithya Varman"
SITE_URL = "https://adhithyavar.github.io/Portfolio/"   # the live address: capital P and a trailing slash (GitHub Pages paths are case-sensitive)
OG_IMAGE = "og-image.png"                               # 1200 x 630, in the site root: the preview shown when a link is shared
OG_IMAGE_ALT = ("Udhaya Adhithya Varman, AI Engineer / Generative AI. End-to-end GenAI systems: hybrid RAG, "
                "multi-agent pipelines and edge computer vision.")


def _li(items):
    return "".join("<li>%s</li>" % escape(i) for i in items)


def _tags(items):
    return '<ul class="tags">%s</ul>' % _li(items)


def page_slug(p):
    """File name, without .html, of a project's own page. Defaults to the project id."""
    return p.get("slug") or p["id"]


def _repo_link(intro, p):
    """(href, accessible name, pending) of the 'Check the project' link, shared by the slide and the page."""
    pending = not p.get("repo")
    href = intro["profile_url"] if pending else p["repo"]
    if pending:
        label = "Check the project: %s. The repository is not public yet; this opens my GitHub profile in a new tab." % p["title"]
    else:
        label = "Check the project: %s. Opens the GitHub repository in a new tab." % p["title"]
    return href, label, pending


def head_meta(title, desc, url, root=""):
    """The head tags that tell search engines and link previews what a page is: the canonical address, the touch icon,
    Open Graph and the Twitter card (Twitter falls back to the Open Graph title, description and image).
    url is the page's own absolute address; root is the path from the page to the site root ('' for index.html,
    '../' for the pages in projects/)."""
    return "\n".join([
        '<link rel="canonical" href="%s">' % escape(url, quote=True),
        '<link rel="apple-touch-icon" href="%sapple-touch-icon.png">' % root,
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="%s">' % escape(SITE_NAME, quote=True),
        '<meta property="og:title" content="%s">' % escape(title, quote=True),
        '<meta property="og:description" content="%s">' % escape(desc, quote=True),
        '<meta property="og:url" content="%s">' % escape(url, quote=True),
        '<meta property="og:image" content="%s%s">' % (SITE_URL, OG_IMAGE),
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="%s">' % escape(OG_IMAGE_ALT, quote=True),
        '<meta name="twitter:card" content="summary_large_image">',
    ])


def render_sitemap(slugs):
    """sitemap.xml: the home page and one entry per project page. The address comes from SITE_URL."""
    urls = [SITE_URL] + ["%sprojects/%s.html" % (SITE_URL, s) for s in slugs]
    entries = "".join("  <url>\n    <loc>%s</loc>\n  </url>\n" % escape(u) for u in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<!-- %s. Run src/build/build.py instead of editing this file. -->\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n%s</urlset>\n') % (GENERATED_MARK, entries)


def render_work(intro, projects, details_new_tab=True):
    """The Projects section: intro, carousel and one slide per project. Details is a link to the project's page."""
    n = len(projects)
    slides = []
    for i, p in enumerate(projects, 1):
        href, label, pending = _repo_link(intro, p)
        note = ""
        if pending:
            note = '\n          <p class="ps-note">Repository not public yet. This opens my GitHub profile.</p>'
        if details_new_tab:
            d_attrs = ' target="_blank" rel="noopener"'
            d_label = "Details: %s. Opens the project page in a new tab." % p["title"]
        else:
            d_attrs = ""
            d_label = "Details: %s. Opens the project page." % p["title"]
        slides.append(
            '''        <div class="project-slide{active}" id="project-{id}" data-model="{model}"{status} role="group" aria-roledescription="slide" aria-label="{i} of {n}">
          <p class="ps-eyebrow">{cat}</p>
          <h3>{title}</h3>
          <p class="ps-tag">{tag}</p>
          <ul class="ps-points">{points}</ul>
          {tags}
          <div class="ps-actions">
            <a class="btn sm glass ps-details" href="projects/{slug}.html"{d_attrs} aria-label="{d_label}">Details</a>
            <a class="btn sm glass" href="{href}" target="_blank" rel="noopener noreferrer" aria-label="{label}">Check the project <span aria-hidden="true">&#8599;</span></a>{note}
          </div>
        </div>'''.format(
                id=p["id"], model=p["model"], status=' data-repo-status="pending"' if pending else "", i=i, n=n,
                active=" is-active" if i == 1 else "", slug=page_slug(p), d_attrs=d_attrs, d_label=escape(d_label, quote=True),
                cat=escape(p["category"]), title=escape(p["title"]), tag=escape(p["tagline"]), points=_li(p["points"]),
                tags=_tags(p["tags"]), href=escape(href, quote=True), label=escape(label, quote=True), note=note))
    return '''{generated}
<section id="work">
    <div class="work-intro">
      <p class="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
    <div class="section-grid work-grid">
      <div class="section-content work-content">
        <div class="project-carousel" id="project-carousel" role="region" aria-roledescription="carousel" aria-label="Selected projects">
          <div class="pc-controls">
            <button type="button" class="pc-btn glass" data-pc="prev" aria-label="Previous project"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7"/></svg></button>
            <span class="pc-count" aria-hidden="true">01 / {n:02d}</span>
            <button type="button" class="pc-btn glass" data-pc="next" aria-label="Next project"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7"/></svg></button>
            <div class="pc-dots" role="group" aria-label="Choose a project"></div>
          </div>
          <div class="pc-status" role="status" aria-live="polite"></div>
          <div class="pc-viewport">
{slides}
          </div>
        </div>
      </div>
      <div class="model-slot project-model-slot" data-slot="2" aria-hidden="true"></div>
    </div>
  </section>
'''.format(generated=GENERATED, eyebrow=escape(intro["eyebrow"]), title=escape(intro["title"]), text=escape(intro["text"]),
           slides="\n".join(slides), n=n)


def _page_body(p):
    """The write-up on a project page: lead, architecture diagram, then five sections."""
    d = p["diagram"]
    return '''    <p class="pd-lead">{lead}</p>
    <figure class="pd-fig">
      <div class="pd-scroll" role="region" aria-label="Architecture diagram of {title_attr}" tabindex="0">{svg}</div>
      <figcaption>{caption}<span class="pd-hint"> Scroll sideways to see all of it.</span></figcaption>
    </figure>
    <h2>How it works</h2>
    <ol class="pd-flow">{steps}</ol>
    <h2>Key features</h2>
    <ul class="pd-list">{features}</ul>
    <h2>Built with</h2>
    {stack}
    <h2>Evidence</h2>
    <ul class="pd-list">{evidence}</ul>
    <h2>Known limits</h2>
    <ul class="pd-list">{limits}</ul>'''.format(
        lead=escape(p["lead"]), title_attr=escape(p["title"], quote=True), svg=render_svg(p["id"], p["title"], d),
        caption=escape(d["caption"]), steps=_li(p["steps"]), features=_li(p["features"]), stack=_tags(p["stack"]),
        evidence=_li(p["evidence"]), limits=_li(p["limits"]))


def _pager(projects, index):
    """Previous / next project links at the bottom of a page. Wraps around, like the carousel. Empty for one project."""
    n = len(projects)
    if n < 2:
        return ""

    def link(q, cls, rel, word):
        return ('<a class="pp-pn {cls}" href="{slug}.html" rel="{rel}"><span class="pp-dir">{word}</span>'
                '<span class="pp-name">{title}</span></a>').format(
                    cls=cls, slug=page_slug(q), rel=rel, word=word, title=escape(q["title"]))
    return '  <div class="pp-pager" role="group" aria-label="Other projects">\n    %s\n    %s\n  </div>\n' % (
        link(projects[(index - 1) % n], "pp-prev", "prev", "Previous project"),
        link(projects[(index + 1) % n], "pp-next", "next", "Next project"))


THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"   # the same file the main page loads


def render_page(intro, projects, index, css, footer, models_js="", page_js=""):
    """One complete, self-contained HTML page for projects[index], written to projects/<slug>.html.
    css, models_js and page_js are the texts to inline; footer is the site footer markup. Paths point one level up,
    to the site root. The only outside file is three.js from the CDN; the page reads fine without it (no 3D panel)."""
    p = projects[index]
    href, label, pending = _repo_link(intro, p)
    note = ""
    if pending:
        note = '\n        <p class="pp-note">Repository not public yet. This opens my GitHub profile.</p>'
    return '''<!DOCTYPE html>
{generated}
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="description" content="{desc}">
<title>{title} | {site}</title>
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<link rel="alternate icon" href="../favicon.ico">
{meta}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">
<script>document.documentElement.classList.add('js');</script>
<style>
{css}
</style>
</head>
<body class="pp-body">
<header>
  <b><a class="pp-brand" href="../index.html">UAV</a></b>
  <nav class="glass" aria-label="Project page">
    <a href="../index.html#project-{id}"><span aria-hidden="true">&larr;</span> Back to projects</a>
  </nav>
</header>

<main class="pp">
  <div class="pp-grid">
    <div class="pp-head">
      <p class="eyebrow">Project details &middot; {cat}</p>
      <h1>{title}</h1>
      <p class="pp-tag">{tag}</p>
      <div class="pp-actions">
        <a class="btn sm glass" href="{href}" target="_blank" rel="noopener noreferrer" aria-label="{label}">Check the project <span aria-hidden="true">&#8599;</span></a>{note}
      </div>
    </div>
    <div class="pp-stage" data-pp-stage data-model="{model}" aria-hidden="true"></div>
{body}
  </div>
{pager}</main>

{footer}
<script src="{three}"></script>
<script>
{models_js}
</script>
<script>
{page_js}
</script>
</body>
</html>
'''.format(
        generated=GENERATED, desc=escape(p["tagline"], quote=True), title=escape(p["title"]), site=SITE_NAME, css=css,
        id=p["id"], model=p["model"], cat=escape(p["category"]), tag=escape(p["tagline"]), href=escape(href, quote=True),
        label=escape(label, quote=True), note=note, body=_page_body(p), pager=_pager(projects, index), footer=footer,
        three=THREE_CDN, models_js=models_js, page_js=page_js,
        meta=head_meta("%s | %s" % (p["title"], SITE_NAME), p["tagline"], "%sprojects/%s.html" % (SITE_URL, page_slug(p)), "../"))
