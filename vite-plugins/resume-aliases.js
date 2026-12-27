/* The repository holds one resume PDF. The build copies it to the older public URLs so links that were
 * already shared keep working, and the dev server answers those URLs too.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const RESUME_SOURCE = 'assets/docs/Udhaya_Adhithya_Varman_Resume.pdf';
const RESUME_ALIASES = [
  'Udhaya_Adhithya_Varman_Resume.pdf',
  'Adhithya.pdf',
  'assets/docs/Adhithya.pdf',
  'assets/docs/Udhaya_Adhithya_Varman_Resume.pdf',
];

export function resumeAliases() {
  let srcPath;
  let outDir;
  return {
    name: 'resume-aliases',
    configResolved(config) {
      srcPath = resolve(config.root, RESUME_SOURCE);
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const clean = (req.url || '').split('?')[0];
        if (RESUME_ALIASES.some((alias) => clean === `/${alias}`)) {
          if (existsSync(srcPath)) {
            res.setHeader('Content-Type', 'application/pdf');
            res.end(readFileSync(srcPath));
            return;
          }
        }
        next();
      });
    },
    closeBundle() {
      if (!existsSync(srcPath)) {
        throw new Error(`Resume PDF not found: ${RESUME_SOURCE}`);
      }
      for (const alias of RESUME_ALIASES) {
        const destPath = resolve(outDir, alias);
        mkdirSync(dirname(destPath), { recursive: true });
        copyFileSync(srcPath, destPath);
      }
    },
  };
}
