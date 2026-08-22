import { describe, expect, it } from 'bun:test'
import { normalizeOpenData } from './normalize'

const SAMPLE = await Bun.file('tests/fixtures/opendata-sample.json').json()

describe('normalizeOpenData', () => {
  it('should return every hotel in the payload', () => {
    const result = normalizeOpenData(SAMPLE)

    expect(result.hotels).toHaveLength(3)
  })

  it('should carry the payload update time', () => {
    const result = normalizeOpenData(SAMPLE)

    expect(result.updateTime).toBe('2026-08-21T14:30:00+08:00')
  })

  it('should map coordinates to lat and lng', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.lat).toBe(25.0540668)
    expect(hotel.lng).toBe(121.5245789)
  })

  it('should build a full address from city, town and street', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should flatten telephone objects into strings', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.tel).toEqual(['(02)25238000'])
  })

  it('should flatten image objects into URL strings', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.images).toEqual(['https://example.invalid/b.jpg'])
  })

  it('should return an empty image list when the hotel has no photos', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.images).toEqual([])
  })

  it('should split ServiceInfo into facilities and drop empty entries', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.facilities).toEqual(['無線網路', '自行車友善旅宿'])
  })

  it('should turn an empty website URL into null', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.websiteUrl).toBeNull()
  })

  it('should keep prices as numbers', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.priceLow).toBe(2200)
    expect(hotel.priceHigh).toBe(3600)
  })

  it('should throw when the payload has no Hotels array', () => {
    expect(() => normalizeOpenData({ UpdateTime: 'x' })).toThrow()
  })
})
