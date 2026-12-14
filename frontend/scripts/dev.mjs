import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { createServer, preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const python = fileURLToPath(new URL(
  process.platform === 'win32' ? '../../backend/.venv/Scripts/python.exe' : '../../backend/.venv/bin/python',
  import.meta.url,
));
if (!existsSync(python)) throw new Error('Set up backend/.venv first. See README.md.');
const api = spawn(
  python,
  ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log'],
  { cwd: root, stdio: 'inherit' },
);
let vite;
let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  api.kill();
  await vite?.close();
  process.exitCode = code;
}
process.once('SIGINT', () => close());
process.once('SIGTERM', () => close());
process.on('exit', () => api.kill());
api.once('exit', () => close(1));
try {
  for (let attempt = 0; attempt < 80 && !closing; attempt++) {
    await pause(250);
    const ready = await fetch('http://127.0.0.1:8000/api/auth/config', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (ready?.ok) break;
    if (attempt === 79) throw new Error('The backend did not start.');
  }
  if (!closing) {
    if (process.argv.includes('--preview')) vite = await preview();
    else {
      vite = await createServer();
      await vite.listen();
    }
    vite.printUrls();
  }
} catch (error) {
  console.error(error.message);
  await close(1);
}
