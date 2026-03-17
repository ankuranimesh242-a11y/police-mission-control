import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(() => ({
  // Important: this app is served behind Tailscale Serve at /police-mission-control
  base: "/police-mission-control/",
  server: {
    host: "0.0.0.0",
    port: 3002,
    strictPort: true,
    allowedHosts: ["sigge-g771jw.tail047146.ts.net", "100.79.22.116", "localhost"],
    proxy: {
      "/id-scanner": {
        target: "http://127.0.0.1:3003",
        changeOrigin: true,
      },
      // Back-compat route from earlier iterations
      "/handsfree": {
        target: "http://127.0.0.1:3003",
        changeOrigin: true,
      },
      "/translator": {
        target: "http://127.0.0.1:3003",
        changeOrigin: true,
      },
      "/police-api": {
        target: "http://127.0.0.1:3003",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/police-api/, ""),
      },
      // Note: /api currently points elsewhere in Tailscale Serve; keep for legacy local-only calls.
      "/api": {
        target: "http://127.0.0.1:3003",
        changeOrigin: true,
      },
    },
    hmr: {
      overlay: false,
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
