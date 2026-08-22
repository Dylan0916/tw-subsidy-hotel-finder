import { describe, expect, it } from 'bun:test'
import type { HotelDetail, Meta } from '../../lib/types'
import { checkHealth, MIN_TOWN_COUNT_FOR_EMPTY_GATE } from './checks'

function buildHotel(index: number, matched: boolean): HotelDetail {
  return {
    id: `id-${index}`,
    name: `旅宿${index}`,
    city: '宜蘭縣',
    town: '礁溪鄉',
    address: '宜蘭縣礁溪鄉溫泉路1號',
    addressFromOfficial: '溫泉路1號',
    tel: [],
    kind: 'bnb',
    stars: 0,
    lat: matched ? 24.83 : null,
    lng: matched ? 121.77 : null,
    priceLow: 2000,
    priceHigh: 4000,
    totalRooms: 10,
    facilities: [],
    images: [],
    websiteUrl: null,
    reservationUrls: [],
    promoRaw: '',
    promoTags: [],
    isOffshore: false,
    parkingSpaces: 0,
    matched,
    matchLayer: matched ? 1 : null,
  }
}

function buildHotels(total: number, unmatched: number): HotelDetail[] {
  return Array.from({ length: total }, (_, index) => buildHotel(index, index >= unmatched))
}

function buildMeta(
  totalHotels: number,
  cityCounts: Record<string, number> = {},
  townCounts: Record<string, number> = {},
): Meta {
  return {
    scrapedAt: '2026-08-20T03:00:00.000Z',
    openDataUpdateTime: '2026-08-20T14:30:00+08:00',
    totalHotels,
    matchedCount: totalHotels,
    unmatchedCount: 0,
    cityCounts,
    townCounts,
    matchedByLayer: { nameCityTown: totalHotels, nameCity: 0, phone: 0 },
    pipelineCommit: 'a1b2c3d4e5f6',
  }
}

describe('checkHealth', () => {
  it('should pass when the data looks healthy', () => {
    const result = checkHealth(buildHotels(1000, 10), buildMeta(1000))

    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('should fail when nothing was parsed', () => {
    const result = checkHealth([], buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('0 筆')
  })

  it('should fail when the unmatched ratio exceeds 5 percent', () => {
    const result = checkHealth(buildHotels(1000, 51), buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('比對失敗率')
  })

  it('should pass when the unmatched ratio sits exactly on the threshold', () => {
    const result = checkHealth(buildHotels(1000, 50), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should fail when the total shrank by more than 20 percent', () => {
    const result = checkHealth(buildHotels(790, 0), buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('減少')
  })

  it('should pass when the total shrank exactly 20 percent', () => {
    const result = checkHealth(buildHotels(800, 0), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should pass when the total grew', () => {
    const result = checkHealth(buildHotels(1500, 0), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should skip the shrink check on the first run when there is no previous meta', () => {
    const result = checkHealth(buildHotels(10, 0), null)

    expect(result.ok).toBe(true)
  })

  it('should still fail on an empty result when there is no previous meta', () => {
    const result = checkHealth([], null)

    expect(result.ok).toBe(false)
  })

  it('should fail when matched hotels are missing coordinates beyond the threshold', () => {
    const hotels = buildHotels(1000, 0).map((hotel, index) =>
      index < 51 ? { ...hotel, lat: null, lng: null } : hotel,
    )

    const result = checkHealth(hotels, buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('缺少經緯度')
  })

  it('should pass when missing coordinates sit exactly on the threshold', () => {
    const hotels = buildHotels(1000, 0).map((hotel, index) =>
      index < 50 ? { ...hotel, lat: null, lng: null } : hotel,
    )

    const result = checkHealth(hotels, buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should ignore missing coordinates on unmatched hotels', () => {
    const result = checkHealth(buildHotels(1000, 40), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should report every failure rather than stopping at the first', () => {
    const result = checkHealth(buildHotels(500, 400), buildMeta(1000))

    expect(result.failures).toHaveLength(2)
  })

  it('should fail and name the county when a county with a previous non-zero count is absent from the current run', () => {
    const previousMeta = buildMeta(1000, { 基隆市: 22, 宜蘭縣: 978 })
    const hotels = buildHotels(1000, 0)

    const result = checkHealth(hotels, previousMeta)

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('基隆市')
    expect(result.failures.join(' ')).toContain('22')
  })

  // 這裡釘住 previousCount > 0 這個判斷條件本身：0 到 0 不該觸發告警。
  // 雲林縣參與家數本來就是 0，若日後有人把 > 0 拿掉，這個縣市會每天都被
  // 誤判成「掉到 0」而擋住整條 pipeline。
  it('should not fail this gate when a county that was already zero in the previous meta stays absent', () => {
    const previousMeta = buildMeta(1000, { 雲林縣: 0, 宜蘭縣: 1000 })
    const hotels = buildHotels(1000, 0)

    const result = checkHealth(hotels, previousMeta)

    expect(result.ok).toBe(true)
  })

  it('should not fail this gate when a county merely shrinks rather than emptying out', () => {
    const previousMeta = buildMeta(1000, { 宜蘭縣: 100 })
    const hotels = buildHotels(40, 0)

    const result = checkHealth(hotels, previousMeta)

    expect(result.failures.join(' ')).not.toContain('掉到 0')
  })

  it('should not fail this gate on the first run when there is no previous meta', () => {
    const hotels = buildHotels(10, 0)

    const result = checkHealth(hotels, null)

    expect(result.ok).toBe(true)
  })

  it('should fail and name the township when it had at least the floor count previously and is now empty', () => {
    const previousMeta = buildMeta(1000, undefined, { '宜蘭縣|礁溪鄉': 5, '宜蘭縣|五結鄉': 995 })
    const hotels = buildHotels(995, 0).map((hotel) => ({ ...hotel, town: '五結鄉' }))

    const result = checkHealth(hotels, previousMeta)

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('宜蘭縣礁溪鄉')
    expect(result.failures.join(' ')).toContain('5')
  })

  it('should not fail this gate when the emptied township was under the floor', () => {
    expect(MIN_TOWN_COUNT_FOR_EMPTY_GATE).toBe(3)

    const previousMeta = buildMeta(1000, undefined, { '宜蘭縣|礁溪鄉': 2, '宜蘭縣|五結鄉': 998 })
    const hotels = buildHotels(998, 0).map((hotel) => ({ ...hotel, town: '五結鄉' }))

    const result = checkHealth(hotels, previousMeta)

    expect(result.ok).toBe(true)
  })

  it('should not fail this gate when a township merely shrinks rather than emptying out', () => {
    const previousMeta = buildMeta(1000, undefined, { '宜蘭縣|礁溪鄉': 100 })
    const hotels = buildHotels(40, 0)

    const result = checkHealth(hotels, previousMeta)

    expect(result.failures.join(' ')).not.toContain('鄉鎮市區家數掉到 0')
  })

  it('should not fail this gate when the previous meta predates the townCounts field', () => {
    const fullPreviousMeta = buildMeta(1000, undefined, { '宜蘭縣|礁溪鄉': 5 })
    const { townCounts: _omitted, ...legacyMeta } = fullPreviousMeta
    const hotels = buildHotels(1000, 0)

    const result = checkHealth(hotels, legacyMeta as Meta)

    expect(result.ok).toBe(true)
  })
})
