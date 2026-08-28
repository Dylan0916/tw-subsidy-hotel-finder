import { describe, expect, it } from 'bun:test'
import type { IndexEntry } from '../types'
import { applyFilters, EMPTY_FILTERS } from './predicates'

function entry(overrides: Partial<IndexEntry> = {}): IndexEntry {
  return {
    id: 'Hotel_TEST_000001',
    name: '測試旅宿',
    city: '基隆市',
    town: '中山區',
    kind: 'bnb',
    lat: 25.13,
    lng: 121.73,
    stars: 0,
    priceLow: 3000,
    priceHigh: 4000,
    hasPromo: false,
    isOffshore: false,
    hasParking: false,
    fac: [],
    promoTags: [],
    hasImage: false,
    totalRooms: null,
    thumbnail: null,
    ...overrides,
  }
}

describe('applyFilters', () => {
  it('should return everything when no filter is set', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]

    const result = applyFilters(entries, EMPTY_FILTERS)

    expect(result.matched).toHaveLength(2)
    expect(result.excludedForUnknownPrice).toBe(0)
  })

  it('should filter by kind', () => {
    const entries = [entry({ id: 'a', kind: 'hotel' }), entry({ id: 'b', kind: 'bnb' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, kinds: ['hotel'] })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should filter by city', () => {
    const entries = [entry({ id: 'a', city: '基隆市' }), entry({ id: 'b', city: '花蓮縣' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, cities: ['花蓮縣'] })

    expect(result.matched.map((item) => item.id)).toEqual(['b'])
  })

  it('should filter by town using the city-scoped key, not the bare town name', () => {
    // 中山區、中正區、信義區、北區、西區、東區、南區橫跨多個縣市。
    // 這個測試釘住篩選不能改回裸鄉鎮名，否則會把不同縣市的同名行政區混在一起。
    const entries = [
      entry({ id: 'tainan', city: '臺南市', town: '東區' }),
      entry({ id: 'hsinchu', city: '新竹市', town: '東區' }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, towns: ['臺南市|東區'] })

    expect(result.matched.map((item) => item.id)).toEqual(['tainan'])
  })

  it('should require every selected facility, not any of them', () => {
    const entries = [
      entry({ id: 'both', fac: ['餐廳', '游泳池'] }),
      entry({ id: 'one', fac: ['餐廳'] }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, facilities: ['餐廳', '游泳池'] })

    expect(result.matched.map((item) => item.id)).toEqual(['both'])
  })

  it('should read parking from hasParking rather than the facility list', () => {
    // 實測 548 家有 parkingSpaces > 0 但 facilities 沒寫「停車場」。
    // 這個測試釘住篩選不能改讀設施字串。
    const entries = [entry({ id: 'a', hasParking: true, fac: [] })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, requiresParking: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should match any of the selected promo tags', () => {
    const entries = [
      entry({ id: 'a', promoTags: ['贈餐'] }),
      entry({ id: 'b', promoTags: ['贈禮'] }),
      entry({ id: 'c', promoTags: [] }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, promoTags: ['贈餐', '贈禮'] })

    expect(result.matched.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('should keep only hotels with a real promo when promoOnly is set', () => {
    const entries = [entry({ id: 'a', hasPromo: true }), entry({ id: 'b', hasPromo: false })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, promoOnly: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should filter by price range', () => {
    const entries = [
      entry({ id: 'cheap', priceLow: 1500 }),
      entry({ id: 'mid', priceLow: 3000 }),
      entry({ id: 'dear', priceLow: 9000 }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 2000, priceMax: 5000 })

    expect(result.matched.map((item) => item.id)).toEqual(['mid'])
  })

  it('should exclude and count hotels whose price is null when a price range is set', () => {
    const entries = [entry({ id: 'known', priceLow: 3000 }), entry({ id: 'unknown', priceLow: null })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 2000, priceMax: 5000 })

    expect(result.matched.map((item) => item.id)).toEqual(['known'])
    expect(result.excludedForUnknownPrice).toBe(1)
  })

  it('should treat a zero price as unknown, not as free', () => {
    // 實測 4 家的 priceLow 是 0。當成 0 元會讓它落進任何低價區間。
    const entries = [entry({ id: 'zero', priceLow: 0 })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 0, priceMax: 1000 })

    expect(result.matched).toHaveLength(0)
    expect(result.excludedForUnknownPrice).toBe(1)
  })

  it('should keep unknown-price hotels when no price range is set', () => {
    const entries = [entry({ id: 'unknown', priceLow: null })]

    const result = applyFilters(entries, EMPTY_FILTERS)

    expect(result.matched).toHaveLength(1)
    expect(result.excludedForUnknownPrice).toBe(0)
  })

  it('should match everything at or below priceMax when priceMin is not set', () => {
    const entries = [
      entry({ id: 'cheap', priceLow: 1500 }),
      entry({ id: 'atMax', priceLow: 3000 }),
      entry({ id: 'dear', priceLow: 3001 }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMax: 3000 })

    expect(result.matched.map((item) => item.id)).toEqual(['cheap', 'atMax'])
  })

  it('should match everything at or above priceMin when priceMax is not set', () => {
    const entries = [
      entry({ id: 'below', priceLow: 2999 }),
      entry({ id: 'atMin', priceLow: 3000 }),
      entry({ id: 'dear', priceLow: 9000 }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 3000 })

    expect(result.matched.map((item) => item.id)).toEqual(['atMin', 'dear'])
  })

  it('should match nothing when priceMin is greater than priceMax', () => {
    const entries = [entry({ id: 'a', priceLow: 1000 }), entry({ id: 'b', priceLow: 5000 })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 5000, priceMax: 1000 })

    expect(result.matched).toHaveLength(0)
  })

  it('should filter by offshore', () => {
    const entries = [entry({ id: 'a', isOffshore: true }), entry({ id: 'b', isOffshore: false })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, offshoreOnly: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should filter by having an image', () => {
    const entries = [entry({ id: 'a', hasImage: true }), entry({ id: 'b', hasImage: false })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, withImageOnly: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should match a name substring case-insensitively', () => {
    const entries = [entry({ id: 'a', name: '聽故事台南民宿' }), entry({ id: 'b', name: '英王旅館' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, nameQuery: '台南' })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should combine filters conjunctively', () => {
    const entries = [
      entry({ id: 'a', kind: 'hotel', isOffshore: true }),
      entry({ id: 'b', kind: 'hotel', isOffshore: false }),
      entry({ id: 'c', kind: 'bnb', isOffshore: true }),
    ]

    const result = applyFilters(entries, {
      ...EMPTY_FILTERS,
      kinds: ['hotel'],
      offshoreOnly: true,
    })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should not mutate the input array', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]
    const before = [...entries]

    applyFilters(entries, { ...EMPTY_FILTERS, kinds: ['hotel'] })

    expect(entries).toEqual(before)
  })
})
