import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { IndexEntry } from '@/lib/types'

/**
 * 從 data/index.json 挑一家有公告房價的旅宿，不寫死 id 與房價。
 * data/ 每天由 pipeline 重新產生，寫死的 id 遲早會不存在，而那時的失敗
 * 原因會看起來像試算器壞了。
 */
function pickHotelWithPrice(): IndexEntry {
  const entries = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'index.json'), 'utf-8'),
  ) as IndexEntry[]

  const hotel = entries.find((entry) => entry.priceLow !== null && entry.priceLow > 0)

  if (hotel === undefined) {
    throw new Error('data/index.json 裡找不到任何有公告房價的旅宿')
  }

  return hotel
}

test('補助規則頁的試算器算出平日連住兩晚的折抵金額', async ({ page }) => {
  await page.goto('/subsidy/')

  await page.fill('input[name="nightlyRate"]', '1800')
  await page.fill('input[name="checkIn"]', '2026-09-13')
  await page.fill('input[name="checkOut"]', '2026-09-15')

  // 2026-09-13 是週日、09-14 是週一，兩晚都合格且連續。一般地區房價 1800
  // 的兩晚折抵是 800 加 1200。
  await expect(page.locator('[data-calc-output]')).toContainText('最多可折抵 2,000 元')
  await expect(page.locator('[data-calc-output]')).toContainText('自付 1,600 元')
})

test('旅宿詳細頁的試算器預先填入該家的公告房價', async ({ page }) => {
  const hotel = pickHotelWithPrice()

  await page.goto(`/hotel/${hotel.id}/`)

  await expect(page.locator('input[name="nightlyRate"]')).toHaveValue(`${hotel.priceLow}`)
})
