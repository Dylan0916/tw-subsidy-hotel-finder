import type { Kind, ScrapedHotel } from '../../lib/types'
import { mapWithConcurrency } from '../util/concurrency'
import { HttpError, withRetry } from '../util/retry'
import { CITIES, parseDistricts } from './districts'
import { countRowCandidates, parseListing } from './parse'
import { buildCoverTerms, findMissingNames } from './subdivide'

const LISTING_URL = 'https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp'
const DISTRICT_URL = 'https://taiwantravel.tad.gov.tw/web_script/getCode.jsp'

/** 官網硬性上限。回傳筆數達到此值就代表結果被截斷。 */
export const RESULT_LIMIT = 100

/**
 * 名稱切分完成後，容許的缺漏名稱數上限。
 * 一個被截斷的回應固定帶 100 個名稱，實測 registry 的真實缺漏率是 0.09%
 * （4 / 4,288，見 2026-08-22 全國執行結果），所以 100 個名稱裡預期的真實缺漏數約 0.1 個。
 * 系統性的覆蓋失敗（例如切分詞算錯、名稱正規化壞掉）會讓遠超過 5 個名稱找不回來，
 * 兩者的數量級差距夠大，5 這個門檻不會把系統性失敗誤判成個別缺漏。
 */
export const MAX_MISSING_COVERAGE_NAMES = 5

const KIND_TO_CKIND: Record<Kind, string> = { hotel: '0', bnb: '2' }
const KINDS: readonly Kind[] = ['hotel', 'bnb']

// TODO: 專案有公開的 repository remote 之後，在這裡補上原始碼網址，讓站方能找到聯絡管道。
// HTTP header 值必須是 ASCII，中文字元會讓 fetch 在建立 Headers 時直接丟出 TypeError，
// 因此這裡改用英文描述。這個限制曾經造成三次實跑才發現的問題，
// 見 crawl.test.ts 的 ASCII 斷言測試。
export const USER_AGENT =
  "tw-accommodation-subsidy-finder/1.0 (unofficial aggregator of the Tourism Administration's published subsidy-hotel participation list; runs once per day; reads public pages only)"

export type Fetcher = (url: string, body: URLSearchParams) => Promise<string>

export type CrawlQuery = {
  city: string
  town: string
  kind: Kind
  /** 旅宿名稱關鍵字，只在切分被截斷的組合時使用 */
  term?: string
}

/**
 * 查詢回傳筆數達到官網上限，代表結果仍被截斷。
 * 這種情況必須讓整個 job 失敗，不可靜默接受不完整資料。
 */
export class TruncatedResultError extends Error {
  constructor(
    readonly query: CrawlQuery,
    readonly count: number,
    readonly names: string[],
  ) {
    // 子查詢帶了名稱關鍵字時，訊息要點名是哪個詞造成截斷，
    // 否則只看 log 的人沒辦法知道該去查哪個詞。沒有詞時維持原本的訊息不變。
    const termInfo = query.term !== undefined ? `用查詢詞「${query.term}」` : ''
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) ${termInfo}回傳 ${count} 筆，已達官網上限 ${RESULT_LIMIT}，資料仍被截斷`,
    )
    this.name = 'TruncatedResultError'
  }
}

/**
 * 名稱切分完成後，被截斷回應裡的某些名稱仍未被任何查詢詞找回來，
 * 代表「參與者都在 open data registry 裡」這個假設對該區域不成立。
 */
export class CoverageGapError extends Error {
  constructor(
    readonly query: CrawlQuery,
    readonly missing: string[],
  ) {
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) 名稱切分後仍有 ${missing.length} 個名稱找不回來，` +
        `registry 覆蓋假設對此區域不成立：${missing.join('、')}`,
    )
    this.name = 'CoverageGapError'
  }
}

/**
 * 查詢被截斷，但呼叫端沒有提供該行政區的候選名稱，無法進行切分。
 */
export class SubdivisionUnavailableError extends Error {
  constructor(readonly query: CrawlQuery) {
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) 被截斷，但沒有候選名稱可用於切分`,
    )
    this.name = 'SubdivisionUnavailableError'
  }
}

/**
 * 某個縣市的行政區查詢回傳空清單，代表查詢失敗、回應格式不對、或是臨時錯誤。
 * 完全跳過一個縣市意味著整個爬取結果不完整，但 job 仍會報告成功。
 */
export class EmptyDistrictListError extends Error {
  constructor(readonly city: string) {
    super(`${city} 的行政區查詢回傳空清單，爬取將無聲地跳過該縣市`)
    this.name = 'EmptyDistrictListError'
  }
}

/**
 * 官網頁面結構變化導致某些列無法解析。雖然回傳筆數在限制內，
 * 但實際資料少於官網宣告的筆數，代表資料遺失。
 */
export class DroppedRowError extends Error {
  constructor(
    readonly query: CrawlQuery,
    readonly rawCount: number,
    readonly parsedCount: number,
  ) {
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) 回傳 ${rawCount} 筆但只解析出 ${parsedCount} 筆，官網頁面結構可能已變化`,
    )
    this.name = 'DroppedRowError'
  }
}

export function createHttpFetcher(delayMs: number): Fetcher {
  return async (url, body) => {
    if (delayMs > 0) {
      await Bun.sleep(delayMs)
    }

    // 每個請求各自重試，逾時或 5xx 不會直接讓整批爬取失敗
    return withRetry(async () => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
        },
        body,
      })

      if (!response.ok) {
        throw new HttpError(response.status, `${url} 回應 ${response.status}`)
      }

      return response.text()
    })
  }
}

export async function crawlQuery(fetcher: Fetcher, query: CrawlQuery): Promise<ScrapedHotel[]> {
  const body = new URLSearchParams({
    CITY: query.city,
    TOWN: query.town,
    CKIND: KIND_TO_CKIND[query.kind],
    TRA003002: query.term ?? '',
  })

  const html = await fetcher(LISTING_URL, body)
  const rawCount = countRowCandidates(html)
  const rows = parseListing(html)

  if (rawCount >= RESULT_LIMIT) {
    throw new TruncatedResultError(
      query,
      rawCount,
      rows.map((row) => row.name),
    )
  }

  if (rows.length < rawCount) {
    throw new DroppedRowError(query, rawCount, rows.length)
  }

  return rows.map((row) => ({ ...row, city: query.city, town: query.town, kind: query.kind }))
}

async function fetchDistricts(fetcher: Fetcher, city: string): Promise<string[]> {
  const body = new URLSearchParams({
    selkind: 'TOWN',
    selvalue1: city,
    selvalue2: '',
    outobj: 'form1.TOWN',
  })

  return parseDistricts(await fetcher(DISTRICT_URL, body))
}

/**
 * 去重鍵包含業別。一家旅宿在政府登記上只會有一種業別，所以同名同鄉鎮但業別不同
 * 是兩筆不同的合法登記，不可合併。這道去重真正防的是同一次回應裡出現重複列。
 */
function dedupe(hotels: readonly ScrapedHotel[]): ScrapedHotel[] {
  const seen = new Set<string>()

  return hotels.filter((hotel) => {
    const key = `${hotel.city}|${hotel.town}|${hotel.kind}|${hotel.name}`

    if (seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

/**
 * 切分階段的併發數必須是 1。外層 crawlAll 已經用 `concurrency` 個 worker 平行查詢，
 * 若切分時每個 worker 又各自開一個併發池，同時在飛的請求會變成 concurrency 的平方，
 * 違反爬取禮節的上限。切分內部序列化之後，同時在飛的請求總數才會真的被外層上限限制住。
 */
const SUBDIVISION_CONCURRENCY = 1

/**
 * 用旅宿名稱關鍵字把一個被截斷的查詢切成多個子查詢，再 union 起來。
 * 每個子查詢各自可能再被截斷，但依 subdivide.ts 的性質不會發生，所以這裡不遞迴，
 * 一旦子查詢又被截斷就視為假設破裂並直接讓錯誤往外傳。
 */
async function subdivideTruncatedQuery(
  fetcher: Fetcher,
  query: CrawlQuery,
  truncation: TruncatedResultError,
  nameUniverse: (city: string, town: string) => readonly string[],
  onCoverageGap: ((query: CrawlQuery, missing: readonly string[]) => void) | undefined,
): Promise<ScrapedHotel[]> {
  const candidates = nameUniverse(query.city, query.town)

  if (candidates.length === 0) {
    throw new SubdivisionUnavailableError(query)
  }

  const terms = buildCoverTerms(candidates)

  const batches = await mapWithConcurrency(terms, SUBDIVISION_CONCURRENCY, (term) =>
    crawlQuery(fetcher, { ...query, term }),
  )
  const found = batches.flat()

  // 被截斷回應裡同一個名稱可能出現多次，去重後錯誤訊息才不會把同一個名稱重複列很多遍
  const missing = [
    ...new Set(
      findMissingNames(
        truncation.names,
        found.map((hotel) => hotel.name),
      ),
    ),
  ]

  if (missing.length > MAX_MISSING_COVERAGE_NAMES) {
    throw new CoverageGapError(query, missing)
  }

  if (missing.length > 0) {
    // 少量缺漏落在 registry 本身不完整的預期範圍內，記錄下來但不讓整個 job 失敗。
    // console.warn 只在當次執行的 log 裡看得到，呼叫端若想把缺漏記進 meta.json
    // 留下跨天可比對的痕跡，就要透過 onCoverageGap 回呼取得同一份資訊。
    console.warn(
      `${query.city} ${query.town} (${query.kind}) 名稱切分後有 ${missing.length} 個名稱找不回來，` +
        `在容許範圍內，registry 本身缺漏：${missing.join('、')}`,
    )
    onCoverageGap?.(query, missing)
  }

  return found
}

/**
 * 執行一個查詢；若被截斷且有名稱切分能力可用就切分，否則維持既有行為向外拋出。
 */
async function crawlQueryWithSubdivision(
  fetcher: Fetcher,
  query: CrawlQuery,
  nameUniverse: ((city: string, town: string) => readonly string[]) | undefined,
  onCoverageGap: ((query: CrawlQuery, missing: readonly string[]) => void) | undefined,
): Promise<ScrapedHotel[]> {
  try {
    return await crawlQuery(fetcher, query)
  } catch (error) {
    if (!(error instanceof TruncatedResultError)) {
      throw error
    }

    // 查詢詞本身就窄，若還被截斷代表「命中數低於上限就不會再爆 100」的假設破了
    if (query.term !== undefined) {
      throw error
    }

    // 呼叫端沒有提供候選名稱，維持既有行為：截斷直接往外傳
    if (nameUniverse === undefined) {
      throw error
    }

    return subdivideTruncatedQuery(fetcher, query, error, nameUniverse, onCoverageGap)
  }
}

export async function crawlAll(
  fetcher: Fetcher,
  options: {
    concurrency?: number
    nameUniverse?: (city: string, town: string) => readonly string[]
    /** 名稱切分後有缺漏但落在容許範圍內時觸發，讓呼叫端能把缺漏記錄下來 */
    onCoverageGap?: (query: CrawlQuery, missing: readonly string[]) => void
  } = {},
): Promise<ScrapedHotel[]> {
  const concurrency = options.concurrency ?? 3
  const { nameUniverse, onCoverageGap } = options

  const districtsByCity = await mapWithConcurrency(CITIES, concurrency, async (city) => ({
    city,
    towns: await fetchDistricts(fetcher, city),
  }))

  for (const { city, towns } of districtsByCity) {
    if (towns.length === 0) {
      throw new EmptyDistrictListError(city)
    }
  }

  const queries: CrawlQuery[] = districtsByCity.flatMap(({ city, towns }) =>
    towns.flatMap((town) => KINDS.map((kind) => ({ city, town, kind }))),
  )

  const batches = await mapWithConcurrency(queries, concurrency, (query) =>
    crawlQueryWithSubdivision(fetcher, query, nameUniverse, onCoverageGap),
  )

  return dedupe(batches.flat())
}
