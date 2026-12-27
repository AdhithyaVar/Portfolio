import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { contentSecurityPolicy } from './vite-plugins/content-security-policy.js';
import { resumeAliases } from './vite-plugins/resume-aliases.js';

export default defineConfig({
  base: './',
  plugins: [resumeAliases(), contentSecurityPolicy()],
  build: {
    target: 'es2020',
    sourcemap: false,
    // Hashed build output gets its own folder so its year-long cache rule in _headers cannot also match
    // the resume copies under /assets/docs/.
    assetsDir: 'static',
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
