import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { readMeta } from '../lib/data/build-time'

/** out/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

const out = join(process.cwd(), 'out')
const hotelDir = join(out, 'hotel')

type OutputStats = { bytes: number; files: number; hotelHtml: number }

/**
 * 單一遍歷同時算出總大小、總檔案數、以及 out/hotel/ 底下的 HTML 數。
 * 只算 out/hotel/ 底下的 HTML，不算整個 out/，因為 out/ 還有 index.html、
 * 404.html 等非旅宿頁面，混進去會讓「旅宿頁少產生」這種問題被大小掩蓋。
 */
function collectOutputStats(dir: string): OutputStats {
  let bytes = 0
  let files = 0
  let hotelHtml = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = collectOutputStats(full)
      bytes += nested.bytes
      files += nested.files
      hotelHtml += nested.hotelHtml
    } else {
      bytes += statSync(full).size
      files += 1

      if (entry.name.endsWith('.html') && full.startsWith(`${hotelDir}${sep}`)) {
        hotelHtml += 1
      }
    }
  }

  return { bytes, files, hotelHtml }
}

const { bytes, files, hotelHtml } = collectOutputStats(out)
const meta = readMeta()
const expectedHotelPages = meta.totalHotels

console.log(`out/ 總大小：${(bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`out/ 檔案數：${files}`)
console.log(`out/hotel/ HTML 頁數：${hotelHtml}`)
console.log(`meta.totalHotels：${expectedHotelPages}`)

const perPage = hotelHtml > 0 ? bytes / hotelHtml : 0
console.log(`每個旅宿頁平均：${(perPage / 1024).toFixed(1)}KB（含共用 chunk 攤提）`)

if (hotelHtml !== expectedHotelPages) {
  console.error(
    `out/hotel/ 的 HTML 頁數 ${hotelHtml} 與旅宿數 ${expectedHotelPages} 不一致，` +
      `有頁面沒產生出來或多產生，不是大小問題`,
  )
  process.exit(1)
}

// build 時走 fs 讀 data/ 成功，不保證執行時 fetch('/data/...') 也拿得到資料。
// 這兩個檔案是瀏覽器端唯一會讀的資料來源，沒複製到 out/data/ 的話，
// 靜態頁全部正確但地圖與篩選會在瀏覽器裡 404。
if (!existsSync(join(out, 'data', 'index.json')) || !existsSync(join(out, 'data', 'meta.json'))) {
  console.error('out/data/index.json 或 out/data/meta.json 不存在，瀏覽器端會讀不到資料')
  process.exit(1)
}

if (bytes > ESCALATION_BYTES) {
  console.error(
    `out/ 超過 ${ESCALATION_BYTES / 1024 / 1024} MB。停下來找人決定，` +
      `因為退路是把詳細頁改成瀏覽器端渲染，那是架構改動。`,
  )
  process.exit(1)
}

console.log('可行性通過')
