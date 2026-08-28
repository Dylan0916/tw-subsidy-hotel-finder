import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { readMeta } from '../lib/data/build-time'

/** dist/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

const out = join(process.cwd(), 'dist')

/**
 * 詳細頁的 JS 預算。
 *
 * 這裡刻意不再是「零 JS」：spec §9.3 要求詳細頁有帶入該家房價的試算器，
 * 試算器要能輸入就一定要 JS。改成三條可量測的界線，擋的還是同一件事，
 * 也就是有人讓 4,288 頁載入不該載入的東西。
 *
 * 上限設成實測值的兩倍餘裕。超過代表有人把大東西 import 進試算器島嶼，
 * 例如整個 index.json 的型別以外的執行期資料，或第二份計畫的地圖程式庫。
 */
const DETAIL_JS_BUDGET_BYTES = 12 * 1024

/**
 * 允許出現在詳細頁的 chunk 檔名前綴。Astro 用元件檔名當 chunk 名稱，
 * 所以這個前綴等於「詳細頁只能載入試算器島嶼」。第二份計畫的地圖島嶼
 * 若被掛錯位置，檔名會是別的，這條就會擋下來。
 */
const DETAIL_JS_CHUNK_PREFIX = 'SubsidyCalculator.astro'

/**
 * 首頁與縣市頁的 JS 預算。
 *
 * 這兩類頁面合理地載入地圖島嶼。實測（2026-08-28）Leaflet 加 markercluster
 * 打包後是 183,904 bytes，加上應用程式碼與試算器不會超過這個上限太多。
 * 上限設成實測值加餘裕，超過代表有人把大東西 import 進島嶼。
 *
 * 本常數必須在實作時依實際量測結果設定，不要照抄一個猜的數字。
 */
const EXPLORE_JS_BUDGET_BYTES = 320 * 1024

/**
 * 允許出現在首頁與縣市頁的 chunk 檔名前綴。
 * Astro 用元件檔名當 chunk 名稱，所以這是「這兩類頁面只能載入這兩個島嶼」。
 */
const EXPLORE_JS_CHUNK_PREFIXES: readonly string[] = ['ExploreApp.astro', 'SubsidyCalculator.astro']

/**
 * 全部 CSS 的 gzip 上限。
 *
 * CSS 是每一頁都會載入的成本，包含 4,288 個詳細頁。JS 有預算但 CSS 沒有的話，
 * 有人把整套 Tailwind utility 全部具體化、或引入第二套樣式庫，不會有任何警告。
 *
 * 實測（2026-08-28）全部 CSS 檔案 gzip 後共 7,632 bytes，上限設成兩倍餘裕，
 * 與 DETAIL_JS_BUDGET_BYTES 的做法一致。
 */
const CSS_BUDGET_GZIP_BYTES = 15264

function listExternalJsAssets(html: string): string[] {
  return [...html.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)]
    .map((match) => match[1])
    .filter((asset): asset is string => asset !== undefined && asset.endsWith('.js'))
}

/**
 * 有內容的內嵌 module script。帶 src 的不算，那是外部 chunk 的引用。
 *
 * 這條要擋的是 Astro 的預設行為：小的 script 會被整份寫進 HTML，而詳細頁有
 * 4,288 頁，內嵌等於複製 4,288 份且瀏覽器無法跨頁快取。
 * astro.config.mjs 的 assetsInlineLimit: 0 關掉了它，這個函式負責確認它
 * 沒有被改回來。
 */
function countInlineModuleScripts(html: string): number {
  return [...html.matchAll(/<script\b([^>]*)>/gu)].filter((match) => {
    const attributes = match[1] ?? ''

    return attributes.includes('type="module"') && !attributes.includes('src=')
  }).length
}

/**
 * 有內容且不帶 type="module" 的內嵌 script。
 *
 * 這條補的是 countInlineModuleScripts 的盲點：它只算 type="module" 的，
 * 而 Astro 的 is:inline 產出的是不帶 type 的純 <script>，現行檢查完全
 * 看不到。不處理的話 /about 明明有主題那段 inline JS，報告仍會印出
 * 「0 個」，那是謊話。
 */
function countInlineClassicScripts(html: string): number {
  return [...html.matchAll(/<script\b([^>]*)>/gu)].filter((match) => {
    const attributes = match[1] ?? ''

    return !attributes.includes('type="module"') && !attributes.includes('src=')
  }).length
}

/**
 * 每一頁都應該剛好有一段不帶 type 的內嵌 script，就是 BaseLayout 的主題那段。
 *
 * 多了代表有人又塞了 inline script 進 BaseLayout，那個成本要乘以 4,314 頁。
 * 少了代表防閃屏的 script 不見了，深色模式會閃一下錯的顏色。
 */
const EXPECTED_INLINE_CLASSIC_SCRIPTS = 1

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
 * 抽樣的旅宿詳細頁的 JS 界線。刻意是逐頁而非全站的檢查：/subsidy 與第二份
 * 計畫的地圖頁都會合理地載入 JS，全站式的檢查會因為一個完全正確的理由而失敗。
 * 要防的是有人讓詳細頁載入不該載入的東西，那個成本要乘以 4,288 頁。
 */
const sampleHotelDir = readdirSync(hotelDir).sort()[0]

if (sampleHotelDir === undefined) {
  console.error('dist/hotel/ 底下沒有任何目錄，旅宿頁沒有產生')
  process.exit(1)
}

const sampleHtml = readFileSync(join(hotelDir, sampleHotelDir, 'index.html'), 'utf-8')
const inlineModuleScripts = countInlineModuleScripts(sampleHtml)

if (inlineModuleScripts > 0) {
  console.error(
    `旅宿詳細頁有 ${inlineModuleScripts} 個內嵌的 module script。內嵌的 JS 會被複製到` +
      `每一頁，${expectedHotelPages.toLocaleString('zh-TW')} 頁就是複製同樣多份，` +
      `而且瀏覽器無法跨頁快取。檢查 astro.config.mjs 的 vite.build.assetsInlineLimit 是否為 0。`,
  )
  process.exit(1)
}

const sampleJsAssets = listExternalJsAssets(sampleHtml)

// 詳細頁現在一定要有試算器島嶼，所以下限與上限都要查：0 個代表試算器整個
// 消失（spec §9.3 的要求沒被滿足），2 個以上代表多載入了不該有的東西。
if (sampleJsAssets.length !== 1) {
  console.error(
    `旅宿詳細頁引用了 ${sampleJsAssets.length} 個 JS chunk：${sampleJsAssets.join('、') || '（無）'}。` +
      `詳細頁應該剛好載入試算器島嶼一個，不多不少。`,
  )
  process.exit(1)
}

const unexpectedChunks = sampleJsAssets.filter((asset) => !asset.startsWith(DETAIL_JS_CHUNK_PREFIX))

if (unexpectedChunks.length > 0) {
  console.error(
    `旅宿詳細頁引用了不該出現的 chunk：${unexpectedChunks.join('、')}。` +
      `詳細頁只允許前綴為 ${DETAIL_JS_CHUNK_PREFIX} 的 chunk，也就是試算器島嶼。`,
  )
  process.exit(1)
}

const sampleJsBytes = sampleJsAssets.reduce(
  (sum, asset) => sum + statSync(join(out, '_astro', asset)).size,
  0,
)

console.log(
  `樣本旅宿頁（${sampleHotelDir}）的 JS：${sampleJsAssets.length} 個 chunk，` +
    `共 ${(sampleJsBytes / 1024).toFixed(1)}KB（上限 ${(DETAIL_JS_BUDGET_BYTES / 1024).toFixed(0)}KB）`,
)

if (sampleJsBytes > DETAIL_JS_BUDGET_BYTES) {
  console.error(
    `旅宿詳細頁的 JS 共 ${sampleJsBytes.toLocaleString('zh-TW')} bytes，` +
      `超過上限 ${DETAIL_JS_BUDGET_BYTES.toLocaleString('zh-TW')} bytes。` +
      `這個成本要乘以 ${expectedHotelPages.toLocaleString('zh-TW')} 頁的下載與解析。`,
  )
  process.exit(1)
}

/**
 * /about 沒有任何互動，不該有 JS。這條與詳細頁那組分開檢查，因為它擋的是
 * 另一種退化：有人把島嶼掛進 BaseLayout，那會讓每一頁都載入 JS，而詳細頁
 * 那組檢查會因為前綴仍然相符而放過。
 */
const aboutHtml = readFileSync(join(out, 'about', 'index.html'), 'utf-8')
const aboutJsAssets = listExternalJsAssets(aboutHtml)
const aboutInlineModuleScripts = countInlineModuleScripts(aboutHtml)

if (aboutJsAssets.length > 0 || aboutInlineModuleScripts > 0) {
  console.error(
    `/about 引用了 ${aboutJsAssets.length} 個外部 chunk 與 ${aboutInlineModuleScripts} 個內嵌 module script。` +
      `這一頁沒有互動，不該有島嶼。島嶼可能被掛進了 BaseLayout。`,
  )
  process.exit(1)
}

console.log('/about 的島嶼 JS：0 個（主題那段 inline script 不算島嶼）')

/**
 * 每個抽樣頁面都應該剛好有一段不帶 type 的內嵌 script，也就是主題那段。
 * 這條把 countInlineModuleScripts 的盲點轉成防線。
 */
const INLINE_SAMPLES: ReadonlyArray<[string, string]> = [
  ['首頁', join(out, 'index.html')],
  ['/about', join(out, 'about', 'index.html')],
  ['/subsidy', join(out, 'subsidy', 'index.html')],
  [`樣本旅宿頁（${sampleHotelDir}）`, join(hotelDir, sampleHotelDir, 'index.html')],
]

for (const [label, path] of INLINE_SAMPLES) {
  const count = countInlineClassicScripts(readFileSync(path, 'utf-8'))

  if (count !== EXPECTED_INLINE_CLASSIC_SCRIPTS) {
    console.error(
      `${label} 有 ${count} 段不帶 type 的內嵌 script，預期剛好 ` +
        `${EXPECTED_INLINE_CLASSIC_SCRIPTS} 段（BaseLayout 的深色模式那段）。` +
        `多了代表有人又塞了 inline script 進 BaseLayout，成本要乘以 4,314 頁；` +
        `少了代表防閃屏的 script 不見了，深色模式會閃一下錯的顏色。`,
    )
    process.exit(1)
  }
}

console.log(
  `不帶 type 的內嵌 script：${INLINE_SAMPLES.length} 個抽樣頁面各 ` +
    `${EXPECTED_INLINE_CLASSIC_SCRIPTS} 段（深色模式）`,
)

/**
 * 首頁與縣市頁的 JS 預算。這兩類頁面合理地載入地圖島嶼，所以不能用詳細頁
 * 那條「只能有試算器」的規則，但仍要有上限與白名單，否則島嶼會無聲長大。
 *
 * 取首頁與一個非空的縣市頁各一個樣本。縣市頁取檔名排序第一個有 index.html
 * 且掛了島嶼的，零家的縣市（雲林縣）刻意不掛島嶼，會被跳過。
 */
function measurePageJs(html: string, label: string): number {
  const inline = countInlineModuleScripts(html)

  if (inline > 0) {
    console.error(
      `${label} 有 ${inline} 個內嵌的 module script。內嵌的 JS 無法跨頁快取，` +
        `檢查 astro.config.mjs 的 vite.build.assetsInlineLimit 是否為 0。`,
    )
    process.exit(1)
  }

  const assets = listExternalJsAssets(html)
  const unexpected = assets.filter(
    (asset) => !EXPLORE_JS_CHUNK_PREFIXES.some((prefix) => asset.startsWith(prefix)),
  )

  if (unexpected.length > 0) {
    console.error(
      `${label} 引用了不該出現的 chunk：${unexpected.join('、')}。` +
        `這兩類頁面只允許前綴為 ${EXPLORE_JS_CHUNK_PREFIXES.join(' 或 ')} 的 chunk。`,
    )
    process.exit(1)
  }

  const bytes = assets.reduce(
    (sum, asset) => sum + statSync(join(out, '_astro', asset)).size,
    0,
  )

  console.log(
    `${label} 的 JS：${assets.length} 個 chunk，` +
      `共 ${(bytes / 1024).toFixed(1)}KB（上限 ${(EXPLORE_JS_BUDGET_BYTES / 1024).toFixed(0)}KB）`,
  )

  if (bytes > EXPLORE_JS_BUDGET_BYTES) {
    console.error(
      `${label} 的 JS 共 ${bytes.toLocaleString('zh-TW')} bytes，` +
        `超過上限 ${EXPLORE_JS_BUDGET_BYTES.toLocaleString('zh-TW')} bytes。`,
    )
    process.exit(1)
  }

  return bytes
}

const homeHtml = readFileSync(join(out, 'index.html'), 'utf-8')
measurePageJs(homeHtml, '首頁')

// 縣市頁取第一個掛了島嶼的樣本。零家的縣市刻意不掛島嶼，會被跳過。
const cityWithIsland = cityKeys
  .filter((city) => existsSync(join(out, 'city', city, 'index.html')))
  .find((city) =>
    readFileSync(join(out, 'city', city, 'index.html'), 'utf-8').includes('data-explore-root'),
  )

if (cityWithIsland === undefined) {
  console.error('沒有任何縣市頁掛上互動主介面，島嶼可能沒有被掛進 CityHotels')
  process.exit(1)
}

const cityHtml = readFileSync(join(out, 'city', cityWithIsland, 'index.html'), 'utf-8')
measurePageJs(cityHtml, `縣市頁（${cityWithIsland}）`)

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

/**
 * CSS 的 gzip 總量。用 gzip 後的大小而不是原始大小：CSS 重複性高，
 * 壓縮率通常超過 80%，原始大小會嚴重高估實際傳輸成本。
 */
const cssFiles = readdirSync(join(out, '_astro')).filter((name) => name.endsWith('.css'))

if (cssFiles.length === 0) {
  console.error('dist/_astro/ 底下沒有任何 CSS 檔案。樣式可能整個沒有被打包進去。')
  process.exit(1)
}

const cssGzipBytes = cssFiles.reduce(
  (sum, name) => sum + gzipSync(readFileSync(join(out, '_astro', name))).length,
  0,
)

console.log(
  `CSS：${cssFiles.length} 個檔案，gzip 後共 ${(cssGzipBytes / 1024).toFixed(1)}KB` +
    `（上限 ${(CSS_BUDGET_GZIP_BYTES / 1024).toFixed(0)}KB）`,
)

if (cssGzipBytes > CSS_BUDGET_GZIP_BYTES) {
  console.error(
    `CSS 的 gzip 總量 ${cssGzipBytes.toLocaleString('zh-TW')} bytes 超過上限 ` +
      `${CSS_BUDGET_GZIP_BYTES.toLocaleString('zh-TW')} bytes。` +
      `這個成本每一頁都要付，包含 ${expectedHotelPages.toLocaleString('zh-TW')} 個詳細頁。`,
  )
  process.exit(1)
}

console.log('可行性通過')
