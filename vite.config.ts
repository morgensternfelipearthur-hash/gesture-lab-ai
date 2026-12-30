import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Caminhos relativos: o mesmo build funciona na raiz, em subpasta ou no GitHub Pages.
  base: './',
  plugins: [react(), {
    // O servidor de desenvolvimento usa scripts inline e WebSocket; a política restrita vale no build.
    name: 'csp-only-in-build', apply: 'serve', transformIndexHtml: (h) => h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''),
  }],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ['src/tests/**/*.test.ts'], environment: 'node' },
});
