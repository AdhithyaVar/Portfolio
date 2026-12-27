import { defineConfig } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const RESUME_SOURCE = 'assets/docs/Udhaya_Adhithya_Varman_Resume.pdf';
const RESUME_ALIASES = [
  'Udhaya_Adhithya_Varman_Resume.pdf',
  'Adhithya.pdf',
  'assets/docs/Adhithya.pdf',
  'assets/docs/Udhaya_Adhithya_Varman_Resume.pdf',
];

function resumeAliasesPlugin() {
  const rootDir = import.meta.dirname;
  const srcPath = resolve(rootDir, RESUME_SOURCE);
  return {
    name: 'resume-aliases',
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
        const destPath = resolve(rootDir, 'dist', alias);
        mkdirSync(dirname(destPath), { recursive: true });
        copyFileSync(srcPath, destPath);
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [resumeAliasesPlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
    // Three.js is intentionally kept in a single shared chunk (~135 kB gzipped)
    // cached across index.html and all three project detail pages.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        kg: resolve(import.meta.dirname, 'projects/research-assistant-knowledge-graph.html'),
        agents: resolve(import.meta.dirname, 'projects/multi-agent-research-assistant.html'),
        hand: resolve(import.meta.dirname, 'projects/signbridge-isl-translator.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
        },
      },
    },
  },
});
