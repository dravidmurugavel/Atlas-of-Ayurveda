import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', timeout: 60_000, retries: 1,
  webServer: { command: `node scripts/build-dist.mjs --target=${process.env.TARGET || 'static'} && node scripts/serve-dist.mjs`, url: 'http://localhost:4173', cwd: '../..', reuseExistingServer: !process.env.CI },
  use: { baseURL: 'http://localhost:4173', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'firefox', use: { browserName: 'firefox' } }],
});
