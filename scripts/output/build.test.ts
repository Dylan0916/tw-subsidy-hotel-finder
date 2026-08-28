import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '../../lib/types'
import { buildIndex, buildMeta, groupByCity, toIndexEntry } from './build'

function buildHotel(overrides: Partial<HotelDetail> = {}): HotelDetail {
  return {
    id: 'Hotel_A10007000H_000001',
    name: '長榮鳳凰酒店(礁溪)',
    city: '宜蘭縣',
    town: '礁溪鄉',
    address: '宜蘭縣礁溪鄉健康路77號',
    addressFromOfficial: '健康路77號',
    tel: ['(03)9109988'],
    kind: 'hotel',
    stars: 0,
    lat: 24.8310015,
    lng: 121.7754478,
    priceLow: 18260,
    priceHigh: 40000,
    totalRooms: 229,
    facilities: ['無線網路'],
    images: ['https://example.invalid/a.jpg'],
    websiteUrl: 'https://www.evergreen-hotels.com/',
    reservationUrls: [],
    promoRaw: '',
    promoTags: [],
    isOffshore: false,
    parkingSpaces: 0,
    matched: true,
    matchLayer: 1,
    ...overrides,
  }
}

describe('toIndexEntry', () => {
  it('should keep only the fields the index needs', () => {
    const result = toIndexEntry(buildHotel())

    expect(Object.keys(result).sort()).toEqual(
      [
        'city',
        'fac',
        'hasImage',
        'hasParking',
        'hasPromo',
        'id',
        'isOffshore',
        'kind',
        'lat',
        'lng',
        'name',
        'priceHigh',
        'priceLow',
        'promoTags',
        'stars',
        'thumbnail',
        'totalRooms',
        'town',
      ].sort(),
    )
  })

  it('should not carry the promo raw text into the index', () => {
    const hotel = buildHotel({ promoRaw: '限官網訂房', promoTags: ['官網訂房限定'] })

    const result = toIndexEntry(hotel) as Record<string, unknown>

    expect(result.promoRaw).toBeUndefined()
  })

  it('should set hasPromo true when there is promo text', () => {
    const result = toIndexEntry(buildHotel({ promoRaw: '限官網訂房' }))

    expect(result.hasPromo).toBe(true)
  })

  it('should set hasPromo false when the promo text is empty', () => {
    const result = toIndexEntry(buildHotel({ promoRaw: '' }))

    expect(result.hasPromo).toBe(false)
  })

  it('should set hasParking from the parking space count', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 120, facilities: ['無線網路'] }))

    expect(result.hasParking).toBe(true)
  })

  it('should fall back to the facilities list when the parking space count is zero', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 0, facilities: ['無線網路', '停車場'] }))

    expect(result.hasParking).toBe(true)
  })

  it('should set hasParking false when there are no spaces and no parking facility', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 0, facilities: ['無線網路'] }))

    expect(result.hasParking).toBe(false)
  })

  it('should take the first image as the thumbnail', () => {
    const result = toIndexEntry(
      buildHotel({ images: ['https://example.invalid/first.jpg', 'https://example.invalid/second.jpg'] }),
    )

    expect(result.thumbnail).toBe('https://example.invalid/first.jpg')
  })

  it('should set the thumbnail to null when there are no images', () => {
    const result = toIndexEntry(buildHotel({ images: [] }))

    expect(result.thumbnail).toBeNull()
  })

  it('should carry the room count into the index', () => {
    const result = toIndexEntry(buildHotel({ totalRooms: 229 }))

    expect(result.totalRooms).toBe(229)
  })

  it('should keep a null room count as null', () => {
    const result = toIndexEntry(buildHotel({ totalRooms: null }))

    expect(result.totalRooms).toBeNull()
  })
})

describe('buildIndex', () => {
  it('should produce one entry per hotel', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', name: '香賓旅社' })]

    const result = buildIndex(hotels)

    expect(result).toHaveLength(2)
  })

  it('should carry only the filterable facilities into the index', () => {
    const hotels = [
      buildHotel({
        facilities: ['無線網路', '溫泉設施', '寵物友善旅宿', 'AED'],
      }),
    ]

    const index = buildIndex(hotels)

    // 順序跟隨 FILTERABLE_FACILITIES 的宣告順序，不是輸入 facilities 的順序，
    // 因為實作是 FILTERABLE_FACILITIES.filter(...)
    expect(index[0]!.fac).toEqual(['寵物友善旅宿', '溫泉設施'])
  })

  it('should carry promo tags into the index', () => {
    const hotels = [buildHotel({ promoTags: ['贈餐', '會員點數'] })]

    const index = buildIndex(hotels)

    expect(index[0]!.promoTags).toEqual(['贈餐', '會員點數'])
  })

  it('should copy promoTags rather than share the same array reference', () => {
    const hotel = buildHotel({ promoTags: ['贈餐', '會員點數'] })

    const index = buildIndex([hotel])

    // toEqual 只比較內容，看不出這是複製還是同一個陣列參照。改回
    // `hotel.promoTags`（去掉展開）會讓這個測試失敗，toEqual 那個不會。
    expect(index[0]!.promoTags).not.toBe(hotel.promoTags)
  })

  it('should report whether a hotel has any image', () => {
    const hotels = [
      buildHotel({ id: 'with', images: ['https://example.test/a.jpg'] }),
      buildHotel({ id: 'without', images: [] }),
    ]

    const index = buildIndex(hotels)

    expect(index[0]!.hasImage).toBe(true)
    expect(index[1]!.hasImage).toBe(false)
  })

  it('should not report a promo when the text only restates the programme', () => {
    const hotels = [buildHotel({ promoRaw: '僅依照115國旅平日住宿獎助+生日券辦理' })]

    const index = buildIndex(hotels)

    expect(index[0]!.hasPromo).toBe(false)
  })
})

describe('groupByCity', () => {
  it('should group hotels by their city', () => {
    const hotels = [
      buildHotel(),
      buildHotel({ id: 'b', name: '晶華酒店', city: '臺北市', town: '中山區' }),
      buildHotel({ id: 'c', name: '香賓旅社' }),
    ]

    const result = groupByCity(hotels)

    expect(result.get('宜蘭縣')).toHaveLength(2)
    expect(result.get('臺北市')).toHaveLength(1)
  })

  it('should return an empty map for no hotels', () => {
    const result = groupByCity([])

    expect(result.size).toBe(0)
  })
})

const OPEN_DATA_UPDATE_TIME = '2026-08-21T14:30:00+08:00'
const SCRAPED_AT = '2026-08-21T03:00:00.000Z'
const PIPELINE_COMMIT = 'a1b2c3d4e5f6'

describe('buildMeta', () => {
  it('should count matched and unmatched hotels', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', matched: false, matchLayer: null })]

    const result = buildMeta(hotels, ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.totalHotels).toBe(2)
    expect(result.matchedCount).toBe(1)
    expect(result.unmatchedCount).toBe(1)
  })

  it('should count hotels per city', () => {
    const hotels = [
      buildHotel(),
      buildHotel({ id: 'b', city: '臺北市' }),
      buildHotel({ id: 'c', city: '臺北市' }),
    ]

    const result = buildMeta(hotels, ['宜蘭縣', '臺北市'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.cityCounts).toEqual({ 宜蘭縣: 1, 臺北市: 2 })
  })

  it('should count hotels per township across two townships of one county', () => {
    const hotels = [
      buildHotel(),
      buildHotel({ id: 'b', town: '五結鄉' }),
      buildHotel({ id: 'c', town: '五結鄉' }),
    ]

    const result = buildMeta(hotels, ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.townCounts).toEqual({ '宜蘭縣|礁溪鄉': 1, '宜蘭縣|五結鄉': 2 })
  })

  it('should carry the timestamps through unchanged', () => {
    const result = buildMeta([buildHotel()], ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.openDataUpdateTime).toBe(OPEN_DATA_UPDATE_TIME)
    expect(result.scrapedAt).toBe(SCRAPED_AT)
  })

  it('should carry the pipeline commit through unchanged', () => {
    const result = buildMeta([buildHotel()], ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.pipelineCommit).toBe(PIPELINE_COMMIT)
  })

  it('should count how many hotels matched through each join layer', () => {
    const hotels = [
      buildHotel({ id: 'a', matchLayer: 1 }),
      buildHotel({ id: 'b', matchLayer: 1 }),
      buildHotel({ id: 'c', matchLayer: 2 }),
      buildHotel({ id: 'd', matchLayer: 3 }),
      buildHotel({ id: 'e', matched: false, matchLayer: null }),
    ]

    const result = buildMeta(hotels, ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.matchedByLayer).toEqual({ nameCityTown: 2, nameCity: 1, phone: 1 })
  })

  it('should carry tolerated coverage gaps through into meta', () => {
    const gaps = [{ city: '澎湖縣', town: '馬公市', kind: 'bnb' as const, missing: ['遺失旅宿'] }]

    const result = buildMeta(
      [buildHotel()],
      ['宜蘭縣'],
      OPEN_DATA_UPDATE_TIME,
      SCRAPED_AT,
      PIPELINE_COMMIT,
      gaps,
    )

    expect(result.toleratedCoverageGaps).toEqual(gaps)
  })

  it('should omit tolerated coverage gaps when none were reported', () => {
    const result = buildMeta([buildHotel()], ['宜蘭縣'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(result.toleratedCoverageGaps).toBeUndefined()
  })

  it('should include a city with zero participating hotels', () => {
    const hotels = [buildHotel({ city: '基隆市' })]

    const result = buildMeta(
      hotels,
      ['基隆市', '雲林縣'],
      OPEN_DATA_UPDATE_TIME,
      SCRAPED_AT,
      PIPELINE_COMMIT,
    )

    expect(result.cityCounts['雲林縣']).toBe(0)
    expect(result.cityCounts['基隆市']).toBe(1)
  })

  it('should not invent counts for cities outside the queried list', () => {
    const hotels = [buildHotel({ city: '基隆市' })]

    const result = buildMeta(hotels, ['基隆市'], OPEN_DATA_UPDATE_TIME, SCRAPED_AT, PIPELINE_COMMIT)

    expect(Object.keys(result.cityCounts)).toEqual(['基隆市'])
  })
})
