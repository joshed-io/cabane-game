// Runs scripts/check-level.ts through Vite, which is what finds the widget
// folders (`import.meta.glob`), as it does in the game and in the tests.
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
let code = 1;
try {
  const { main } = await server.ssrLoadModule('/scripts/check-level.ts');
  code = await main(process.argv.slice(2));
} finally {
  await server.close();
}
process.exit(code);
