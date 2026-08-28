import { expect, test } from '@playwright/test'

async function waitForIsland(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })
}

test('點 pin 之後被強調的卡片真的畫出外框', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 用名稱搜尋縮到少量 pin，全台視野下 pin 會被群聚而點不到單獨的 pin。
  await page.getByPlaceholder('輸入名稱的一部分').fill('長榮鳳凰')
  await page.waitForTimeout(500)

  const pins = page.locator('[data-explore-map] path.leaflet-interactive')
  await expect(pins.first()).toBeVisible({ timeout: 15_000 })

  await pins.first().click()

  const focused = page.locator('[data-explore-list] [data-focused="true"]')
  await expect(focused).toHaveCount(1, { timeout: 10_000 })

  // 只斷言「有 data-focused」不足以守住這個缺陷：原本那條 outline 因為
  // Astro scoped 樣式加了 scope 標記、而卡片是 JS 建的沒有那個標記，
  // 導致樣式永遠對不上，data-focused 有設但外框根本沒畫出來。
  // 所以要斷言計算出來的 outline 寬度非零。
  // focusCard 在 2,000 毫秒後移除 data-focused（render-list.ts:230），
  // 所以這裡不能先等待再斷言。
  const outline = await focused.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return { width: style.outlineWidth, style: style.outlineStyle }
  })

  // 只斷言寬度不夠：Chromium 對 outline-style: none 回報的 outlineWidth
  // 預設值是 'medium'（3px），不是 '0px'。也就是說即使樣式對不上、
  // 外框根本沒畫出來，outlineWidth 依然回報非零，這條斷言會靜默通過。
  // 所以一定要另外斷言 outline-style 不是 none，才是真的畫出外框。
  expect(outline.width).not.toBe('0px')
  expect(outline.style).not.toBe('none')
})

test('切換深色模式會改變 html 的 data-theme，重新載入後仍保留', async ({ page }) => {
  await page.goto('/about')

  const html = page.locator('html')
  const toggle = page.getByRole('button', { name: /深色|淺色/u })

  // 首次進站沒有存過值，data-theme 不存在，代表跟隨系統。
  await expect(html).not.toHaveAttribute('data-theme', /.+/u)

  await toggle.click()

  const afterFirstClick = await html.getAttribute('data-theme')

  expect(afterFirstClick === 'dark' || afterFirstClick === 'light').toBe(true)

  await page.reload()

  await expect(html).toHaveAttribute('data-theme', afterFirstClick ?? '')
})

test('再按一次會切回另一個主題', async ({ page }) => {
  await page.goto('/about')

  const html = page.locator('html')
  const toggle = page.getByRole('button', { name: /深色|淺色/u })

  await toggle.click()
  const first = await html.getAttribute('data-theme')

  await toggle.click()
  const second = await html.getAttribute('data-theme')

  expect(second).not.toBe(first)
  expect(second === 'dark' || second === 'light').toBe(true)
})
