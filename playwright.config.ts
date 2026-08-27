import { defineConfig, devices } from '@playwright/test'

/**
 * e2e 測試檔一律用 *.e2e.ts，不用 *.spec.ts：bun test 預設會把 *.spec.ts
 * 抓進去當自己的測試檔跑，而 Playwright 的 test API 在 bun test 底下不存在，
 * 整批會失敗。
 *
 * webServer 的 command 包含 build，因為 astro preview 只是把 dist/ 端出來，
 * 它不會自己 build。少了 build 就會測到上一次的產出，而那正是最難發現的
 * 一種綠燈。
 *
 * webServer.env 的 ASTRO_PREVIEW_BACKGROUND：Astro 7.2.8 的 astro preview
 * 會偵測目前殼層是不是 agent（例如 Claude Code），偵測到就自動把伺服器轉成
 * 背景 daemon 並讓 CLI 進程立刻結束，這會被 Playwright 判定成
 * 「Process from config.webServer exited early」而中止測試。這個環境變數
 * 關掉該偵測，讓 preview 維持在前景執行。
 */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4321',
    ...devices['Desktop Chrome'],
    // channel 要放在展開之後：devices['Desktop Chrome'] 目前沒有 channel
    // 欄位，但展開順序決定誰蓋過誰，放前面只是巧合沒事，放後面才是真的保證
    // 用系統 Chrome，不是 Playwright 自帶的 Chromium。
    channel: 'chrome',
  },
  webServer: {
    command: 'bun run build && bun run preview',
    url: 'http://localhost:4321/',
    reuseExistingServer: false,
    timeout: 180_000,
    env: { ASTRO_PREVIEW_BACKGROUND: '1' },
  },
})
