import { afterEach, describe, expect, it } from 'bun:test'
import { HttpError } from '../util/retry'
import { CITIES } from './districts'
import {
  RESULT_LIMIT,
  MAX_MISSING_COVERAGE_NAMES,
  USER_AGENT,
  TruncatedResultError,
  EmptyDistrictListError,
  DroppedRowError,
  CoverageGapError,
  SubdivisionUnavailableError,
  crawlAll,
  crawlQuery,
  createHttpFetcher,
} from './crawl'

const EDGE_CASES = await Bun.file('tests/fixtures/listing-edge-cases.html').text()
const DISTRICTS_YILAN = await Bun.file('tests/fixtures/districts-yilan.html').text()

function buildNamedRow(name: string): string {
  return `<tr><td><div class="fw-bold text-dark mb-1 h5">${name}</div><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路1號</div><div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>02-1234567</div><div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div></td><td class="fs-7 fw-bold"></td></tr>`
}

function buildTruncatedHtml(count: number): string {
  return `<table><tbody>${buildNamedRow('旅宿').repeat(count)}</tbody></table>`
}

function buildRowsHtml(names: readonly string[]): string {
  return `<table><tbody>${names.map(buildNamedRow).join('')}</tbody></table>`
}

const EMPTY_LISTING = '<table><tbody></tbody></table>'
const SINGLE_DISTRICT_JIAOXI = '<script>o.value = "礁溪鄉";</script>'

describe('crawlQuery', () => {
  it('should attach city, town and kind to every parsed row', async () => {
    const fetcher = async () => EDGE_CASES

    const result = await crawlQuery(fetcher, { city: '宜蘭縣', town: '礁溪鄉', kind: 'bnb' })

    expect(result).toHaveLength(4)
    expect(result[0]!.city).toBe('宜蘭縣')
    expect(result[0]!.town).toBe('礁溪鄉')
    expect(result[0]!.kind).toBe('bnb')
  })

  it('should send the official form field names', async () => {
    let sent: URLSearchParams | null = null
    const fetcher = async (_url: string, body: URLSearchParams) => {
      sent = body
      return EDGE_CASES
    }

    await crawlQuery(fetcher, { city: '臺北市', town: '中山區', kind: 'hotel' })

    expect(sent!.get('CITY')).toBe('臺北市')
    expect(sent!.get('TOWN')).toBe('中山區')
    expect(sent!.get('CKIND')).toBe('0')
    expect(sent!.get('TRA003002')).toBe('')
  })

  it('should send the term as TRA003002 when a name term is supplied', async () => {
    let sent: URLSearchParams | null = null
    const fetcher = async (_url: string, body: URLSearchParams) => {
      sent = body
      return EDGE_CASES
    }

    await crawlQuery(fetcher, { city: '宜蘭縣', town: '礁溪鄉', kind: 'bnb', term: '海景' })

    expect(sent!.get('TRA003002')).toBe('海景')
  })

  it('should record the parsed names of a truncated response on TruncatedResultError', async () => {
    const names = Array.from({ length: RESULT_LIMIT }, (_, index) => `旅宿${index}`)
    const fetcher = async () => buildRowsHtml(names)

    try {
      await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'bnb' })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(TruncatedResultError)
      const truncation = error as TruncatedResultError
      expect(truncation.names).toHaveLength(RESULT_LIMIT)
      expect(truncation.names[0]).toBe('旅宿0')
      expect(truncation.names[RESULT_LIMIT - 1]).toBe(`旅宿${RESULT_LIMIT - 1}`)
    }
  })

  it('should name the query term in the message when a term sub-query is truncated', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT)

    try {
      await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'bnb', term: '民宿' })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(TruncatedResultError)
      const truncation = error as TruncatedResultError
      expect(truncation.message).toContain('民宿')
    }
  })

  it('should map the bnb kind to CKIND 2', async () => {
    let sent: URLSearchParams | null = null
    const fetcher = async (_url: string, body: URLSearchParams) => {
      sent = body
      return EDGE_CASES
    }

    await crawlQuery(fetcher, { city: '宜蘭縣', town: '礁溪鄉', kind: 'bnb' })

    expect(sent!.get('CKIND')).toBe('2')
  })

  it('should throw TruncatedResultError when the response returns exactly the limit', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT)

    const promise = crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })

    await expect(promise).rejects.toBeInstanceOf(TruncatedResultError)
  })

  it('should include the offending query in the truncation error', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT)

    try {
      await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(TruncatedResultError)
      const truncation = error as TruncatedResultError
      expect(truncation.query.city).toBe('臺南市')
      expect(truncation.query.town).toBe('中西區')
      expect(truncation.count).toBe(RESULT_LIMIT)
    }
  })

  it('should accept a response with one row below the limit', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT - 1)

    const result = await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })

    expect(result).toHaveLength(RESULT_LIMIT - 1)
  })

  it('should return an empty list without throwing when a district has no participants', async () => {
    const fetcher = async () => '<table><tbody></tbody></table>'

    const result = await crawlQuery(fetcher, { city: '雲林縣', town: '斗六市', kind: 'hotel' })

    expect(result).toEqual([])
  })

  it('should guard truncation on raw row count even if some rows fail to parse', async () => {
    const rowWithoutName =
      '<tr><td><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路1號</div></td><td class="fs-7 fw-bold"></td></tr>'
    const rowWithName =
      '<tr><td><div class="fw-bold text-dark mb-1 h5">旅宿</div><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路2號</div><div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>02-1234567</div><div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div></td><td class="fs-7 fw-bold"></td></tr>'
    const html = `<table><tbody>${rowWithName.repeat(RESULT_LIMIT - 1)}${rowWithoutName}</tbody></table>`
    const fetcher = async () => html

    const promise = crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })

    await expect(promise).rejects.toBeInstanceOf(TruncatedResultError)
  })

  it('should throw DroppedRowError when parsed count is less than raw count', async () => {
    const rowWithoutName =
      '<tr><td><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路1號</div></td><td class="fs-7 fw-bold"></td></tr>'
    const rowWithName =
      '<tr><td><div class="fw-bold text-dark mb-1 h5">旅宿</div><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路2號</div><div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>02-1234567</div><div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div></td><td class="fs-7 fw-bold"></td></tr>'
    const html = `<table><tbody>${rowWithName.repeat(5)}${rowWithoutName}</tbody></table>`
    const fetcher = async () => html

    try {
      await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(DroppedRowError)
      const dropped = error as DroppedRowError
      expect(dropped.rawCount).toBe(6)
      expect(dropped.parsedCount).toBe(5)
      expect(dropped.query.city).toBe('臺南市')
    }
  })
})

describe('crawlAll', () => {
  it('should query every city, district and kind combination', async () => {
    const calls: URLSearchParams[] = []
    const fetcher = async (url: string, body: URLSearchParams) => {
      calls.push(body)
      if (url.includes('getCode')) {
        return DISTRICTS_YILAN
      }
      return '<table><tbody></tbody></table>'
    }

    await crawlAll(fetcher, { concurrency: 4 })

    const districtCalls = calls.filter((body) => body.get('selkind') === 'TOWN')
    const listingCalls = calls.filter((body) => body.get('CITY') !== null)

    expect(districtCalls).toHaveLength(22)
    expect(listingCalls.length).toBeGreaterThan(22)
  })

  it('should deduplicate a hotel listed twice within one response', async () => {
    const duplicatedRow =
      '<tr><td><div class="fw-bold text-dark mb-1 h5">重複旅宿</div>' +
      '<div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>溫泉路1號</div>' +
      '<div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>03-9881234</div>' +
      '<div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div>' +
      '</td><td class="fs-7 fw-bold"></td></tr>'
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return `<table><tbody>${duplicatedRow.repeat(2)}</tbody></table>`
    }

    const result = await crawlAll(fetcher, { concurrency: 4 })
    const keys = result.map((hotel) => `${hotel.city}|${hotel.town}|${hotel.kind}|${hotel.name}`)

    // 每個縣市 × 每個業別各回兩列相同旅宿，去重後只留一筆
    expect(result).toHaveLength(CITIES.length * 2)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('should keep a hotel and a bnb that share a name in the same town', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return EDGE_CASES
    }

    const result = await crawlAll(fetcher, { concurrency: 4 })
    const shared = result.filter((hotel) => hotel.name === '小魚的家民宿' && hotel.city === '宜蘭縣')
    const kinds = shared.map((hotel) => hotel.kind).sort()

    // 業別是去重鍵的一部分：同名但業別不同是兩筆不同的合法登記，不可合併
    expect(kinds).toEqual(['bnb', 'hotel'])
  })

  it('should propagate a truncation error instead of silently accepting partial data', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return buildTruncatedHtml(RESULT_LIMIT)
    }

    const promise = crawlAll(fetcher, { concurrency: 2 })

    await expect(promise).rejects.toBeInstanceOf(TruncatedResultError)
  })

  it('should throw EmptyDistrictListError when all district lookups return empty', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return ''
      }
      return '<table><tbody></tbody></table>'
    }

    const promise = crawlAll(fetcher, { concurrency: 4 })

    await expect(promise).rejects.toBeInstanceOf(EmptyDistrictListError)
  })

  it('should include the offending city in the EmptyDistrictListError', async () => {
    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        const city = body.get('selvalue1') || ''
        if (city === '基隆市') {
          return ''
        }
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return '<table><tbody></tbody></table>'
    }

    try {
      await crawlAll(fetcher, { concurrency: 4 })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(EmptyDistrictListError)
      const empty = error as EmptyDistrictListError
      expect(empty.city).toBe('基隆市')
    }
  })
})

describe('crawlAll subdivision', () => {
  it('should subdivide a truncated combination by name and return the union of every term bucket', async () => {
    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '甲') {
        return buildRowsHtml(['甲店'])
      }

      if (term === '乙') {
        return buildRowsHtml(['乙店'])
      }

      // 未帶查詢詞：模擬官網回傳被截斷的 100 筆，名稱只落在「甲店」與「乙店」兩種
      return buildRowsHtml([
        ...Array.from({ length: 50 }, () => '甲店'),
        ...Array.from({ length: 50 }, () => '乙店'),
      ])
    }

    const result = await crawlAll(fetcher, { concurrency: 2, nameUniverse: () => ['甲', '乙'] })
    const names = new Set(result.map((hotel) => hotel.name))

    // 結果必須是兩個查詢詞桶的 union，而非只有其中一個
    expect(names.has('甲店')).toBe(true)
    expect(names.has('乙店')).toBe(true)
  })

  it('should throw SubdivisionUnavailableError when a truncated district has no candidate names', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }
      return buildTruncatedHtml(RESULT_LIMIT)
    }

    const promise = crawlAll(fetcher, { concurrency: 2, nameUniverse: () => [] })

    await expect(promise).rejects.toBeInstanceOf(SubdivisionUnavailableError)
  })

  it('should throw CoverageGapError when a term bucket re-finds none of six distinct truncated names', async () => {
    // 6 個不同名稱各出現約 17 次湊滿 100 筆，超過 MAX_MISSING_COVERAGE_NAMES 的容許範圍
    const SIX_DISTINCT_NAMES = ['旅宿1', '旅宿2', '旅宿3', '旅宿4', '旅宿5', '旅宿6']

    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '') {
        return buildRowsHtml(
          Array.from({ length: RESULT_LIMIT }, (_, index) => SIX_DISTINCT_NAMES[index % 6]!),
        )
      }

      // 切分詞查回來的桶完全沒有命中被截斷回應裡看到的任何名稱
      return EMPTY_LISTING
    }

    try {
      await crawlAll(fetcher, { concurrency: 2, nameUniverse: () => ['甲'] })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(CoverageGapError)
      const gap = error as CoverageGapError
      expect(gap.missing.length).toBeGreaterThan(MAX_MISSING_COVERAGE_NAMES)
      expect(gap.missing).toContain('旅宿1')
    }
  })

  it('should deduplicate repeated truncated names before listing them as missing', async () => {
    // 6 個不同名稱各重複出現，缺漏清單卻應該各自只列一次；6 個超過容許範圍才會真的丟出去
    const SIX_DISTINCT_NAMES = ['旅宿1', '旅宿2', '旅宿3', '旅宿4', '旅宿5', '旅宿6']

    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '') {
        return buildRowsHtml(
          Array.from({ length: RESULT_LIMIT }, (_, index) => SIX_DISTINCT_NAMES[index % 6]!),
        )
      }

      // 切分詞完全查不回任何東西，六個名稱都變成缺漏
      return EMPTY_LISTING
    }

    try {
      await crawlAll(fetcher, { concurrency: 2, nameUniverse: () => ['甲'] })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(CoverageGapError)
      const gap = error as CoverageGapError

      // 每個名稱在截斷回應裡各出現約 17 次，缺漏清單卻應該各自只列一次
      expect(gap.missing).toHaveLength(6)
      for (const name of SIX_DISTINCT_NAMES) {
        expect(gap.missing).toContain(name)
      }
    }
  })

  it('should resolve without throwing when only one truncated name stays unfound', async () => {
    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '甲') {
        return buildRowsHtml(['甲店'])
      }

      if (term === '') {
        // 被截斷的回應裡 99 筆「甲店」能被切分詞找回，唯獨「遺失旅宿」找不回來
        return buildRowsHtml([...Array.from({ length: 99 }, () => '甲店'), '遺失旅宿'])
      }

      return EMPTY_LISTING
    }

    const result = await crawlAll(fetcher, { concurrency: 2, nameUniverse: () => ['甲'] })
    const names = new Set(result.map((hotel) => hotel.name))

    // 缺漏只有一個，在容許範圍內，job 應該正常結束並保留切分詞找回的旅宿
    expect(names.has('甲店')).toBe(true)
  })

  it('should throw CoverageGapError when the missing count exceeds MAX_MISSING_COVERAGE_NAMES', async () => {
    const SIX_DISTINCT_MISSING = ['遺失1', '遺失2', '遺失3', '遺失4', '遺失5', '遺失6']

    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '甲') {
        return buildRowsHtml(['甲店'])
      }

      if (term === '') {
        // 94 筆「甲店」能被找回，另外 6 個不同名稱一個都找不回來，超過容許範圍
        return buildRowsHtml([
          ...Array.from({ length: 94 }, () => '甲店'),
          ...SIX_DISTINCT_MISSING,
        ])
      }

      return EMPTY_LISTING
    }

    try {
      await crawlAll(fetcher, { concurrency: 2, nameUniverse: () => ['甲'] })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(CoverageGapError)
      const gap = error as CoverageGapError
      expect(gap.missing).toHaveLength(6)
    }
  })

  it('should never let subdivision push in-flight fetcher calls past the outer concurrency limit', async () => {
    const OUTER_CONCURRENCY = 3
    let active = 0
    let peak = 0

    const fetcher = async (url: string, body: URLSearchParams) => {
      active += 1
      peak = Math.max(peak, active)

      try {
        // 讓事件迴圈有機會排入其他 worker，重疊才真的可能發生
        await Bun.sleep(5)

        if (url.includes('getCode')) {
          return SINGLE_DISTRICT_JIAOXI
        }

        const term = body.get('TRA003002')

        if (term === '甲') {
          return buildRowsHtml(['甲店'])
        }

        if (term === '乙') {
          return buildRowsHtml(['乙店'])
        }

        // 每個縣市的查詢都被截斷，全部組合都要進入切分
        return buildRowsHtml([
          ...Array.from({ length: 50 }, () => '甲店'),
          ...Array.from({ length: 50 }, () => '乙店'),
        ])
      } finally {
        active -= 1
      }
    }

    await crawlAll(fetcher, {
      concurrency: OUTER_CONCURRENCY,
      nameUniverse: () => ['甲', '乙'],
    })

    // 切分階段用併發 1 序列化每個詞查詢，外層的 3 才是唯一該生效的上限；
    // 若日後有人把切分併發接到外層 concurrency 或調高，這裡會抓到同時在飛超過 3 個請求。
    expect(peak).toBeLessThanOrEqual(OUTER_CONCURRENCY)
  })

  it('should call onCoverageGap with the district and missing names when a gap is tolerated', async () => {
    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '甲') {
        return buildRowsHtml(['甲店'])
      }

      if (term === '') {
        // 100 筆裡 99 筆「甲店」能被找回，唯獨「遺失旅宿」找不回來，落在容許範圍內
        return buildRowsHtml([...Array.from({ length: 99 }, () => '甲店'), '遺失旅宿'])
      }

      return EMPTY_LISTING
    }

    const calls: { query: unknown; missing: readonly string[] }[] = []

    await crawlAll(fetcher, {
      concurrency: 2,
      nameUniverse: () => ['甲'],
      onCoverageGap: (query, missing) => {
        calls.push({ query, missing })
      },
    })

    // getCode 對每個縣市都回傳同一個礁溪鄉，所以會有多個 (city, 礁溪鄉) 組合被截斷並各自觸發一次回呼
    expect(calls.length).toBeGreaterThan(0)

    for (const call of calls) {
      expect(call.query).toMatchObject({ town: '礁溪鄉' })
      expect(call.missing).toContain('遺失旅宿')
    }
  })

  it('should not call onCoverageGap when subdivision finds every truncated name', async () => {
    const fetcher = async (url: string, body: URLSearchParams) => {
      if (url.includes('getCode')) {
        return SINGLE_DISTRICT_JIAOXI
      }

      const term = body.get('TRA003002')

      if (term === '甲') {
        return buildRowsHtml(['甲店'])
      }

      if (term === '乙') {
        return buildRowsHtml(['乙店'])
      }

      // 未帶查詢詞：模擬官網回傳被截斷的 100 筆，名稱只落在「甲店」與「乙店」兩種，兩者都能找回
      return buildRowsHtml([
        ...Array.from({ length: 50 }, () => '甲店'),
        ...Array.from({ length: 50 }, () => '乙店'),
      ])
    }

    let called = false

    await crawlAll(fetcher, {
      concurrency: 2,
      nameUniverse: () => ['甲', '乙'],
      onCoverageGap: () => {
        called = true
      },
    })

    expect(called).toBe(false)
  })
})

describe('USER_AGENT', () => {
  it('should contain only printable ASCII characters', () => {
    // HTTP header 值必須是 ASCII；中文字元曾讓 fetch 在建立 Headers 時
    // 直接丟出 TypeError，導致三次實跑才發現。這個斷言在下一次犯同樣的錯時
    // 會在 CI 就變紅，不用等到打正式站才發現。
    expect(USER_AGENT).toMatch(/^[\x20-\x7E]+$/)
  })
})

describe('createHttpFetcher', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('should send a POST request with the form-urlencoded content type', async () => {
    let capturedInit: RequestInit | undefined

    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      capturedInit = init
      return new Response('ok')
    }) as unknown as typeof fetch

    const fetcher = createHttpFetcher(0)
    await fetcher('https://example.invalid', new URLSearchParams({ a: '1' }))

    expect(capturedInit?.method).toBe('POST')
    expect((capturedInit?.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    )
  })

  it('should throw a non-retryable HttpError on a non-ok response', async () => {
    let calls = 0

    globalThis.fetch = (async () => {
      calls += 1
      return new Response('forbidden', { status: 403 })
    }) as unknown as typeof fetch

    const fetcher = createHttpFetcher(0)
    const promise = fetcher('https://example.invalid', new URLSearchParams())

    await expect(promise).rejects.toBeInstanceOf(HttpError)
    // 403 不可重試，只該打一次，這正是 fix 5 防的三倍打站問題
    expect(calls).toBe(1)
  })

  it('should retry a failing request through withRetry until it succeeds', async () => {
    let calls = 0

    globalThis.fetch = (async () => {
      calls += 1

      if (calls < 2) {
        return new Response('server error', { status: 500 })
      }

      return new Response('ok')
    }) as unknown as typeof fetch

    const fetcher = createHttpFetcher(0)
    const result = await fetcher('https://example.invalid', new URLSearchParams())

    expect(result).toBe('ok')
    expect(calls).toBe(2)
  })
})
