import { describe, expect, it } from 'bun:test'
import type { OpenDataHotel, ScrapedHotel } from '../../lib/types'
import { DuplicateHotelIdError, joinHotels, normalizeName, normalizePhone } from './match'

function buildScraped(overrides: Partial<ScrapedHotel> = {}): ScrapedHotel {
  return {
    name: '晶華酒店',
    addressFromOfficial: '中山北路二段39巷3號',
    tel: ['(02)25238000'],
    promoRaw: '',
    city: '臺北市',
    town: '中山區',
    kind: 'hotel',
    ...overrides,
  }
}

function buildOpenData(overrides: Partial<OpenDataHotel> = {}): OpenDataHotel {
  return {
    hotelId: 'Hotel_A63000000H_000123',
    name: '晶華酒店',
    city: '臺北市',
    town: '中山區',
    address: '臺北市中山區中山北路二段39巷3號',
    lat: 25.0540668,
    lng: 121.5245789,
    stars: 5,
    priceLow: 16000,
    priceHigh: 80000,
    totalRooms: 538,
    facilities: ['無線網路'],
    images: ['https://example.invalid/b.jpg'],
    websiteUrl: 'https://www.regenttaipei.com/',
    reservationUrls: [],
    tel: ['(02)25238000'],
    parkingSpaces: 200,
    ...overrides,
  }
}

describe('normalizeName', () => {
  it('should strip spaces, full-width spaces, parentheses and hyphens', () => {
    const result = normalizeName('長榮鳳凰酒店 (礁溪)　- A')

    expect(result).toBe('長榮鳳凰酒店礁溪A')
  })

  it('should strip full-width parentheses too', () => {
    const result = normalizeName('天閣酒店（台北林森）')

    expect(result).toBe('天閣酒店台北林森')
  })

  it('should strip the en dash too', () => {
    const result = normalizeName('天閣酒店–台北')

    expect(result).toBe('天閣酒店台北')
  })
})

describe('normalizePhone', () => {
  it('should keep digits only', () => {
    const result = normalizePhone('(02)2523-8000')

    expect(result).toBe('0225238000')
  })

  it('should return an empty string when there are no digits', () => {
    const result = normalizePhone('-')

    expect(result).toBe('')
  })
})

describe('joinHotels', () => {
  it('should match on name, city and town', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should report layer 1 when name, city and town all match', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.matchLayer).toBe(1)
  })

  it('should report layer 2 when only name and city match', () => {
    const openData = buildOpenData({ town: '大同區' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matchLayer).toBe(2)
  })

  it('should report layer 3 when only the phone number matches', () => {
    const openData = buildOpenData({ name: '晶華大飯店' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matchLayer).toBe(3)
  })

  it('should report a null match layer when nothing matches', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.matchLayer).toBeNull()
  })

  it('should take the id from open data when matched', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.id).toBe('Hotel_A63000000H_000123')
  })

  it('should keep the kind from the scraped source rather than open data', () => {
    const scraped = buildScraped({ kind: 'bnb' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.kind).toBe('bnb')
  })

  it('should match when only the name differs by decorative characters', () => {
    const scraped = buildScraped({ name: '晶華酒店 ' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.matched).toBe(true)
  })

  it('should fall back to name and city when the town differs', () => {
    const openData = buildOpenData({ town: '大同區' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matched).toBe(true)
  })

  it('should fall back to phone number when the name differs', () => {
    const openData = buildOpenData({ name: '晶華大飯店' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should still include a hotel that matches nothing', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result).toHaveLength(1)
    expect(result[0]!.matched).toBe(false)
  })

  it('should leave coordinates null for an unmatched hotel', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.lat).toBeNull()
    expect(result[0]!.lng).toBeNull()
  })

  it('should give an unmatched hotel a stable id derived from its identity', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const first = joinHotels([scraped], [])
    const second = joinHotels([scraped], [])

    expect(first[0]!.id).toBe(second[0]!.id)
    expect(first[0]!.id).toStartWith('unmatched-')
  })

  it('should preserve the official partial address alongside the open data address', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.addressFromOfficial).toBe('中山北路二段39巷3號')
    expect(result[0]!.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should fall back to the official partial address when unmatched', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should prepend city and town to the fallback address when the official address lacks them', () => {
    const scraped = buildScraped({
      name: '不存在旅宿',
      tel: [],
      addressFromOfficial: '啟明里臨海路3號',
      city: '澎湖縣',
      town: '馬公市',
    })

    const result = joinHotels([scraped], [])

    expect(result[0]!.address).toBe('澎湖縣馬公市啟明里臨海路3號')
  })

  it('should not duplicate the prefix when the official address already starts with the city', () => {
    const scraped = buildScraped({
      name: '不存在旅宿',
      tel: [],
      addressFromOfficial: '澎湖縣馬公市啟明里臨海路3號',
      city: '澎湖縣',
      town: '馬公市',
    })

    const result = joinHotels([scraped], [])

    expect(result[0]!.address).toBe('澎湖縣馬公市啟明里臨海路3號')
  })

  it('should mark offshore hotels using city and town', () => {
    const scraped = buildScraped({ name: '小琉球船屋特色民宿', city: '屏東縣', town: '琉球鄉', kind: 'bnb', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.isOffshore).toBe(true)
  })

  it('should not mark a non-offshore town in 屏東縣 as offshore', () => {
    const scraped = buildScraped({ name: '恆春旅宿', city: '屏東縣', town: '恆春鎮', kind: 'bnb', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.isOffshore).toBe(false)
  })

  it('should attach promo tags parsed from the promo text', () => {
    const scraped = buildScraped({ promoRaw: '須透過官網訂房' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.promoTags).toContain('官網訂房限定')
  })

  it('should keep the promo raw text untouched', () => {
    const promoRaw = '【優惠】免費延退 1 小時 ⏰\n限官網訂房'
    const scraped = buildScraped({ promoRaw })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.promoRaw).toBe(promoRaw)
  })

  it('should carry the parking space count from open data', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.parkingSpaces).toBe(200)
  })

  it('should default the parking space count to zero when unmatched', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.parkingSpaces).toBe(0)
  })

  it('should prefer the scraped phone numbers and fill in from open data when empty', () => {
    const scraped = buildScraped({ tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.tel).toEqual(['(02)25238000'])
  })

  it('should not match on a shared phone number in the index', () => {
    const openData1 = buildOpenData({ hotelId: 'Hotel_1', name: '晶華酒店' })
    const openData2 = buildOpenData({ hotelId: 'Hotel_2', name: '晶華大飯店', tel: ['(02)25238000'] })
    const scraped = buildScraped({ name: '未知旅宿', tel: ['(02)25238000'] })

    const result = joinHotels([scraped], [openData1, openData2])

    expect(result[0]!.matched).toBe(false)
    expect(result[0]!.lat).toBeNull()
    expect(result[0]!.lng).toBeNull()
  })

  it('should still match on a unique phone number', () => {
    const openData = buildOpenData({ hotelId: 'Hotel_A63000000H_000123', tel: ['(02)25238000'] })
    const scraped = buildScraped({ name: '未知旅宿', tel: ['(02)25238000'] })

    const result = joinHotels([scraped], [openData])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should still match when a single hotel lists the same number in multiple formats', () => {
    const openData = buildOpenData({ hotelId: 'Hotel_A63000000H_000123', tel: ['(02)25238000', '02-2523-8000'] })
    const scraped = buildScraped({ name: '未知旅宿', tel: ['0225238000'] })

    const result = joinHotels([scraped], [openData])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should throw DuplicateHotelIdError when two unmatched hotels share the same identity', () => {
    const scraped1 = buildScraped({ name: '重複旅宿', city: '臺北市', town: '中山區', kind: 'hotel', tel: [] })
    const scraped2 = buildScraped({ name: '重複旅宿', city: '臺北市', town: '中山區', kind: 'hotel', tel: [] })

    expect(() => {
      joinHotels([scraped1, scraped2], [])
    }).toThrow()
  })

  it('should include both hotel names in the DuplicateHotelIdError', () => {
    const scraped1 = buildScraped({ name: '重複旅宿 (A)', city: '臺北市', town: '中山區', kind: 'hotel', tel: [] })
    const scraped2 = buildScraped({ name: '重複旅宿（A）', city: '臺北市', town: '中山區', kind: 'hotel', tel: [] })

    let thrownError: any

    try {
      joinHotels([scraped1, scraped2], [])
    } catch (error) {
      thrownError = error
    }

    expect(thrownError.hotelNames.length).toBe(2)
    expect(thrownError.hotelNames).toContain('重複旅宿 (A)')
    expect(thrownError.hotelNames).toContain('重複旅宿（A）')
  })
})
