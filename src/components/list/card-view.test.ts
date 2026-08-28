import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '@/lib/types'
import type { CardSource } from '@/src/components/list/card-view'
import { hotelToCardSource, toCardView } from '@/src/components/list/card-view'

function buildSource(overrides: Partial<CardSource> = {}): CardSource {
  return {
    id: 'Hotel_A10007000H_000001',
    name: '長榮鳳凰酒店(礁溪)',
    city: '宜蘭縣',
    town: '礁溪鄉',
    kind: 'hotel',
    priceLow: 18260,
    totalRooms: 229,
    thumbnail: 'https://example.invalid/a.jpg',
    promoTags: [],
    hasPromo: false,
    fac: [],
    ...overrides,
  }
}

describe('toCardView', () => {
  it('should link to the hotel detail page', () => {
    const result = toCardView(buildSource())

    expect(result.href).toBe('/hotel/Hotel_A10007000H_000001')
  })

  it('should label a hotel as 旅館', () => {
    const result = toCardView(buildSource({ kind: 'hotel' }))

    expect(result.meta).toContain('旅館')
  })

  it('should label a bnb as 民宿', () => {
    const result = toCardView(buildSource({ kind: 'bnb' }))

    expect(result.meta).toContain('民宿')
  })

  it('should put the city and town in the meta line', () => {
    const result = toCardView(buildSource())

    expect(result.meta).toContain('宜蘭縣礁溪鄉')
  })

  it('should show the room count with a thousands separator', () => {
    const result = toCardView(buildSource({ totalRooms: 1229 }))

    expect(result.meta).toContain('1,229 間房')
  })

  it('should omit the room count when it is unknown', () => {
    const result = toCardView(buildSource({ totalRooms: null }))

    expect(result.meta).not.toContain('間房')
  })

  it('should show the price with a thousands separator', () => {
    const result = toCardView(buildSource({ priceLow: 18260 }))

    expect(result.priceLabel).toBe('18,260 元起')
  })

  it('should say the price is unpublished when it is null', () => {
    const result = toCardView(buildSource({ priceLow: null }))

    expect(result.priceLabel).toBe('房價未公告')
  })

  it('should treat a zero price as unpublished', () => {
    const result = toCardView(buildSource({ priceLow: 0 }))

    expect(result.priceLabel).toBe('房價未公告')
  })

  it('should keep the thumbnail when there is one', () => {
    const result = toCardView(buildSource({ thumbnail: 'https://example.invalid/a.jpg' }))

    expect(result.thumbnail).toBe('https://example.invalid/a.jpg')
  })

  it('should give a hotel fallback icon when there is no thumbnail', () => {
    const result = toCardView(buildSource({ thumbnail: null, kind: 'hotel' }))

    expect(result.thumbnail).toBeNull()
    expect(result.fallbackIcon).toBe('🏨')
  })

  it('should give a bnb fallback icon when there is no thumbnail', () => {
    const result = toCardView(buildSource({ thumbnail: null, kind: 'bnb' }))

    expect(result.fallbackIcon).toBe('🏠')
  })

  it('should join the promo tags when there are any', () => {
    const result = toCardView(buildSource({ promoTags: ['官網訂房限定', '贈餐'], hasPromo: true }))

    expect(result.promoLabel).toBe('官網訂房限定、贈餐')
  })

  it('should derive a generic promo label when there are no tags but a real promo', () => {
    const result = toCardView(buildSource({ promoTags: [], hasPromo: true }))

    expect(result.promoLabel).toBe('有加碼優惠')
  })

  it('should have no promo label when there is no promo', () => {
    const result = toCardView(buildSource({ promoTags: [], hasPromo: false }))

    expect(result.promoLabel).toBeNull()
  })

  it('should pass the facility tags through', () => {
    const result = toCardView(buildSource({ fac: ['餐廳', '游泳池'] }))

    expect(result.facilityTags).toEqual(['餐廳', '游泳池'])
  })

  it('should cap the facility tags so one card cannot dominate the list', () => {
    const result = toCardView(
      buildSource({
        fac: ['自行車友善旅宿', '餐廳', '無障礙客房', '接送服務', '寵物友善旅宿', '健身房'],
      }),
    )

    expect(result.facilityTags.length).toBe(4)
    expect(result.facilityTags).toEqual(['自行車友善旅宿', '餐廳', '無障礙客房', '接送服務'])
  })

  it('should name the hotel in the official link label so screen readers can tell links apart', () => {
    const result = toCardView(buildSource({ name: '長榮鳳凰酒店(礁溪)' }))

    expect(result.officialLinkLabel.startsWith('到官網查證')).toBe(true)
    expect(result.officialLinkLabel).toContain('長榮鳳凰酒店(礁溪)')
  })
})

describe('hotelToCardSource', () => {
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
      websiteUrl: null,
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

  it('should take the first image as the thumbnail', () => {
    const result = hotelToCardSource(buildHotel({ images: ['https://example.invalid/first.jpg'] }))

    expect(result.thumbnail).toBe('https://example.invalid/first.jpg')
  })

  it('should give a null thumbnail when there are no images', () => {
    const result = hotelToCardSource(buildHotel({ images: [] }))

    expect(result.thumbnail).toBeNull()
  })

  it('should derive hasPromo from the promo raw text', () => {
    const result = hotelToCardSource(buildHotel({ promoRaw: '限官網訂房' }))

    expect(result.hasPromo).toBe(true)
  })

  it('should treat 無 as no real promo', () => {
    const result = hotelToCardSource(buildHotel({ promoRaw: '無' }))

    expect(result.hasPromo).toBe(false)
  })

  /**
   * 這條測試守著一個真實的漂移風險：HotelDetail.facilities 是完整的 44 種，
   * 直接傳進 CardSource 的話縣市頁的卡片會顯示「無線網路」這種不可篩選的
   * 設施，而島嶼的卡片顯示的是可篩選子集，同一家旅宿在兩個頁面看起來會
   * 不一樣。
   */
  it('should keep only the filterable facilities so both card renderings agree', () => {
    const result = hotelToCardSource(
      buildHotel({ facilities: ['無線網路', '餐廳', '游泳池', '會議室'] }),
    )

    expect(result.fac).toEqual(['餐廳', '游泳池'])
  })

  it('should order the facilities by the filterable constant, not by the hotel data', () => {
    const result = hotelToCardSource(buildHotel({ facilities: ['游泳池', '餐廳'] }))

    // FILTERABLE_FACILITIES 的順序是 自行車友善旅宿、餐廳、無障礙客房、接送服務、
    // 寵物友善旅宿、兒童遊樂設施、健身房、游泳池、溫泉設施，所以餐廳在游泳池之前。
    expect(result.fac).toEqual(['餐廳', '游泳池'])
  })
})
