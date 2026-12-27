import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) {
  console.error('No Chrome/Chromium binary found. Set CHROME_PATH and re-run.');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.dat': 'application/octet-stream',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

const headersText = fs.readFileSync(path.join(DIST, '_headers'), 'utf8');
const cspLine = (headersText.match(/Content-Security-Policy:\s*(.+)/) || [])[1]?.trim() || '';

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const isPortfolioPrefix = urlPath === '/Portfolio' || urlPath.startsWith('/Portfolio/');
  const rel = isPortfolioPrefix ? urlPath.slice('/Portfolio'.length) || '/' : urlPath;

  let filePath = path.join(DIST, rel === '/' ? 'index.html' : rel.replace(/^\/+/, ''));
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  let status = 200;
  if (!fs.existsSync(filePath) || rel.includes('missing')) {
    status = 404;
    filePath = path.join(DIST, '404.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = status;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  if (cspLine && ext === '.html') {
    res.setHeader('Content-Security-Policy', cspLine);
  }
  res.end(fs.readFileSync(filePath));
});

const tmpProfile = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'portfolio-smoke-'));
let chrome;
let ws;

const passed = [];
const failed = [];
const assert = (name, cond, detail = '') => {
  if (cond) {
    passed.push(name);
    console.log(`PASS  ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failed.push({ name, detail });
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/Portfolio`;

  // 1. Verify all 4 resume URLs exist and match the single source PDF byte-for-byte
  const resumePaths = [
    '/Udhaya_Adhithya_Varman_Resume.pdf',
    '/Adhithya.pdf',
    '/assets/docs/Adhithya.pdf',
    '/assets/docs/Udhaya_Adhithya_Varman_Resume.pdf',
  ];
  const srcHash = sha256(fs.readFileSync(path.join(ROOT, 'assets/docs/Udhaya_Adhithya_Varman_Resume.pdf')));
  const resumeHashes = [];
  for (const rp of resumePaths) {
    const r = await fetch(`${base}${rp}`);
    const b = Buffer.from(await r.arrayBuffer());
    resumeHashes.push({ rp, status: r.status, match: sha256(b) === srcHash });
  }
  assert(
    'All 4 resume URLs return 200 with identical bytes',
    resumeHashes.every((x) => x.status === 200 && x.match),
    `${resumeHashes.length}/4 matched`
  );

  // 1b. Static build integrity: CSP hash match across all 5 HTML files, object-src 'none', broken relative links
  assert('CSP includes object-src none', /\bobject-src\s+'none'/.test(cspLine), cspLine ? 'present' : 'missing');
  const cspHashMatch = cspLine.match(/'(sha256-[^']+)'/);
  const expectedCspHash = cspHashMatch ? cspHashMatch[1] : '';
  const htmlFiles = [
    'index.html',
    '404.html',
    'projects/research-assistant-knowledge-graph.html',
    'projects/multi-agent-research-assistant.html',
    'projects/signbridge-isl-translator.html',
  ];
  const brokenRefs = [];
  const cspMismatches = [];
  const entryBundleFiles = new Set();
  for (const relHtml of htmlFiles) {
    const absHtml = path.join(DIST, relHtml);
    const htmlDir = path.dirname(absHtml);
    const text = fs.readFileSync(absHtml, 'utf8');
    // Check inline executable script hash matches _headers CSP
    for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const attrs = m[1];
      if (/\bsrc=/.test(attrs) || /application\/ld\+json/i.test(attrs)) continue;
      // The browser reads CRLF as LF before hashing, so hash it the same way.
      const actual = `sha256-${crypto.createHash('sha256').update(m[2].replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}`;
      if (actual !== expectedCspHash) cspMismatches.push(`${relHtml}: ${actual}`);
    }
    // Track actual module entry scripts (exclude modulepreload shared Three.js vendor chunk)
    for (const m of text.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>/gi)) {
      const clean = m[1].split('#')[0].split('?')[0];
      if (!clean || relHtml.endsWith('404.html')) continue;
      const resolved = clean.startsWith('/Portfolio/')
        ? path.join(DIST, clean.slice('/Portfolio/'.length))
        : path.resolve(htmlDir, clean);
      entryBundleFiles.add(path.basename(resolved));
    }
    // Check relative and /Portfolio/ href/src targets exist in dist/
    for (const m of text.matchAll(/\b(?:href|src)="([^"]+)"/gi)) {
      const raw = m[1];
      if (/^(?:https?:|mailto:|tel:|data:|#)/i.test(raw)) continue;
      const clean = raw.split('#')[0].split('?')[0];
      if (!clean) continue;
      const resolved = clean.startsWith('/Portfolio/')
        ? path.join(DIST, clean.slice('/Portfolio/'.length))
        : clean === '/Portfolio'
          ? path.join(DIST, 'index.html')
          : path.resolve(htmlDir, clean);
      const exists =
        fs.existsSync(resolved) &&
        (fs.statSync(resolved).isFile() || fs.existsSync(path.join(resolved, 'index.html')));
      if (!exists) brokenRefs.push(`${relHtml} -> ${raw}`);
    }
  }
  assert(
    'CSP SHA-256 hash matches all 5 built HTML inline scripts',
    Boolean(expectedCspHash) && cspMismatches.length === 0,
    cspMismatches.join(' | ') || `${htmlFiles.length}/5 matched`
  );
  assert(
    'No broken local href/src links across all 5 HTML files',
    brokenRefs.length === 0,
    brokenRefs.join(' | ') || `${htmlFiles.length}/5 clean`
  );

  // The same policy is written into every page, for hosts that ignore _headers (GitHub Pages).
  const metaExpected = cspLine.replace(/;\s*frame-ancestors [^;]+/, '');
  const metaBad = [];
  for (const relHtml of htmlFiles) {
    const text = fs.readFileSync(path.join(DIST, relHtml), 'utf8');
    const metas = [...text.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)];
    const firstScript = text.search(/<script\b/i);
    if (metas.length !== 1 || metas[0][1] !== metaExpected || metas[0].index > firstScript) metaBad.push(relHtml);
  }
  assert('All 5 HTML files carry the same policy in a <meta> before any script', metaExpected !== '' && metaBad.length === 0, metaBad.join(', ') || `${htmlFiles.length}/5`);
  const builtText = [
    ...htmlFiles,
    ...fs.readdirSync(path.join(DIST, 'static')).filter((f) => /\.(css|js)$/.test(f)).map((f) => `static/${f}`),
  ];
  const fontHostRefs = builtText.filter((f) => /fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(path.join(DIST, f), 'utf8')));
  assert('Fonts are self-hosted (no Google Fonts references in the build)', fontHostRefs.length === 0, fontHostRefs.join(', '));

  // 1c. Production bundle hygiene: no debug globals, unsafe DOM sinks, or app console.* calls
  const allJsFiles = fs.readdirSync(path.join(DIST, 'static')).filter((f) => f.endsWith('.js'));
  const debugTokens = ['__debugInfo', '__sceneHold', '__ppStage', '__modelAssetsReady', 'BrainModelData', 'NiwwrdRobotData'];
  const badDebug = [];
  const badSinks = [];
  const badConsole = [];
  for (const jf of allJsFiles) {
    const code = fs.readFileSync(path.join(DIST, 'static', jf), 'utf8');
    for (const tok of debugTokens) {
      if (code.includes(tok)) badDebug.push(`${jf}:${tok}`);
    }
    if (/\.\s*(?:innerHTML|outerHTML)\b|document\.write\b|\beval\s*\(|new\s+Function\b/.test(code)) {
      badSinks.push(jf);
    }
    if (entryBundleFiles.has(jf) && !jf.startsWith('vendor-') && /\bconsole\.(?:log|info|warn|error|debug)\s*\(/.test(code)) {
      badConsole.push(jf);
    }
  }
  assert('No debug globals in production bundles', badDebug.length === 0, badDebug.join(', '));
  assert('No unsafe DOM/eval sinks in production bundles', badSinks.length === 0, badSinks.join(', '));
  assert('No console.* calls in app entry bundles', badConsole.length === 0, badConsole.join(', ') || [...entryBundleFiles].join(', '));

  // 1d. All 6 binary .dat assets return 200 without gzip encoding and decompress to exact expected sizes
  const expectedModels = {
    'brain-vertices.dat': 236376,
    'brain-edges.dat': 313468,
    'robot-positions.dat': 156000,
    'robot-emissive.dat': 26000,
    'contact-hands-pos.dat': 156000,
    'contact-hands-lum.dat': 26000,
  };
  const modelResults = [];
  for (const [file, expectedBytes] of Object.entries(expectedModels)) {
    const r = await fetch(`${base}/models/${file}`);
    const enc = r.headers.get('content-encoding');
    const ctype = r.headers.get('content-type') || '';
    const rawBuf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const ok = r.status === 200 && !enc && ctype.includes('application/octet-stream') && rawBuf.byteLength === expectedBytes;
    modelResults.push({ file, status: r.status, enc, bytes: rawBuf.byteLength, ok });
  }
  assert(
    'All 6 .dat models stream raw gzip and unpack to exact byte counts',
    modelResults.every((m) => m.ok),
    modelResults.every((m) => m.ok) ? `${modelResults.length}/6 verified` : JSON.stringify(modelResults.filter((m) => !m.ok))
  );

  // 2. Launch headless Chrome with software WebGL
  chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu-sandbox',
      '--enable-unsafe-swiftshader',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
      '--remote-debugging-port=0',
      `--user-data-dir=${tmpProfile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`Chrome start timeout: ${buf}`)), 20000);
    chrome.stderr.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chrome.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited ${code}: ${buf}`));
    });
  });

  const debugOrigin = wsUrl.replace(/^ws:\/\//, 'http://').split('/devtools/')[0];
  const target = await (await fetch(`${debugOrigin}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let seq = 0;
  const pending = new Map();
  const pageErrors = [];
  const consoleErrors = [];
  const noWebglConsoleErrors = [];
  const cspViolations = [];
  let inNoWebglTest = false;
  const offSiteRequests = new Set();
  const origin = new URL(base).origin;
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
      return;
    }
    if (msg.method === 'Network.requestWillBeSent') {
      const { url } = msg.params.request;
      if (!url.startsWith(`${origin}/`) && !/^(data|blob|about):/.test(url)) offSiteRequests.add(url);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const ed = msg.params.exceptionDetails;
      const desc = ed?.exception?.description || ed?.exception?.value || ed?.text || 'exception';
      pageErrors.push(`${desc} @ ${ed?.url || ''}:${ed?.lineNumber ?? ''}`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (/Content Security Policy|CSP/i.test(text)) cspViolations.push(text);
      else if (inNoWebglTest && /Error creating WebGL context/i.test(text)) noWebglConsoleErrors.push(text);
      else consoleErrors.push(text);
    }
  };

  const cdp = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evalJs = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`${r.exceptionDetails.text}: ${JSON.stringify(r.exceptionDetails.exception)}`);
    }
    return r.result.value;
  };
  const waitFor = async (expression, timeoutMs = 8000) => {
    const end = Date.now() + timeoutMs;
    let value;
    while (Date.now() < end) {
      try {
        value = await evalJs(expression);
        if (value) break;
      } catch {
        /* execution context replaced mid-navigation: retry */
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    return value;
  };
  const navigateAndWait = async (url, ms = 1200) => {
    await cdp('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, ms));
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Network.enable');

  // 3. Static HTML CSP & JSON-LD checks on home page
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await navigateAndWait(`${base}/`, 1400);

  const homeChecks = await evalJs(`(() => {
    const h1 = document.querySelectorAll('h1').length;
    const ld = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
    const sw = document.querySelector('.ts-btn');
    const vp = document.querySelector('.pc-viewport');
    const logo = document.querySelector('.brand-logo');
    const swNameBefore = sw?.getAttribute('aria-label');
    const swCheckedBefore = sw?.getAttribute('aria-checked');
    sw?.click();
    const swNameAfter = sw?.getAttribute('aria-label');
    const swCheckedAfter = sw?.getAttribute('aria-checked');
    const themeAfter = document.documentElement.dataset.theme;
    sw?.click();
    return {
      h1,
      email: ld.email,
      worksFor: ld.worksFor?.name,
      hasSwitchRole: sw?.getAttribute('role') === 'switch',
      swNameConstant: swNameBefore === 'Dark mode' && swNameAfter === 'Dark mode',
      swToggled: swCheckedBefore === 'true' && swCheckedAfter === 'false' && themeAfter === 'light',
      vpRole: vp?.getAttribute('role'),
      logoLoaded: Boolean(logo && logo.complete && logo.naturalWidth > 0),
    };
  })()`);

  assert('Home page has exactly one h1', homeChecks.h1 === 1);
  assert('JSON-LD email has no mailto: prefix and includes worksFor', homeChecks.email === 'udhayaadhithyavarman@gmail.com' && homeChecks.worksFor === 'Unizen Technologies');
  assert('Theme switch has constant accessible name and toggles state', homeChecks.hasSwitchRole && homeChecks.swNameConstant && homeChecks.swToggled);
  assert('Carousel viewport has valid ARIA group role', homeChecks.vpRole === 'group');
  assert('Header logo loads', homeChecks.logoLoaded);
  const fontsLoaded = await evalJs(`document.fonts.ready.then(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')))])`);
  assert('Self-hosted Jost, Cormorant Garamond and IBM Plex Mono load', ['Jost', 'Cormorant Garamond', 'IBM Plex Mono'].every((n) => fontsLoaded.includes(n)), fontsLoaded.join(', '));

  // 4. Phone navigation menu visibility in BOTH dark and light modes (320..480px: 0 hidden links)
  const sideways = [];
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await evalJs(`document.querySelector('.ts-btn').click()`);
      await new Promise((r) => setTimeout(r, 250));
    }
    for (const w of [320, 360, 375, 390, 412, 430, 451, 465, 480]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 2, mobile: true });
      await new Promise((r) => setTimeout(r, 120));
      const nav = await evalJs(`(() => {
        const n = document.querySelector('nav');
        const nr = n.getBoundingClientRect();
        const hidden = Array.from(n.querySelectorAll('a'))
          .filter((a) => a.getBoundingClientRect().right > nr.right + 1.5)
          .map((a) => a.textContent.trim());
        return { overflow: +(n.scrollWidth - n.clientWidth).toFixed(1), hidden, pageWidth: document.documentElement.scrollWidth };
      })()`);
      if (nav.pageWidth > w) sideways.push(`${theme} ${w}px -> ${nav.pageWidth}px`);
      assert(`Phone nav (${theme}) shows all 6 links at ${w}px`, nav.hidden.length === 0 && nav.overflow <= 0, nav.hidden.length || nav.overflow > 0 ? `hidden: ${nav.hidden.join(',')}, overflow: ${nav.overflow}px` : `overflow: ${nav.overflow}px`);
    }
  }
  assert('Home page does not scroll sideways at phone widths', sideways.length === 0, sideways.join(', '));
  // Return to dark mode after nav checks
  await evalJs(`document.querySelector('.ts-btn').click()`);
  await new Promise((r) => setTimeout(r, 200));

  // 5. Education keyboard model collision/margin verification across 1024..1920px
  for (const [w, h] of [[1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await new Promise((r) => setTimeout(r, 160));
    const kb = await evalJs(`(() => {
      const sec = document.getElementById('education');
      const content = sec.querySelector('.section-content').getBoundingClientRect();
      const slot = sec.querySelector('.model-slot').getBoundingClientRect();
      const DZ = 17.55;
      const visH = 2 * DZ * Math.tan((24 * Math.PI) / 360);
      const visW = visH * (window.innerWidth / window.innerHeight);
      const halfW = 4.35;
      const halfH = 1.55;
      const slotWorldW = (slot.width / window.innerWidth) * visW;
      const slotWorldH = (slot.height / window.innerHeight) * visH;
      const fitScale = Math.min((slotWorldW * 0.88) / (halfW * 2), (slotWorldH * 0.88) / (halfH * 2));
      const rawScale = Math.min(1.08, Math.max(0.42, fitScale));
      const rawX = (((slot.left + slot.width / 2) / window.innerWidth) * 2 - 1) * (visW / 2);
      const pad = Math.max(18, window.innerWidth * 0.015);
      let halfWPx = ((halfW * rawScale) / visW) * window.innerWidth;
      let screenX = ((rawX / (visW / 2) + 1) / 2) * window.innerWidth;
      let finalScale = rawScale;
      const minX = content.right + halfWPx + pad;
      const maxX = window.innerWidth - halfWPx - pad;
      if (screenX < minX || screenX > maxX) {
        const avail = window.innerWidth - pad - (content.right + pad);
        if (avail >= halfWPx * 2) screenX = Math.min(maxX, Math.max(minX, screenX));
        else {
          const maxHalfWPx = Math.max(60, avail / 2);
          finalScale = Math.min(rawScale, Math.max(0.34, ((maxHalfWPx / window.innerWidth) * visW) / halfW));
          screenX = content.right + pad + maxHalfWPx;
        }
      }
      halfWPx = ((halfW * finalScale) / visW) * window.innerWidth;
      screenX = Math.min(window.innerWidth - halfWPx - pad, Math.max(halfWPx + pad, screenX));
      // Projected true keyboard outer edge with front-corner perspective (halfW=4.0145, front z=1.9115)
      const persp = DZ / (DZ - 1.9115 * finalScale);
      const kbHalfPx = ((4.0145 * finalScale * persp) / visW) * window.innerWidth;
      return {
        scale: +finalScale.toFixed(3),
        clearLeft: +((screenX - kbHalfPx) - content.right).toFixed(1),
        clearRight: +(window.innerWidth - (screenX + kbHalfPx)).toFixed(1),
      };
    })()`);
    assert(`Education keyboard clear margin at ${w}x${h}`, kb.clearLeft >= 18 && kb.clearRight >= 18, `left=${kb.clearLeft}px, right=${kb.clearRight}px, scale=${kb.scale}`);
  }

  // 6. Session theme persistence across project pages + home (resets to dark when tab closes)
  await evalJs(`document.querySelector('.ts-btn').click()`); // switch home -> light
  await new Promise((r) => setTimeout(r, 150));
  await navigateAndWait(`${base}/projects/research-assistant-knowledge-graph.html`, 700);
  const persistedLight = await evalJs(`({ theme: document.documentElement.dataset.theme, checked: document.querySelector('.ts-btn')?.getAttribute('aria-checked') })`);
  assert('Light theme persists when opening a project page', persistedLight.theme === 'light' && persistedLight.checked === 'false', JSON.stringify(persistedLight));
  await navigateAndWait(`${base}/projects/multi-agent-research-assistant.html`, 500);
  const persistedLight2 = await evalJs(`document.documentElement.dataset.theme`);
  assert('Light theme persists across sibling project pages', persistedLight2 === 'light');
  await evalJs(`document.querySelector('.ts-btn').click()`); // switch back -> dark
  await new Promise((r) => setTimeout(r, 150));
  await navigateAndWait(`${base}/`, 500);
  const persistedDark = await evalJs(`document.documentElement.dataset.theme`);
  assert('Switching back to dark persists on return to home', persistedDark === 'dark');

  // Verify "Back to projects" plays the bottom-to-top logo curtain and lands directly at #project-kg
  await navigateAndWait(`${base}/projects/research-assistant-knowledge-graph.html`, 700);
  await evalJs(`document.querySelector('nav a').click()`);
  // Sample as soon as the home page has loaded, then wait for the curtain to finish.
  const jumpInstant = (await waitFor(`location.hash === '#project-kg' && !document.querySelector('.pp-stage') && document.readyState === 'complete' && { scrollY: Math.round(window.scrollY), hash: location.hash }`)) || {};
  await waitFor(`!document.getElementById('pt-veil') && !document.documentElement.classList.contains('pt-curtain-on') && !document.documentElement.classList.contains('hash-jump')`);
  const jumpSettled = await evalJs(`({ hashJumpLeft: document.documentElement.classList.contains('hash-jump'), curtainLeft: document.documentElement.classList.contains('pt-curtain-on'), veilLeft: Boolean(document.getElementById('pt-veil')), scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior })`);
  assert('Back to projects lands immediately at #project-kg', jumpInstant.hash === '#project-kg' && jumpInstant.scrollY > 1500 && !jumpSettled.hashJumpLeft && !jumpSettled.curtainLeft && !jumpSettled.veilLeft && jumpSettled.scrollBehavior === 'smooth', JSON.stringify({ ...jumpInstant, ...jumpSettled }));

  // Verify browser Back & Forward buttons replay the cinematic curtain transition (bfcache or cold back_forward)
  await navigateAndWait(`${base}/`, 700);
  await evalJs(`(() => {
    document.getElementById('work').scrollIntoView({ behavior: 'instant', block: 'start' });
    window.__bfCheck = null;
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      requestAnimationFrame(() => {
        const v = document.getElementById('pt-veil');
        window.__bfCheck = {
          persisted: true,
          veilOn: Boolean(v),
          veilClass: v ? v.className : '',
          exitingLeft: document.documentElement.classList.contains('pt-exiting'),
        };
      });
    });
    document.querySelector('#project-kg a.ps-details').click();
  })()`);
  await waitFor(`location.pathname.endsWith('research-assistant-knowledge-graph.html') && Boolean(document.querySelector('.pp-stage')) && !document.getElementById('pt-veil')`, 4500);
  const hist = await cdp('Page.getNavigationHistory');
  const prevEntry = hist.entries[hist.currentIndex - 1];
  const currEntry = hist.entries[hist.currentIndex];
  await cdp('Page.navigateToHistoryEntry', { entryId: prevEntry.id });
  const backSeen = await waitFor(`(() => {
    const v = document.getElementById('pt-veil');
    const c = window.__bfCheck;
    if (c && c.veilOn) return { mode: 'bfcache', ...c };
    const nt = performance.getEntriesByType && performance.getEntriesByType('navigation')[0]?.type;
    if (nt === 'back_forward' && (v || document.documentElement.classList.contains('pt-curtain-on') || document.documentElement.classList.contains('pt-revealing'))) {
      return { mode: 'reload', veilOn: Boolean(v), veilClass: v ? v.className : '', curtainOn: document.documentElement.classList.contains('pt-curtain-on') };
    }
    return false;
  })()`, 3000);
  await waitFor(`!document.getElementById('pt-veil') && !document.documentElement.classList.contains('pt-curtain-on') && !document.documentElement.classList.contains('pt-revealing') && !document.documentElement.classList.contains('pt-exiting')`, 4000);
  const backClean = await evalJs(`!document.getElementById('pt-veil') && !document.documentElement.classList.contains('pt-curtain-on') && !document.documentElement.classList.contains('pt-revealing') && !document.documentElement.classList.contains('pt-exiting')`);
  assert('Browser Back replays logo curtain transition and cleans up', Boolean(backSeen && backSeen.veilOn && !backSeen.exitingLeft && backClean), JSON.stringify(backSeen));

  // Verify browser Forward button also replays the curtain onto the project page
  await cdp('Page.navigateToHistoryEntry', { entryId: currEntry.id });
  const fwdSeen = await waitFor(`(() => {
    const v = document.getElementById('pt-veil');
    return v ? { veilOn: true, veilClass: v.className } : false;
  })()`, 3000);
  await waitFor(`!document.getElementById('pt-veil') && !document.documentElement.classList.contains('pt-curtain-on') && !document.documentElement.classList.contains('pt-revealing')`, 4000);
  const fwdClean = await evalJs(`!document.getElementById('pt-veil') && !document.documentElement.classList.contains('pt-curtain-on') && !document.documentElement.classList.contains('pt-revealing')`);
  assert('Browser Forward replays logo curtain transition and cleans up', Boolean(fwdSeen && fwdSeen.veilOn && fwdClean), JSON.stringify(fwdSeen));

  // 7. All 3 project pages + .pp-stage overflow clipping at 580..760px in BOTH dark and light modes
  const projectSlugs = [
    'research-assistant-knowledge-graph.html',
    'multi-agent-research-assistant.html',
    'signbridge-isl-translator.html',
  ];
  for (const slug of projectSlugs) {
    await navigateAndWait(`${base}/projects/${slug}`, 700);
    for (const theme of ['dark', 'light']) {
      await evalJs(`if (document.documentElement.dataset.theme !== '${theme}') document.querySelector('.ts-btn').click()`);
      await new Promise((r) => setTimeout(r, 200));
      for (const w of [580, 640, 720, 760]) {
        await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 2, mobile: true });
        await new Promise((r) => setTimeout(r, 90));
        const ov = await evalJs(`(() => {
          const s = document.querySelector('.pp-stage');
          return { overflow: getComputedStyle(s).overflow, docOverflow: document.documentElement.scrollWidth - window.innerWidth };
        })()`);
        assert(`${slug} (${theme}) stage clips glow at ${w}px`, (ov.overflow === 'clip' || ov.overflow === 'hidden') && ov.docOverflow <= 0, `overflow=${ov.overflow}, docOverflow=${ov.docOverflow}`);
      }
    }
  }

  // 7b. Part names from the keyboard: focus the model, arrow to a part, Escape hides it.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await navigateAndWait(`${base}/projects/signbridge-isl-translator.html`, 700);
  const press = async (key, windowsVirtualKeyCode) => {
    await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode });
  };
  const focusable = await evalJs(`(() => {
    const s = document.querySelector('[data-pp-stage]');
    s.scrollIntoView({ behavior: 'instant', block: 'center' });
    s.focus();
    return document.activeElement === s && Boolean(s.getAttribute('aria-label')) && !s.hasAttribute('aria-hidden');
  })()`);
  let spoken = '';
  for (const end = Date.now() + 20000; !spoken && Date.now() < end; ) {
    await press('ArrowRight', 39); // ignored until the model has formed
    await new Promise((r) => setTimeout(r, 250));
    spoken = await evalJs(`document.querySelector('.pp-tip[data-on="1"]') ? document.querySelector('.pp-live').textContent : ''`);
  }
  assert('Arrow keys name the parts of the focused 3D model', focusable && /\. Part 1 of \d+\.$/.test(spoken), spoken || 'no label');
  await press('Escape', 27);
  assert('Escape hides the part name', await evalJs(`document.querySelector('.pp-tip').getAttribute('data-on') === '0'`));

  // 8. Nested 404 page (/Portfolio/projects/missing-page.html)
  await navigateAndWait(`${base}/projects/missing-page.html`, 600);
  const notFound = await evalJs(`(() => {
    const img = document.querySelector('.brand-404');
    const back = document.querySelector('main a');
    return {
      imgSrc: img?.getAttribute('src'),
      imgLoaded: Boolean(img && img.complete && img.naturalWidth > 0),
      backHref: back?.getAttribute('href'),
    };
  })()`);
  assert('Nested 404 loads logo and links back to /Portfolio/', notFound.imgLoaded && notFound.backHref === '/Portfolio/', JSON.stringify(notFound));

  // 9. Graceful degradation: DecompressionStream unavailable
  const dsScript = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.DecompressionStream;' });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await navigateAndWait(`${base}/`, 900);
  const fallbackOk = await evalJs(`(() => ({
    titlePresent: Boolean(document.querySelector('h1')?.textContent.trim()),
    projectsPresent: document.querySelectorAll('.project-slide').length === 3,
    canvasRemoved: !document.getElementById('bg'),
  }))()`);
  assert('Page stays readable without DecompressionStream', fallbackOk.titlePresent && fallbackOk.projectsPresent && fallbackOk.canvasRemoved);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: dsScript.identifier });

  // 10. Graceful degradation: missing .dat model assets (HTTP 404)
  const missScript = await cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const orig = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const u = typeof input === 'string' ? input : (input?.url || '');
        if (u.includes('/models/') && u.endsWith('.dat')) {
          return Promise.resolve(new Response('Not found', { status: 404 }));
        }
        return orig(input, init);
      };
    })();`,
  });
  await navigateAndWait(`${base}/`, 900);
  const missingModelOk = await evalJs(`(() => ({
    titlePresent: Boolean(document.querySelector('h1')?.textContent.trim()),
    projectsPresent: document.querySelectorAll('.project-slide').length === 3,
    canvasRemoved: !document.getElementById('bg'),
  }))()`);
  assert('Page stays readable when model .dat assets 404', missingModelOk.titlePresent && missingModelOk.projectsPresent && missingModelOk.canvasRemoved);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: missScript.identifier });

  // 11. Graceful degradation: WebGL unavailable
  inNoWebglTest = true;
  const noGlScript = await cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: 'HTMLCanvasElement.prototype.getContext = function() { return null; };',
  });
  await navigateAndWait(`${base}/`, 900);
  const noGlOk = await evalJs(`(() => ({
    titlePresent: Boolean(document.querySelector('h1')?.textContent.trim()),
    projectsPresent: document.querySelectorAll('.project-slide').length === 3,
    canvasRemoved: !document.getElementById('bg'),
  }))()`);
  inNoWebglTest = false;
  assert('Page stays readable without WebGL', noGlOk.titlePresent && noGlOk.projectsPresent && noGlOk.canvasRemoved, noWebglConsoleErrors.length ? `handled (${noWebglConsoleErrors.length} expected Three.js init msg)` : 'handled');
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: noGlScript.identifier });

  // 12. Curtain failsafe: a blocked script bundle must not leave the page hidden
  await navigateAndWait(`${base}/`, 500);
  await cdp('Network.enable');
  await cdp('Network.setBlockedURLs', { urls: ['*.js'] });
  await evalJs(`sessionStorage.setItem('uav-nav', '1')`);
  await navigateAndWait(`${base}/`, 5600);
  const failsafe = await evalJs(`({ curtain: document.documentElement.classList.contains('pt-curtain-on'), body: getComputedStyle(document.body).visibility })`);
  assert('Page shows itself if the script bundle fails behind the curtain', failsafe.curtain && failsafe.body === 'visible', JSON.stringify(failsafe));
  await cdp('Network.setBlockedURLs', { urls: [] });
  await evalJs(`sessionStorage.removeItem('uav-nav')`);

  assert('No requests to other sites', offSiteRequests.size === 0, [...offSiteRequests].join(' | '));
  assert('No uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  assert('No CSP violations', cspViolations.length === 0, cspViolations.join(' | '));
  assert('No console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill('SIGTERM');
  server.close();
  try {
    fs.rmSync(tmpProfile, { recursive: true, force: true });
  } catch {
    /* ignore cleanup race */
  }
}

console.log(`\nSmoke tests: ${passed.length} passed, ${failed.length} failed.`);
process.exit(failed.length ? 1 : 0);
