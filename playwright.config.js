// The browser tests of the web interface. They run against the build, with a made-up product API
// (apps/frontend/dev/product-api.ts). tests/router/ tests the real one.
// Context7: /microsoft/playwright, "webServer wait stdout"
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'tests/e2e',
	outputDir: 'node_modules/.cache/playwright',
	fullyParallel: true,
	// Playwright counts the cores of the node, and a runner's job has fewer: homelab-ops, docs/services/github-runner.md.
	// Context7: /microsoft/playwright, "TestConfig.workers"
	workers: Number(process.env.OMP_NUM_THREADS) || undefined,
	forbidOnly: Boolean(process.env.CI),
	reporter: 'list',
	use: {
		baseURL: 'http://127.0.0.1:5188',
		locale: 'en-GB',
		timezoneId: 'Europe/Copenhagen',
		// A part that slides open moves its buttons, so a press can start on one and end beside it.
		// Context7: /microsoft/playwright, "TestOptions.reducedMotion"
		reducedMotion: 'reduce'
	},
	webServer: {
		command: 'pnpm --filter @lanvyr/frontend preview --host 127.0.0.1 --port 5188 --strictPort',
		url: 'http://127.0.0.1:5188'
	},
	projects: [
		{
			name: 'desktop',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
		},
		// Chromium in the size of an iPhone, so that CI installs one browser.
		{ name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } }
	]
});
