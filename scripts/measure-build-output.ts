import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { readMeta } from '../lib/data/build-time'

/** out/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

const out = join(process.cwd(), 'out')
const hotelDir = join(out, 'hotel')

type OutputStats = { bytes: number; files: number; hotelHtml: number; hotelBytes: number; html: number }

/**
 * 單一遍歷同時算出五個數字：out/ 總大小與總檔案數、out/hotel/ 底下的 HTML 數與位元組數、
 * 以及整個 out/ 的 HTML 總數。
 *
 * `hotelHtml`／`hotelBytes` 只算 out/hotel/ 底下的內容，`html` 算整個 out/。
 * 這是刻意分開的兩件事：旅宿頁的統計要排除 index.html、404.html 等非旅宿頁面，
 * 混進去會讓「旅宿頁少產生」這種問題被大小掩蓋；而真實路由頁數的統計則需要
 * 整個 out/ 的 HTML 總數，才能反推出扣掉 404 之後的真實路由頁數。
 */
function collectOutputStats(dir: string): OutputStats {
  let bytes = 0
  let files = 0
  let hotelHtml = 0
  let hotelBytes = 0
  let html = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = collectOutputStats(full)
      bytes += nested.bytes
      files += nested.files
      hotelHtml += nested.hotelHtml
      hotelBytes += nested.hotelBytes
      html += nested.html
    } else {
      const size = statSync(full).size
      const isUnderHotelDir = full.startsWith(`${hotelDir}${sep}`)
      const isHtml = entry.name.endsWith('.html')

      bytes += size
      files += 1

      if (isUnderHotelDir) {
        hotelBytes += size
      }

      if (isHtml) {
        html += 1
      }

      if (isHtml && isUnderHotelDir) {
        hotelHtml += 1
      }
    }
  }

  return { bytes, files, hotelHtml, hotelBytes, html }
}

const { bytes, files, hotelHtml, hotelBytes, html } = collectOutputStats(out)
const meta = readMeta()
const expectedHotelPages = meta.totalHotels

console.log(`out/ 總大小：${(bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`out/ 檔案數：${files.toLocaleString('zh-TW')}`)
console.log(`out/hotel/ HTML 頁數：${hotelHtml.toLocaleString('zh-TW')}`)
console.log(`meta.totalHotels：${expectedHotelPages.toLocaleString('zh-TW')}`)

// 分子只取 out/hotel/ 淨重，不是整個 out/，避免縣市頁、data/ 等其他路由把每頁成本灌水。
const perPage = hotelHtml > 0 ? hotelBytes / hotelHtml : 0
console.log(`每個旅宿頁真實成本：${(perPage / 1024).toFixed(1)}KB（僅 out/hotel/ 淨重，不含其他路由攤提）`)
console.log(`out/ 部署總量：${(bytes / 1024 / 1024).toFixed(1)} MB`)

if (hotelHtml !== expectedHotelPages) {
  console.error(
    `out/hotel/ 的 HTML 頁數 ${hotelHtml.toLocaleString('zh-TW')} 與旅宿數 ` +
      `${expectedHotelPages.toLocaleString('zh-TW')} 不一致，有頁面沒產生出來或多產生，不是大小問題`,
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

// 縣市目錄在磁碟上是原文 UTF-8（例如 out/city/雲林縣），不是百分比編碼。
// 這個逐一檢查排在總頁數關係式之前，因為少一個縣市頁一定也會讓總頁數對不上，
// 若總頁數檢查先跑，錯誤訊息只會說「總數不符」而說不出是哪個縣市，診斷價值較低。
const missingCityPages = Object.keys(meta.cityCounts).filter(
  (city) => !existsSync(join(out, 'city', city, 'index.html')),
)

if (missingCityPages.length > 0) {
  console.error(`以下縣市沒有產生頁面：${missingCityPages.join('、')}`)
  process.exit(1)
}

console.log(`縣市頁：${Object.keys(meta.cityCounts).length.toLocaleString('zh-TW')} 個全部存在`)

/**
 * Next.js 為靜態匯出附帶的 404 檔案。它們不是路由表裡的路由，
 * 所以算頁數時要排除。
 */
const NEXT_404_FILES: readonly string[] = [
  join(out, '404.html'),
  join(out, '404', 'index.html'),
  join(out, '_not-found', 'index.html'),
]

const realRoutePages = html - NEXT_404_FILES.filter((path) => existsSync(path)).length

// 1（首頁）+ 縣市頁 + 旅宿頁 + 2（/subsidy 與 /about）
const expectedRoutePages = 1 + Object.keys(meta.cityCounts).length + meta.totalHotels + 2

console.log(`真實路由頁數：${realRoutePages.toLocaleString('zh-TW')}（預期 ${expectedRoutePages.toLocaleString('zh-TW')}）`)

if (realRoutePages !== expectedRoutePages) {
  console.error(
    `真實路由頁數 ${realRoutePages.toLocaleString('zh-TW')} 與預期 ${expectedRoutePages.toLocaleString('zh-TW')} 不符。` +
      `預期值是關係式算出來的（1 + ${Object.keys(meta.cityCounts).length.toLocaleString('zh-TW')} 個縣市 + ` +
      `${meta.totalHotels.toLocaleString('zh-TW')} 家旅宿 + 2），不是寫死的數字。差額通常代表某類路由沒有產生。`,
  )
  process.exit(1)
}

console.log('可行性通過')
