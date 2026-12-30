import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e', timeout: 90_000, workers: 1, reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173', viewport: { width: 1280, height: 720 },
    launchOptions: {
      // CHROME_PATH permite usar um Chrome já instalado.
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...(process.env.FAKE_CAMERA ? [`--use-file-for-fake-video-capture=${process.env.FAKE_CAMERA}`] : [])],
    },
  },
  webServer: { command: 'npm run preview', port: 4173, reuseExistingServer: true },
});
