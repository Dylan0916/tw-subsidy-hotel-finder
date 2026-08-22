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
    ...overrides,
  }
}

describe('toIndexEntry', () => {
  it('should keep only the fields the index needs', () => {
    const result = toIndexEntry(buildHotel())

    expect(Object.keys(result).sort()).toEqual(
      [
        'city',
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
        'stars',
        'town',
      ].sort(),
    )
  })

  it('should not carry the promo raw text or tags into the index', () => {
    const hotel = buildHotel({ promoRaw: '限官網訂房', promoTags: ['官網訂房限定'] })

    const result = toIndexEntry(hotel) as Record<string, unknown>

    expect(result.promoRaw).toBeUndefined()
    expect(result.promoTags).toBeUndefined()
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
})

describe('buildIndex', () => {
  it('should produce one entry per hotel', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', name: '香賓旅社' })]

    const result = buildIndex(hotels)

    expect(result).toHaveLength(2)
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

describe('buildMeta', () => {
  it('should count matched and unmatched hotels', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', matched: false })]

    const result = buildMeta(hotels, '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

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

    const result = buildMeta(hotels, '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.cityCounts).toEqual({ 宜蘭縣: 1, 臺北市: 2 })
  })

  it('should carry the timestamps through unchanged', () => {
    const result = buildMeta([buildHotel()], '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.openDataUpdateTime).toBe('2026-08-21T14:30:00+08:00')
    expect(result.scrapedAt).toBe('2026-08-21T03:00:00.000Z')
  })

  it('should carry tolerated coverage gaps through into meta', () => {
    const gaps = [{ city: '澎湖縣', town: '馬公市', kind: 'bnb' as const, missing: ['遺失旅宿'] }]

    const result = buildMeta(
      [buildHotel()],
      '2026-08-21T14:30:00+08:00',
      '2026-08-21T03:00:00.000Z',
      gaps,
    )

    expect(result.toleratedCoverageGaps).toEqual(gaps)
  })

  it('should omit tolerated coverage gaps when none were reported', () => {
    const result = buildMeta([buildHotel()], '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.toleratedCoverageGaps).toBeUndefined()
  })
})
