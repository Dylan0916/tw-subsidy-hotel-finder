/**
 * 一次性重建 data/index.json，讓它帶上新增的欄位。
 *
 * 不需要重跑爬蟲：toIndexEntry 吃的是 HotelDetail，而 data/city/*.json 就是
 * HotelDetail[]，所以 index.json 是已 commit 資料的純函式。
 *
 * 刻意依照現有 index.json 的 id 順序輸出，不用 readAllHotels() 的順序。
 * 實測（2026-08-28）：保留順序重建的結果與已 commit 的檔案逐字相同，所以加了
 * 欄位之後的 diff 是純粹的「每筆多兩個欄位」，可以逐行審查。用 readAllHotels()
 * 的順序則內容 0 筆不同、順序卻從第 0 筆就不同（它依檔名排序縣市，pipeline
 * 依首次出現順序），會產生大規模重新排序 diff，而下一次真正跑 pipeline 又會
 * 排回來，兩次無意義的 churn。
 *
 * 本腳本用完即可留在 repo 裡：pipeline 之後每天跑都會自己產出帶新欄位的
 * index.json，但保留這個腳本讓「不重跑爬蟲就能重建索引」這件事有可執行的紀錄。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readAllHotels } from '../lib/data/build-time'
import type { IndexEntry } from '../lib/types'
import { toIndexEntry } from './output/build'

const DATA_DIR = join(process.cwd(), 'data')
const INDEX_PATH = join(DATA_DIR, 'index.json')

const hotels = readAllHotels()
const byId = new Map(hotels.map((hotel) => [hotel.id, hotel]))

const committed = JSON.parse(readFileSync(INDEX_PATH, 'utf-8')) as readonly IndexEntry[]

const missing: string[] = []
const rebuilt: IndexEntry[] = []

for (const entry of committed) {
  const hotel = byId.get(entry.id)

  if (hotel === undefined) {
    missing.push(entry.id)
    continue
  }

  rebuilt.push(toIndexEntry(hotel))
}

// 資料漂移要在這裡就爆，而不是靜靜產出一份不完整的索引。
if (missing.length > 0) {
  console.error(
    `以下 ${missing.length} 筆在 data/city/ 底下找不到：${missing.slice(0, 10).join('、')}` +
      `${missing.length > 10 ? ' 等' : ''}。` +
      `data/index.json 與 data/city/ 不同步，請先跑 bun run pipeline。`,
  )
  process.exit(1)
}

const extra = hotels.length - committed.length

if (extra !== 0) {
  console.error(
    `data/city/ 有 ${hotels.length.toLocaleString('zh-TW')} 家，` +
      `data/index.json 有 ${committed.length.toLocaleString('zh-TW')} 筆，相差 ${extra}。` +
      `兩者不同步，請先跑 bun run pipeline。`,
  )
  process.exit(1)
}

await Bun.write(INDEX_PATH, `${JSON.stringify(rebuilt)}\n`)

console.log(`已重建 data/index.json，共 ${rebuilt.length.toLocaleString('zh-TW')} 筆，順序與原檔一致`)
