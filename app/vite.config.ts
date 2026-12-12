import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      include: ['buffer', 'process'],
      globals: {
        Buffer: true,
        process: true,
      },
    }),
  ],
  // C2 (WebGPU + TSL): every `three` import resolves to the WebGPU build. This is why the old react-three-fiber
  // scenes had to go: the two can't share one bundle. Without WebGPU, three's WebGPURenderer falls back to WebGL2.
  resolve: {
    alias: [
      { find: /^three$/, replacement: 'three/webgpu' },
      { find: 'three/addons', replacement: 'three/examples/jsm' },
    ],
  },
  build: {
    target: 'esnext',
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
});
