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
  // 它排在 FILTERABLE_FACILITIES 的第 9 項，超過預設顯示的前 5 項，
  // 收在 <details> 裡，要先展開才點得到。
  await page.getByText(/顯示其他 \d+ 項/u).click()
  await page.getByLabel('溫泉設施').check()
  await expect(page.locator(COUNT_LINE)).not.toHaveText('')

  const sharedUrl = page.url()
  const countBeforeReload = await page.textContent(COUNT_LINE)

  expect(sharedUrl).toContain('fac=')

  await page.goto(sharedUrl)
  await waitForIsland(page)

  // 還原網址時已勾的設施在收合區裡，<details> 要自動展開，
  // 不然使用者看不到自己勾了什麼。toBeChecked() 本身不檢查可見性，
  // 所以額外斷言 toBeVisible() 才真的測到自動展開這件事。
  await expect(page.getByLabel('溫泉設施')).toBeVisible()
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

test('名稱搜尋打多個字不會中途失焦', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 用 pressSequentially 而不是 fill：fill 只會發一次 input 事件，測不出
  // 「每次 input 事件都整個重建篩選面板、把使用者正在打的欄位砍掉」這個
  // 迴歸（詳見 render-filters 面板重建與 app.ts 的 render() 邏輯）。
  const nameInput = page.getByPlaceholder('輸入名稱的一部分')
  await nameInput.click()
  await nameInput.pressSequentially('長榮鳳凰', { delay: 100 })

  await expect(nameInput).toHaveValue('長榮鳳凰')
  await expect(nameInput).toBeFocused()
})

test('連續勾選兩個不相關的篩選條件都會生效', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 面板不是每次都重建，勾選設施不會觸發重建，接著勾選業別時，業別的
  // onChange handler 必須讀到「勾完設施之後」的最新篩選狀態，不能讀到面板
  // 建立當下的舊快照，否則後面這個動作會把前面設施的改動蓋掉（見
  // render-filters.ts 用 getFilters() 讀即時狀態、不是收 filters 快照）。
  // 溫泉設施排在前 5 項之外，收在 <details> 裡，要先展開才點得到。
  await page.getByText(/顯示其他 \d+ 項/u).click()
  await page.getByLabel('溫泉設施').check()
  await expect(page.locator(COUNT_LINE)).not.toHaveText('')

  await page.getByRole('checkbox', { name: '旅館' }).check()
  await expect(page.locator(COUNT_LINE)).not.toHaveText('')

  const url = page.url()

  expect(url).toContain('fac=')
  expect(url).toContain('kind=')
})

test('房價輸入無效數字後，欄位顯示會跟著回到清空狀態', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 面板不是每次都重建，所以輸入框顯示值不會自動被重建蓋回去。
  // change handler 必須自己把顯示值 snap 回實際生效的篩選狀態，
  // 否則畫面留著「-5」但網址其實沒有 pmin，變成看得到的謊話。
  const priceMinInput = page.getByPlaceholder('最低')
  await priceMinInput.fill('-5')
  await priceMinInput.blur()

  await expect(priceMinInput).toHaveValue('')
  expect(page.url()).not.toContain('pmin=')
})
