import react from '@vitejs/plugin-react';
import { offline, securityPolicy } from './build/plugins';
import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/** Commit of the build, empty when the sources are not in git. */
function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(process.env['npm_package_version'] ?? ''),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  plugins: [react(), securityPolicy(), offline()],
  worker: { format: 'es' },
  test: {
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/**/*.d.ts'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
