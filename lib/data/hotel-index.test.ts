import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '../types'
import { buildHotelMap } from './hotel-index'

function hotel(id: string): HotelDetail {
  return {
    id,
    name: `旅宿${id}`,
    city: '基隆市',
    town: '中山區',
    address: '基隆市中山區中山一路1號',
    addressFromOfficial: '基隆市中山區中山一路1號',
    tel: ['02-24282524'],
    kind: 'hotel',
    stars: 0,
    lat: 25.13,
    lng: 121.73,
    priceLow: 3000,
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
    matched: true,
    matchLayer: 1,
  }
}

describe('buildHotelMap', () => {
  it('should key every hotel by its id', () => {
    const map = buildHotelMap([hotel('a'), hotel('b')])

    expect(map.size).toBe(2)
    expect(map.get('a')?.id).toBe('a')
  })

  it('should return undefined for an id that is not present', () => {
    const map = buildHotelMap([hotel('a')])

    expect(map.get('missing')).toBeUndefined()
  })

  it('should throw when two hotels share an id', () => {
    expect(() => buildHotelMap([hotel('a'), hotel('a')])).toThrow()
  })
})
