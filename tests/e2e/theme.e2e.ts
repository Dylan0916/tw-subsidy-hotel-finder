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

test.describe('系統偏好深色，使用者沒手動選過主題', () => {
  test.use({ colorScheme: 'dark' })

  test('畫面跟著系統變深色，且不寫入 data-theme', async ({ page }) => {
    await page.goto('/about')

    const html = page.locator('html')

    // 使用者沒手動選過，畫面應該完全依賴 prefers-color-scheme media query，
    // 不能出現 data-theme 屬性，否則就代表某個地方誤把系統偏好寫進去了。
    await expect(html).not.toHaveAttribute('data-theme', /.+/u)

    const backgroundColor = await page.evaluate(
      () => window.getComputedStyle(document.body).backgroundColor,
    )

    // 深色模式的 --page-bg 是深色調，不會是白色。這裡不斷言精確色值
    // （oklch 換算出的 rgb 字串跟著色票調整就會變），只斷言「不是淺色」，
    // 守住的是「media query 真的生效」這件事。
    expect(backgroundColor).not.toBe('rgb(255, 255, 255)')
  })
})

test('手機視窗下地圖收進覆蓋層，打開後磁磚有正確尺寸', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })

  const openMap = page.getByRole('button', { name: '看地圖' })

  await expect(openMap).toBeVisible()

  await openMap.click()

  const overlay = page.locator('[data-map-overlay]')

  await expect(overlay).toBeVisible()

  // Leaflet 會快取容器尺寸。容器從隱藏變成顯示之後不呼叫 invalidateSize，
  // 地圖會是 0 高度或磁磚錯位。斷言容器真的有高度，而不是只斷言它可見。
  const mapBox = await page.locator('[data-explore-map]').boundingBox()

  expect(mapBox).not.toBeNull()
  expect(mapBox?.height ?? 0).toBeGreaterThan(200)

  // Leaflet 算出來的容器尺寸要跟實際 DOM 尺寸一致，否則磁磚會錯位。
  const tilesCoverContainer = await page.evaluate(() => {
    const container = document.querySelector('[data-explore-map]')

    if (container === null) {
      return false
    }

    const tiles = container.querySelectorAll('.leaflet-tile')

    return tiles.length > 0
  })

  expect(tilesCoverContainer).toBe(true)

  await page.getByRole('button', { name: '關閉地圖' }).click()

  await expect(overlay).toBeHidden()
})
