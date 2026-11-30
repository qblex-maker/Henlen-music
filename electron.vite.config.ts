import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: { index: resolve('electron/main.ts') }, external: ['node:sqlite'] } },
  },
  preload: {
    build: { rollupOptions: { input: { index: resolve('electron/preload.ts') }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
  },
  renderer: {
    root: '.', base: './', plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': resolve('src') } },
    build: { rollupOptions: { input: resolve('index.html') } },
  },
});