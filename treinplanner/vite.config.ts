/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { nsProxyPlugin } from './server/nsProxy';

export default defineConfig(({ mode }) => {
  // Lege prefix: ook variabelen zonder VITE_ worden ingelezen, maar alleen hier
  // (server-side). Ze komen nooit in de frontend-bundel terecht.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      nsProxyPlugin({
        apiKey: env.NS_API_KEY ?? '',
        demo: (env.NS_DEMO ?? '').toLowerCase() === 'true',
      }),
    ],
    server: { port: 5173, host: true },
    preview: { port: 4173, host: true },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
  };
});
