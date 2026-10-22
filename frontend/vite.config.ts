import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const isolatedDevelopment = process.env.JAAZEX_ISOLATED_DEV === 'true';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: isolatedDevelopment ? '127.0.0.1' : undefined,
    port: isolatedDevelopment ? 3001 : 3000,
    strictPort: isolatedDevelopment,
    fs: isolatedDevelopment ? {
      allow: [resolve(__dirname), resolve(__dirname, '../node_modules')],
      deny: ['**/.env', '**/.env.*', '**/.git/**', '**/*.pem', '**/*.key', '**/.isolated-dev-manifest.local.json'],
    } : undefined,
    proxy: {
      '/api': {
        target: isolatedDevelopment ? 'http://127.0.0.1:5100' : 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
