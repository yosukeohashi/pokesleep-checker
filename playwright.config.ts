// 画面の操作テスト（npm run e2e）。公開の前に GitHub Actions でも毎回動かす
import { defineConfig, devices } from '@playwright/test';

const exe = process.env.PW_CHROME || undefined; // この作業用の環境ではブラウザの場所を指定する
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173/', serviceWorkers: 'block', launchOptions: { executablePath: exe } },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], launchOptions: { executablePath: exe } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 }, launchOptions: { executablePath: exe } } }
  ],
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: !process.env.CI }
});
