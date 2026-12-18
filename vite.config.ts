import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset paths: works on GitHub Pages under /2d-sekiro/ and on any static host
  base: './',
  server: { port: 5173, strictPort: false },
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
        lab: new URL('./lab.html', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
      },
    },
  },
});
