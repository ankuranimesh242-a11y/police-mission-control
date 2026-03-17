import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  base: '/police-companion/',
  plugins: [react()],
  server: {
    port: 3004,
    host: '0.0.0.0',
    proxy: {
      '/police-api': {
        target: 'http://127.0.0.1:3003',
        changeOrigin: true,
      },
    },
    // Allow access via Tailscale HTTPS hostname
    allowedHosts: ['sigge-g771jw.tail047146.ts.net'],
  },
});
