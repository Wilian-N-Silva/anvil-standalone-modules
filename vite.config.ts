import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
  build: { rollupOptions: { input: {
    home: resolve(import.meta.dirname, 'index.html'),
    keychain: resolve(import.meta.dirname, 'keychain/index.html'),
    petid: resolve(import.meta.dirname, 'petid/index.html'),
  } } },
});
