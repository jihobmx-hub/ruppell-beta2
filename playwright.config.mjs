// 자동 테스트 설정. 실행: npm test  (자세한 설명은 TESTING.md)
import { defineConfig, devices } from '@playwright/test';

const PORT = 8795;
export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  retries: 1,                       // 이 노트북은 백신이 localhost 첫 전송을 끊는 일이 있어 한 번 다시 해 본다
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}/`, channel: 'msedge', locale: 'ko-KR' },   // 따로 브라우저를 내려받지 않고 설치된 Edge 를 쓴다
  webServer: { command: 'node tests/serve.mjs', port: PORT, reuseExistingServer: true, env: { PORT: String(PORT) } },
  projects: [
    { name: 'pc',    testMatch: /(home|build|video-page|video-engine)\.spec\.mjs/, use: { viewport: { width: 1366, height: 768 } } },
    { name: 'phone', testMatch: /(home|video-page)\.spec\.mjs/, use: { ...devices['Pixel 7'], channel: 'msedge', viewport: { width: 360, height: 740 } } },
    // 실제 영상으로 분석·고스트·저장까지 해 보는 긴 테스트. 영상 파일이 필요해서 따로 돌린다: npm run test:video
    { name: 'video-full', testMatch: /video-(full|quality|review4|review5)\.spec\.mjs/, timeout: 15 * 60_000, retries: 0,
      use: { viewport: { width: 1366, height: 768 }, headless: false, launchOptions: { args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] } } },
  ],
});
