import { readdir, unlink } from 'node:fs/promises'
import { checkHealth } from './health/checks'
import { joinHotels } from './join/match'
import { fetchOpenData } from './opendata/fetch'
import { buildIndex, buildMeta, groupByCity } from './output/build'
import { crawlAll, createHttpFetcher } from './scrape/crawl'
import { CITIES } from './scrape/districts'
import type { Meta, OpenDataHotel, ToleratedCoverageGap } from '../lib/types'

const DATA_DIR = 'data'
const CONCURRENCY = 3
const DELAY_MS = 300

/**
 * 讀出產出本次資料的 git commit hash，讓 meta.json 能標示是哪份程式碼跑出來的。
 * git 不可用（例如 CI 環境沒裝，或不是在 git repo 裡跑）時退回空字串，
 * 不能讓這個附加資訊的失敗拖垮整個 job。
 */
async function getPipelineCommit(): Promise<string> {
  try {
    const proc = Bun.spawn(['git', 'rev-parse', 'HEAD'], {
      stdout: 'pipe',
      stderr: 'ignore',
    })
    const output = await new Response(proc.stdout).text()
    const exitCode = await proc.exited

    if (exitCode !== 0) {
      return ''
    }

    return output.trim()
  } catch {
    return ''
  }
}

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

/**
 * 補助案在 11/30（平日券）與 12/31（生日券）結束後，各縣市參與家數會逐漸趨近於零。
 * 若不清掉舊檔，一個縣市家數掉到 0 之後，`data/city/` 仍會永久留著上一次跑成功的舊檔，
 * 讓前端誤以為那個縣市還有參與旅宿。這裡在寫完本次結果後，刪掉本次沒有出現的縣市檔案。
 */
async function pruneStaleCityFiles(currentCities: ReadonlySet<string>): Promise<void> {
  const cityDir = `${DATA_DIR}/city`
  let existingFiles: string[]

  try {
    existingFiles = await readdir(cityDir)
  } catch (error) {
    // 第一次執行時目錄還不存在，沒有舊檔可清，不算錯誤
    if ((error as { code?: string }).code === 'ENOENT') {
      return
    }

    throw error
  }

  for (const fileName of existingFiles) {
    // 只處理縣市檔案本身，避免像 .DS_Store 這類雜項檔案被誤判成一個縣市而刪除
    if (!fileName.endsWith('.json')) {
      continue
    }

    const city = fileName.replace(/\.json$/, '')

    if (!currentCities.has(city)) {
      await unlink(`${cityDir}/${fileName}`)
      console.log(`刪除過期縣市檔案：${fileName}（本次無參與旅宿）`)
    }
  }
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
  const toleratedCoverageGaps: ToleratedCoverageGap[] = []
  const scraped = await crawlAll(fetcher, {
    concurrency: CONCURRENCY,
    nameUniverse,
    onCoverageGap: (query, missing) => {
      toleratedCoverageGaps.push({
        city: query.city,
        town: query.town,
        kind: query.kind,
        missing: [...missing],
      })
    },
  })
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

  await pruneStaleCityFiles(new Set(byCity.keys()))

  const pipelineCommit = await getPipelineCommit()
  const meta = buildMeta(
    hotels,
    CITIES,
    openData.updateTime,
    scrapedAt,
    pipelineCommit,
    toleratedCoverageGaps,
  )
  await writeJson(`${DATA_DIR}/meta.json`, meta)

  console.log(
    `完成。共 ${meta.totalHotels} 家，命中 ${meta.matchedCount}，未命中 ${meta.unmatchedCount}，涵蓋 ${byCity.size} 個縣市`,
  )
}

await main()
