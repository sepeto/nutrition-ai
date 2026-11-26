import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Carga .env sin dependencias: los tests de integración necesitan DATABASE_URL.
const env: Record<string, string> = {};
for (const line of readFileSync(new URL('./.env', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]!] = m[2]!;
}

export default defineConfig({
  test: {
    include: ['{services,harness,apps/api,apps/web}/tests/**/*.test.ts'],
    env: { ...env, AGENT_MODE: 'mock', LANGFUSE_PUBLIC_KEY: '', LANGFUSE_SECRET_KEY: '' },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
