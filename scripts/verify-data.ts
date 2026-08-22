// 檔案沒有其他 import，讓 TypeScript 視為模組（而非全域腳本）才能在頂層用 await
export {}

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

// meta 的欄位完整性。這幾個欄位是最終 review 才加的，舊資料沒有。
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
  check(cityCounts['雲林縣'] === 0, '雲林縣 應在 cityCounts 且為 0')
}

// 詳細檔的 matchLayer。舊資料全部是 undefined。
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

// 設施名稱寫錯會靜靜篩到 0 家，所以直接斷言它篩得到東西
const hotSpring = index.filter((entry) => {
  const fac = entry['fac']

  return Array.isArray(fac) && fac.includes('溫泉設施')
}).length
check(hotSpring > 0, '沒有任何一家有「溫泉設施」，設施名稱可能寫錯')

// index gzip 大小是架構可行性的前提
const gzip = Bun.gzipSync(new TextEncoder().encode(JSON.stringify(index)))
console.log(`index gzip: ${(gzip.length / 1024).toFixed(0)}KB`)
check(gzip.length < 200 * 1024, `index gzip ${(gzip.length / 1024).toFixed(0)}KB 超過 200KB`)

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
