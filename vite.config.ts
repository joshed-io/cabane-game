import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The client is a static bundle. Everything that talks to Cabane goes through
// the small server in server/index.mjs, at /api on the same origin.
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', sourcemap: true, chunkSizeWarningLimit: 1500 },
  server: {
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.VITE_PORT ?? 5173),
    allowedHosts: true,
    proxy: { '/mcp': `http://127.0.0.1:${process.env.API_PORT ?? 8787}`, '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8787}` },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.mjs'] },
});
