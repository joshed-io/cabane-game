// `pnpm dev`: the API server and Vite's dev server together.
import { spawn } from 'node:child_process';

const env = { ...process.env, API_PORT: process.env.API_PORT ?? '8787' };
const run = (cmd, args, extra = {}) => spawn(cmd, args, { stdio: 'inherit', env: { ...env, ...extra } });

const api = run('node', ['server/index.mjs'], { PORT: env.API_PORT, HOST: '127.0.0.1' });
const web = run('node', ['node_modules/vite/bin/vite.js']);
const stop = () => {
  api.kill();
  web.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
api.on('exit', stop);
web.on('exit', stop);
