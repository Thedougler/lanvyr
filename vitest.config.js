import { defineConfig } from 'vitest/config';

export default defineConfig({
	// The whole run took 2.5 to 7 s here on 2026-12-24. The limit only ends a run that hangs.
	test: { include: ['tests/**/*.test.ts'], hookTimeout: 60_000, testTimeout: 60_000 }
});
