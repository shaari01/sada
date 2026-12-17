import { defineConfig } from '@playwright/test';
// Chromium needs a UTF-8 locale to keep Arabic download file names
if (!process.env.LANG) process.env.LANG = 'C.UTF-8';
if (!process.env.LC_ALL) process.env.LC_ALL = 'C.UTF-8';
export default defineConfig({
  testDir: 'tests/e2e', testIgnore: '**/legacy/**', timeout: 90000, retries: process.env.CI ? 2 : 0, workers: 1, // على خادم النشر: إعادة الاختبار المتعثر مرتين بدل إفشال النشر
  use: { baseURL: 'http://localhost:4173/', trace: 'off', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1366, height: 768 } } },
  ],
});
