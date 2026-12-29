import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Every VITE_ variable is readable by the browser. Only expose public service URLs.
const publicKeys = new Set(['VITE_API_URL']);

export default defineConfig(({ mode }) => {
  const clientEnv = loadEnv(mode, '.', 'VITE_');
  for (const [name, value] of Object.entries(clientEnv)) {
    if (!publicKeys.has(name)) {
      throw new Error('Unexpected VITE_ setting. Keep credentials in backend/.env.');
    }
    if (!value) continue;
    let url: URL;
    try {
      url = new URL(value, 'http://localhost');
    } catch {
      throw new Error('Expected a public API or authentication URL.');
    }
    if (
      !/^(https?:[/][/]|[/](?![/]))/i.test(value) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error('Use a public HTTP(S) URL or path without credentials or query parameters.');
    }
  }
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Cache the React runtime independently of application changes.
          manualChunks: { react: ['react', 'react-dom/client'] },
        },
      },
    },
    preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
    server: {
      proxy: { '/api': 'http://127.0.0.1:8000' },
      port: 5173,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx}', '**/.git/**', '**/backend/**'] },
    },
  };
});
