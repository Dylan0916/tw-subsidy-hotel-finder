import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { readMeta } from '../lib/data/build-time'

/** dist/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

const out = join(process.cwd(), 'dist')
const hotelDir = join(out, 'hotel')

type OutputStats = { bytes: number; files: number; hotelHtml: number; hotelBytes: number; html: number }

/**
 * 單一遍歷同時算出五個數字：dist/ 總大小與總檔案數、dist/hotel/ 底下的 HTML 數與位元組數、
 * 以及整個 dist/ 的 HTML 總數。
 *
 * `hotelHtml`／`hotelBytes` 只算 dist/hotel/ 底下的內容，`html` 算整個 dist/。
 * 這是刻意分開的兩件事：旅宿頁的統計要排除 index.html、404.html 等非旅宿頁面，
 * 混進去會讓「旅宿頁少產生」這種問題被大小掩蓋；而真實路由頁數的統計則需要
 * 整個 dist/ 的 HTML 總數，才能反推出扣掉 404 之後的真實路由頁數。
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
const cityKeys = Object.keys(meta.cityCounts)
const cityCount = cityKeys.length

console.log(`dist/ 部署總量：${(bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`dist/ 檔案數：${files.toLocaleString('zh-TW')}`)
console.log(`dist/hotel/ HTML 頁數：${hotelHtml.toLocaleString('zh-TW')}`)
console.log(`meta.totalHotels：${expectedHotelPages.toLocaleString('zh-TW')}`)

// 分子只取 dist/hotel/ 淨重，不是整個 dist/，避免縣市頁、data/ 等其他路由把每頁成本灌水。
const perPage = hotelHtml > 0 ? hotelBytes / hotelHtml : 0
console.log(`每個旅宿頁真實成本：${(perPage / 1024).toFixed(1)}KB（僅 dist/hotel/ 淨重，不含其他路由攤提）`)

if (hotelHtml !== expectedHotelPages) {
  console.error(
    `dist/hotel/ 的 HTML 頁數 ${hotelHtml.toLocaleString('zh-TW')} 與旅宿數 ` +
      `${expectedHotelPages.toLocaleString('zh-TW')} 不一致，有頁面沒產生出來或多產生，不是大小問題`,
  )
  process.exit(1)
}

// build 時走 fs 讀 data/ 成功，不保證執行時 fetch('/data/...') 也拿得到資料。
// 這兩個檔案是瀏覽器端唯一會讀的資料來源，沒複製到 dist/data/ 的話，
// 靜態頁全部正確但地圖與篩選會在瀏覽器裡 404。
if (!existsSync(join(out, 'data', 'index.json')) || !existsSync(join(out, 'data', 'meta.json'))) {
  console.error('dist/data/index.json 或 dist/data/meta.json 不存在，瀏覽器端會讀不到資料')
  process.exit(1)
}

if (bytes > ESCALATION_BYTES) {
  console.error(
    `dist/ 超過 ${ESCALATION_BYTES / 1024 / 1024} MB。停下來找人決定，` +
      `因為退路是把詳細頁改成瀏覽器端渲染，那是架構改動。`,
  )
  process.exit(1)
}

// 縣市目錄在磁碟上是原文 UTF-8（例如 dist/city/雲林縣），不是百分比編碼。
// 這個逐一檢查排在總頁數關係式之前，因為少一個縣市頁一定也會讓總頁數對不上，
// 若總頁數檢查先跑，錯誤訊息只會說「總數不符」而說不出是哪個縣市，診斷價值較低。
const missingCityPages = cityKeys.filter(
  (city) => !existsSync(join(out, 'city', city, 'index.html')),
)

if (missingCityPages.length > 0) {
  console.error(`以下縣市沒有產生頁面：${missingCityPages.join('、')}`)
  process.exit(1)
}

console.log(`縣市頁：${cityCount.toLocaleString('zh-TW')} 個全部存在`)

/**
 * 抽樣的旅宿詳細頁不可引用任何 JS。這是本次遷移的核心目標，寫成斷言而不是
 * 只寫在 spec 裡，因為只寫在文件裡的目標會被後續計畫悄悄侵蝕。
 *
 * 刻意是逐頁而非全站的檢查：第二份計畫會為地圖頁加入島嶼 JS，全站式的
 * 「dist/ 底下沒有 .js」會因為一個完全正確的理由而失敗。要防的是有人讓
 * 詳細頁載入島嶼 JS，那個錯誤要乘以 4,288 頁。
 */
const sampleHotelDir = readdirSync(hotelDir).sort()[0]

if (sampleHotelDir === undefined) {
  console.error('dist/hotel/ 底下沒有任何目錄，旅宿頁沒有產生')
  process.exit(1)
}

const sampleHtml = readFileSync(join(hotelDir, sampleHotelDir, 'index.html'), 'utf-8')
const sampleJsAssets = [...sampleHtml.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)]
  .map((match) => match[1])
  .filter((asset): asset is string => asset !== undefined && asset.endsWith('.js'))

if (sampleJsAssets.length > 0) {
  console.error(
    `旅宿詳細頁引用了 ${sampleJsAssets.length} 個 JS 檔案：${sampleJsAssets.join('、')}。` +
      `詳細頁必須是零 JS，這個成本要乘以 ${expectedHotelPages.toLocaleString('zh-TW')} 頁。`,
  )
  process.exit(1)
}

console.log(`樣本旅宿頁（${sampleHotelDir}）引用的 JS：0 個`)

/**
 * Astro 為 src/pages/404.astro 產出的檔案。它不是路由表裡的路由，
 * 所以算頁數時要排除。Next.js 時期有三個候選（404.html、404/index.html、
 * _not-found/index.html），Astro 只有一個。
 */
const ASTRO_404_FILES: readonly string[] = [join(out, '404.html')]

const realRoutePages = html - ASTRO_404_FILES.filter((path) => existsSync(path)).length

// 1（首頁）+ 縣市頁 + 旅宿頁 + 2（/subsidy 與 /about）
const expectedRoutePages = 1 + cityCount + meta.totalHotels + 2

console.log(`真實路由頁數：${realRoutePages.toLocaleString('zh-TW')}（預期 ${expectedRoutePages.toLocaleString('zh-TW')}）`)

if (realRoutePages !== expectedRoutePages) {
  console.error(
    `真實路由頁數 ${realRoutePages.toLocaleString('zh-TW')} 與預期 ${expectedRoutePages.toLocaleString('zh-TW')} 不符。` +
      `預期值是關係式算出來的（1 + ${cityCount.toLocaleString('zh-TW')} 個縣市 + ` +
      `${meta.totalHotels.toLocaleString('zh-TW')} 家旅宿 + 2），不是寫死的數字。` +
      `實際頁數比預期少代表某類路由沒有產生；實際頁數比預期多代表 dist/ 有不該存在的頁面` +
      `（例如殘留的舊 build 產物，或有人手動放了檔案進去）。`,
  )
  process.exit(1)
}

console.log('可行性通過')
