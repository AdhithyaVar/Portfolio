/* Writes the content security policy into the built site: a <meta> tag in every HTML page (the only form
 * GitHub Pages honours) and a header line in _headers (Netlify, Cloudflare Pages). Hashes of the inline
 * scripts are computed from the built files, so editing a script cannot leave a stale hash behind.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const policy = (scriptHashes, extra = []) =>
  [
    "default-src 'self'",
    ["script-src 'self'", ...scriptHashes].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...extra,
  ].join('; ');

const htmlFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name));

/* Scripts the browser would execute from the page itself. JSON-LD data blocks are not executed. */
const inlineScripts = (html) =>
  [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs]) => !/\ssrc=/i.test(attrs) && !/type="application\/ld\+json"/i.test(attrs))
    .map(([, , body]) => body.replace(/\r\n?/g, '\n'));

const sha256 = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

export function contentSecurityPolicy() {
  let outDir;
  return {
    name: 'content-security-policy',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const pages = htmlFiles(outDir).map((file) => ({ file, html: readFileSync(file, 'utf8') }));
        const hashes = [...new Set(pages.flatMap(({ html }) => inlineScripts(html).map(sha256)))];
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy(hashes)}">`;
        for (const { file, html } of pages) {
          const charset = /<meta charset="utf-8">/i;
          if (!charset.test(html)) this.error(`No <meta charset="utf-8"> to place the policy after in ${file}`);
          writeFileSync(file, html.replace(charset, (tag) => `${tag}\n${meta}`));
        }

        const headersFile = resolve(outDir, '_headers');
        const headers = readFileSync(headersFile, 'utf8');
        const allPaths = /^\/\*\r?$/m;
        if (!allPaths.test(headers)) this.error('public/_headers has no "/*" block for the security policy');
        const line = `  Content-Security-Policy: ${policy(hashes, ["frame-ancestors 'none'"])}`;
        writeFileSync(headersFile, headers.replace(allPaths, (block) => `${block}\n${line}`));
      },
    },
  };
}
