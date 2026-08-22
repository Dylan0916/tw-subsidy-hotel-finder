import { FILTERABLE_FACILITIES } from '../lib/filters/facilities'

/** 待驗證的資料一律以寬鬆形狀讀入，不標註成它應該符合的型別 */
type Loose = Record<string, unknown>

const failures: string[] = []

function check(condition: boolean, message: string): void {
  if (!condition) {
    failures.push(message)
  }
}

function asRecord(value: unknown): Record<string, number> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }

  return value as Record<string, number>
}

const meta = (await Bun.file('data/meta.json').json()) as Loose
const index = (await Bun.file('data/index.json').json()) as Loose[]

const hotels: Loose[] = []

for (const name of new Bun.Glob('*.json').scanSync('data/city')) {
  hotels.push(...((await Bun.file(`data/city/${name}`).json()) as Loose[]))
}

// meta 的欄位完整性。三者都是稽核與健康檢查依賴的資訊，缺了就沒有比對依據。
check(typeof meta['pipelineCommit'] === 'string', 'meta 缺 pipelineCommit')
check(asRecord(meta['townCounts']) !== null, 'meta 缺 townCounts')
check(meta['matchedByLayer'] !== undefined, 'meta 缺 matchedByLayer')

const cityCounts = asRecord(meta['cityCounts'])
check(cityCounts !== null, 'meta 缺 cityCounts')

if (cityCounts !== null) {
  check(
    Object.keys(cityCounts).length === 22,
    `cityCounts 應有 22 個縣市，實際 ${Object.keys(cityCounts).length}`,
  )
  check('雲林縣' in cityCounts, '雲林縣 應出現在 cityCounts（即使是 0 家）')
}

// matchLayer 記錄三層 join 命中的是哪一層，缺值代表遺失比對強度的稽核軌跡。
const missingLayer = hotels.filter((hotel) => hotel['matchLayer'] === undefined)
check(missingLayer.length === 0, `${missingLayer.length} 筆缺 matchLayer`)

const matchedWithoutLayer = hotels.filter(
  (hotel) => hotel['matched'] === true && hotel['matchLayer'] === null,
)
check(matchedWithoutLayer.length === 0, `${matchedWithoutLayer.length} 筆 matched 卻沒有 matchLayer`)

// index 的新欄位
const missingFields = index.filter(
  (entry) =>
    entry['fac'] === undefined ||
    entry['promoTags'] === undefined ||
    entry['hasImage'] === undefined,
)
check(missingFields.length === 0, `${missingFields.length} 筆 index 缺新欄位`)

// index 與詳細檔筆數一致
check(index.length === hotels.length, `index ${index.length} 筆與詳細檔 ${hotels.length} 筆不一致`)
check(
  index.length === meta['totalHotels'],
  `index ${index.length} 筆與 meta.totalHotels ${String(meta['totalHotels'])} 不一致`,
)

// 設施名稱寫錯會靜靜篩到 0 家，所以對全部 9 個可篩選設施逐一斷言篩得到東西。
// 這也防得住 open data 本身把某個設施字彙換掉，不只防打錯字。
for (const facility of FILTERABLE_FACILITIES) {
  const matchedCount = index.filter((entry) => {
    const fac = entry['fac']

    return Array.isArray(fac) && fac.includes(facility)
  }).length

  check(matchedCount > 0, `沒有任何一家有「${facility}」，設施名稱可能寫錯或字彙已變動`)
}

// index gzip 大小是架構可行性的前提。分兩級：超過 200KB 只警告，因為旅宿數
// 成長或 UI 計畫加欄位都會合理地推高它；超過 400KB（約現在的 2.8 倍）才失敗，
// 因為那已經接近讓「進站一次載完全台」這個架構前提不成立。這個數字保護的是
// 使用者進站當下要付出的那一次下載。
const gzip = Bun.gzipSync(new TextEncoder().encode(JSON.stringify(index)))
const gzipKB = (gzip.length / 1024).toFixed(0)
console.log(`index gzip: ${gzipKB}KB`)

if (gzip.length > 200 * 1024) {
  console.warn(
    `警告：index gzip ${gzipKB}KB 超過 200KB。可能原因：參與旅宿數成長，` +
      `或 UI 計畫替 index.json 加了新欄位。尚未達到 400KB 的失敗門檻，不擋 pipeline。`,
  )
}

check(gzip.length < 400 * 1024, `index gzip ${gzipKB}KB 超過 400KB，全台一次載完的架構前提可能已不成立`)

console.log(`旅宿 ${hotels.length} 家，縣市 ${Object.keys(cityCounts ?? {}).length} 個`)
console.log(`matchedByLayer: ${JSON.stringify(meta['matchedByLayer'])}`)

if (failures.length > 0) {
  console.error('驗證失敗：')
  for (const failure of failures) {
    console.error(`  · ${failure}`)
  }
  process.exit(1)
}

console.log('資料驗證通過')
