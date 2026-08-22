import { checkHealth } from './health/checks'
import { joinHotels } from './join/match'
import { fetchOpenData } from './opendata/fetch'
import { buildIndex, buildMeta, groupByCity } from './output/build'
import { crawlAll, createHttpFetcher } from './scrape/crawl'
import type { Meta, OpenDataHotel } from '../lib/types'

const DATA_DIR = 'data'
const CONCURRENCY = 3
const DELAY_MS = 300

async function readPreviousMeta(): Promise<Meta | null> {
  const file = Bun.file(`${DATA_DIR}/meta.json`)

  if (!(await file.exists())) {
    return null
  }

  return (await file.json()) as Meta
}

/**
 * 依 (city, town) 建立 open data 名稱索引，供截斷查詢切分時查候選名稱。
 * 索引只建一次，避免爬取時對 15,671 筆資料重複掃描。
 */
function buildNameUniverse(
  hotels: readonly OpenDataHotel[],
): (city: string, town: string) => readonly string[] {
  const index = new Map<string, string[]>()

  for (const hotel of hotels) {
    const key = `${hotel.city}|${hotel.town}`
    const names = index.get(key) ?? []
    names.push(hotel.name)
    index.set(key, names)
  }

  console.log(`open data 名稱索引共 ${index.size} 個 (city, town) 組合`)

  return (city, town) => index.get(`${city}|${town}`) ?? []
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await Bun.write(path, `${JSON.stringify(value)}\n`)
}

async function main(): Promise<void> {
  const scrapedAt = new Date().toISOString()

  console.log('讀取上次的 meta.json 作為健康檢查基準')
  const previousMeta = await readPreviousMeta()

  console.log('下載 open data')
  const openData = await fetchOpenData()
  console.log(`open data 共 ${openData.hotels.length} 筆，更新時間 ${openData.updateTime}`)

  console.log('爬取官方參與名單')
  const fetcher = createHttpFetcher(DELAY_MS)
  const nameUniverse = buildNameUniverse(openData.hotels)
  const scraped = await crawlAll(fetcher, { concurrency: CONCURRENCY, nameUniverse })
  console.log(`爬到 ${scraped.length} 家參與旅宿`)

  console.log('比對合併')
  const hotels = joinHotels(scraped, openData.hotels)

  console.log('健康檢查')
  const health = checkHealth(hotels, previousMeta)

  if (!health.ok) {
    console.error('健康檢查未通過，不寫入資料：')
    health.failures.forEach((failure) => console.error(`  - ${failure}`))
    process.exit(1)
  }

  console.log('寫出 JSON')
  await writeJson(`${DATA_DIR}/index.json`, buildIndex(hotels))

  const byCity = groupByCity(hotels)
  for (const [city, cityHotels] of byCity) {
    await writeJson(`${DATA_DIR}/city/${city}.json`, cityHotels)
  }

  const meta = buildMeta(hotels, openData.updateTime, scrapedAt)
  await writeJson(`${DATA_DIR}/meta.json`, meta)

  console.log(
    `完成。共 ${meta.totalHotels} 家，命中 ${meta.matchedCount}，未命中 ${meta.unmatchedCount}，涵蓋 ${byCity.size} 個縣市`,
  )
}

await main()
