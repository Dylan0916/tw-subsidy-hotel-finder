import { expect, test } from '@playwright/test'

const COUNT_LINE = '[data-explore-list] > p'

/** 等到島嶼把清單蓋出來。伺服器端渲染的 fallback 沒有這個屬性。 */
async function waitForIsland(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })
}

test('篩選條件能透過網址分享並還原', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 溫泉設施是刻意挑的：open data 的原始字串是「溫泉設施」而不是「溫泉」，
  // 寫錯會篩到 0 家，所以這條測試同時守著那個字串。
  await page.getByLabel('溫泉設施').check()
  await expect(page.locator(COUNT_LINE)).not.toHaveText('')

  const sharedUrl = page.url()
  const countBeforeReload = await page.textContent(COUNT_LINE)

  expect(sharedUrl).toContain('fac=')

  await page.goto(sharedUrl)
  await waitForIsland(page)

  await expect(page.getByLabel('溫泉設施')).toBeChecked()
  await expect(page.locator(COUNT_LINE)).toHaveText(countBeforeReload ?? '')
})

test('點地圖上的 pin 會連動到對應的卡片', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 縮小到只剩少量 pin，否則全台視野下全部被群聚，點不到單獨的 pin。
  // 用名稱搜尋比用地圖操作穩定：它不依賴群聚在特定縮放層級的展開行為。
  await page.getByPlaceholder('輸入名稱的一部分').fill('長榮鳳凰')
  await page.waitForTimeout(500)

  const pins = page.locator('[data-explore-map] path.leaflet-interactive')
  await expect(pins.first()).toBeVisible({ timeout: 15_000 })

  await pins.first().click()

  await expect(page.locator('[data-explore-list] [data-focused="true"]')).toHaveCount(1, {
    timeout: 10_000,
  })
})
