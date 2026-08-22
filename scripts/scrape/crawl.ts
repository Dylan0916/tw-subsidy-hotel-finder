import type { Kind, ScrapedHotel } from '../../lib/types'
import { mapWithConcurrency } from '../util/concurrency'
import { withRetry } from '../util/retry'
import { CITIES, parseDistricts } from './districts'
import { countRowCandidates, parseListing } from './parse'

const LISTING_URL = 'https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp'
const DISTRICT_URL = 'https://taiwantravel.tad.gov.tw/web_script/getCode.jsp'

/** 官網硬性上限。回傳筆數達到此值就代表結果被截斷。 */
export const RESULT_LIMIT = 100

const KIND_TO_CKIND: Record<Kind, string> = { hotel: '0', bnb: '2' }
const KINDS: readonly Kind[] = ['hotel', 'bnb']

const USER_AGENT =
  'tw-accommodation-subsidy-finder/1.0 (非官方國旅補助旅宿查詢站；每日一次；問題請開 GitHub issue)'

export type Fetcher = (url: string, body: URLSearchParams) => Promise<string>

export type CrawlQuery = {
  city: string
  town: string
  kind: Kind
}

/**
 * 查詢回傳筆數達到官網上限，代表結果仍被截斷。
 * 這種情況必須讓整個 job 失敗，不可靜默接受不完整資料。
 */
export class TruncatedResultError extends Error {
  constructor(
    readonly query: CrawlQuery,
    readonly count: number,
  ) {
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) 回傳 ${count} 筆，已達官網上限 ${RESULT_LIMIT}，資料仍被截斷`,
    )
    this.name = 'TruncatedResultError'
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
        throw new Error(`${url} 回應 ${response.status}`)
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
    TRA003002: '',
  })

  const html = await fetcher(LISTING_URL, body)
  const rawCount = countRowCandidates(html)
  const rows = parseListing(html)

  if (rawCount >= RESULT_LIMIT) {
    throw new TruncatedResultError(query, rawCount)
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

export async function crawlAll(
  fetcher: Fetcher,
  options: { concurrency?: number } = {},
): Promise<ScrapedHotel[]> {
  const concurrency = options.concurrency ?? 3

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

  const batches = await mapWithConcurrency(queries, concurrency, (query) => crawlQuery(fetcher, query))

  return dedupe(batches.flat())
}
