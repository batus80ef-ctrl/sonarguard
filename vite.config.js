import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // Capacitor Android WebView & static HTTPS compatible
  define: {
    __APP_VERSION_CODE__: JSON.stringify(Number(process.env.GITHUB_RUN_NUMBER || 1)),
    __APP_VERSION_NAME__: JSON.stringify(`1.0.${process.env.GITHUB_RUN_NUMBER || '1'}`),
  },
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 5173,
    allowedHosts: true,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
