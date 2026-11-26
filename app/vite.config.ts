import { defineConfig } from 'vite';

// Builds the browser scripts into public/assets/ (which Workers Static Assets serves).
// site.js is tiny and loads on every page; the Three.js garden is a separate chunk that
// site.js imports only on /garden, and only when WebGL is there and motion is welcome.
export default defineConfig({
  base: '/assets/',
  publicDir: false,
  build: {
    outDir: 'public/assets',
    emptyOutDir: false, // site.css lives there too
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: { site: 'src/client/site.ts', shed: 'src/client/shed.ts' },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});
