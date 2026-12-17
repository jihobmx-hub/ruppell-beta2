// 자동 테스트 설정. 실행: npm test  (자세한 설명은 TESTING.md)
import { defineConfig, devices } from '@playwright/test';

const PORT = 8795;
export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  retries: 1,                       // 이 노트북은 백신이 localhost 첫 전송을 끊는 일이 있어 한 번 다시 해 본다
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}/`, channel: 'msedge', locale: 'ko-KR' },   // 따로 브라우저를 내려받지 않고 설치된 Edge 를 쓴다
  webServer: { command: 'node tests/serve.mjs', port: PORT, reuseExistingServer: false,   // (6차) 남의 서버를 이어 쓰지 않는다: 8795 를 다른 프로그램이 쓰고 있으면 시작할 때 바로 알린다(예전에는 앞 실행이 남긴 서버를 이어 쓰다가 그 서버가 꺼지면서 검사가 도중에 끊겼다)
    env: { PORT: String(PORT) } },
  projects: [
    { name: 'pc',    testMatch: /(home|build|video-page|video-engine)\.spec\.mjs/, use: { viewport: { width: 1366, height: 768 } } },
    { name: 'phone', testMatch: /(home|video-page)\.spec\.mjs/, use: { ...devices['Pixel 7'], channel: 'msedge', viewport: { width: 360, height: 740 } } },
    // 실제 영상으로 분석·고스트·저장까지 해 보는 긴 테스트. 영상 파일이 필요해서 따로 돌린다: npm run test:video
    { name: 'video-full', testMatch: /video-(full|quality|review4|review5|review6|review7)\.spec\.mjs/, timeout: 15 * 60_000, retries: 0,
      use: { viewport: { width: 1366, height: 768 }, headless: false, launchOptions: { args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] } } },
  ],
});
