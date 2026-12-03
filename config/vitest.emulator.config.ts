import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Testes de integração com o emulador do Firestore; rodam só por `npm run test:emulator`.
// O padrão de nomes (*.emulator.ts) fica fora do `npm test`, que continua sem Java.
process.env.TZ = 'America/Sao_Paulo';
const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root,
  resolve: { alias: { '@': root } },
  test: {
    environment: 'node',
    include: ['src/__emulator__/**/*.emulator.ts'],
    setupFiles: ['src/__emulator__/emulatorGuard.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
