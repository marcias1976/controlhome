import { defineConfig } from 'vite';

// base './' — aplikacja działa spod dowolnej ścieżki (nginx, podkatalog, reverse proxy).
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  server: { host: true, port: 5174 },
  test: { include: ['tests/**/*.test.ts'] },
});
